import express from 'express';
import { User, Order, OrderDayBill, OrderItem, Product, Unit, sequelize, QRToken, PersonnelEmployee } from '../models/index.js';
import { OrderItemV2, InventoryV2, ProductV2, SizeV2, ColorV2 } from '../models/v2/index.js';
import { Op } from 'sequelize';
import { requireAuth } from '../middleware/auth.js';
import { createOrder, verifyPayment } from '../services/razorpay.js';
import { printBill } from '../services/printer.js';
import { generateOrderQR } from '../services/qr.js';
import { validateEmployeeForPayment } from '../services/employeeService.js';


const router = express.Router();

// Helper function to print with retry logic
async function printWithRetry(dayBill, unit, order, product, qrBuffer, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await printBill(dayBill, unit, order, product, qrBuffer);
      return { success: true, attempt };
    } catch (error) {
      console.error(`Print attempt ${attempt}/${maxRetries} failed:`, error.message);
      if (attempt < maxRetries) {
        // Wait longer between retries
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  }
  return { success: false, error: 'Max retries exceeded' };
}

// Helper function to print all bills for an order
async function printOrderBills(order, transaction = null) {
  const printResults = [];
  let allPrintsSucceeded = true;
  let totalTicketsPrinted = 0;

  for (const dayBill of order.dayBills) {
    try {
      // Group identical items for a cleaner bill
      const groupedItems = {};
      dayBill.items.forEach(item => {
        const pid = item.product_id;
        if (!groupedItems[pid]) {
          groupedItems[pid] = {
            product: item.product,
            unit_price: parseFloat(item.unit_price),
            quantity: 0,
            total_price: 0
          };
        }
        groupedItems[pid].quantity += item.quantity;
        groupedItems[pid].total_price += parseFloat(item.total_price);
      });

      const allBillProducts = Object.values(groupedItems);

      // Generate ONE QR for the entire bill
      let qrBuffer = null;
      let qrTokenString = null;
      try {
        const qrData = await generateOrderQR(order.id);
        qrBuffer = qrData.qrBuffer;
        qrTokenString = qrData.token;
      } catch (e) {
        console.error('Failed to generate QR for bill:', e);
      }

      // Print the complete bill (all items) in one go
      const printResult = await printWithRetry(dayBill, order.unit, order, allBillProducts, qrBuffer);

      if (printResult.success) {
        totalTicketsPrinted++;

        // Mark bill as printed in DB
        const updateData = {
          is_printed: true,
          printed_at: new Date()
        };

        if (transaction) {
          await dayBill.update(updateData, { transaction });
        } else {
          await dayBill.update(updateData);
        }
      } else {
        allPrintsSucceeded = false;
      }

      printResults.push({
        billId: dayBill.id,
        success: printResult.success,
        attempt: printResult.attempt,
        error: printResult.error,
        qrToken: qrTokenString
      });

    } catch (billError) {
      console.error(`Error processing bill ${dayBill.id}:`, billError);
      printResults.push({
        billId: dayBill.id,
        success: false,
        error: billError.message
      });
      allPrintsSucceeded = false;
    }
  }

  return { printResults, allPrintsSucceeded, totalTicketsPrinted };
}

// Get all orders with filters
router.get('/', requireAuth, async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search,
      start_date,
      end_date,
      payment_mode,
      payment_status,
      unit_id,
      user_id
    } = req.query;

    let pageNum = parseInt(page) || 1;
    let limitNum = parseInt(limit) || 10;
    let offset = (pageNum - 1) * limitNum;

    if (req.query.export_pdf === 'true') {
      // Security check is done later, but we set limit here
      limitNum = 2000;
      offset = 0;
    }

    const where = {};

    // Search (Order Code, ID, or Total Amount)
    if (search) {
      // Check if search is numeric to query ID or Total Amount
      const isNumeric = !isNaN(search);
      const searchConditions = [
        { code: { [Op.like]: `%${search}%` } }
      ];

      if (isNumeric) {
        searchConditions.push({ id: parseInt(search) });
        searchConditions.push({ total_amount: parseFloat(search) });
      }

      where[Op.or] = searchConditions;
    }

    // Date Range Filter
    if (start_date && end_date) {
      where.createdAt = { [Op.between]: [new Date(start_date), new Date(end_date)] };
    } else if (start_date) {
      where.createdAt = { [Op.gte]: new Date(start_date) };
    } else if (end_date) {
      where.createdAt = { [Op.lte]: new Date(end_date) };
    }

    // Exact Match Filters
    if (payment_mode) where.payment_mode = payment_mode;
    if (payment_status) where.payment_status = payment_status;
    if (unit_id) where.unit_id = parseInt(unit_id);
    if (user_id) where.user_id = parseInt(user_id);

    // Role-based access control
    // Admin sees all (filtered by unit_id if provided)
    // Regular user sees only their own orders
    if (req.userRole !== 'admin') {
      where.user_id = req.userId;
    }

    const { count, rows } = await Order.findAndCountAll({
      where,
      include: [
        {
          model: Unit,
          as: 'unit',
          attributes: ['id', 'name', 'code']
        },
        {
          model: User,
          as: 'user', // Assuming alias is 'user', default typically works if not defined
          attributes: ['id', 'username']
        },
        {
          model: OrderDayBill,
          as: 'dayBills',
          include: [{
            model: OrderItem,
            as: 'items',
            include: [{
              model: Product,
              as: 'product',
              attributes: ['name_en', 'name_ta']
            }]
          }]
        }
      ],
      order: [['createdAt', 'DESC']],
      limit: limitNum,
      offset: offset,
      distinct: true // Important for correct count with includes
    });

    if (req.query.export_pdf === 'true') {
      if (req.userRole !== 'admin') {
        return res.status(403).json({ error: 'Access denied: Admin only' });
      }
      const { buildPdfStream, generateOrdersPDF } = await import('../services/pdf.js');
      return buildPdfStream((doc) => generateOrdersPDF(doc, rows), res);
    }

    res.json({
      orders: rows,
      totalPages: Math.ceil(count / limit),
      currentPage: parseInt(page),
      totalorders: count
    });
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create order
router.post('/', requireAuth, async (req, res) => {
  try {
    const { code, Order_code, product_ids, payment_mode, unit_id } = req.body;

    if (!product_ids || !payment_mode) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Auto-generate code if missing
    let orderCode = code || Order_code;
    if (!orderCode || !orderCode.trim()) {
      const timestamp = Date.now().toString(36).toUpperCase();
      const random = Math.random().toString(36).substring(2, 6).toUpperCase();
      orderCode = `ORD-${timestamp}-${random}`;
    }


    // Validate payment_mode enum - only these 4 modes are allowed
    const validPaymentModes = ['UPI', 'CASH'];
    if (!validPaymentModes.includes(payment_mode)) {
      return res.status(400).json({ error: `Invalid payment_mode. Must be one of: ${validPaymentModes.join(', ')}` });
    }

    // Get user with unit
    const user = await User.findByPk(req.userId, {
      include: [{
        model: Unit,
        as: 'unit'
      }]
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.role === 'user' && !user.unit_id) {
      return res.status(400).json({ error: 'User is not assigned to a unit. Please contact administrator.' });
    }

    // Determine target unit: admins can specify unit_id, regular users use their assigned unit
    let targetUnitId = user.unit_id;
    if (user.role === 'admin' && unit_id) {
      // Verify the unit exists
      const targetUnit = await Unit.findByPk(unit_id);
      if (!targetUnit) {
        return res.status(400).json({ error: 'Invalid unit_id' });
      }
      targetUnitId = unit_id;
    }

    // Validations
    if (!Array.isArray(product_ids) || product_ids.length === 0) {
      return res.status(400).json({ error: 'At least one product must be selected' });
    }

    // Default to today (Removal of date selection requirement)
    const datesToUse = [new Date()];

    // Get products and calculate per-day total
    // First, get identifying unique IDs to query the database efficiently
    const uniqueProductIds = [...new Set(product_ids)];

    const foundProducts = await Product.findAll({
      where: {
        id: uniqueProductIds
      }
    });

    // Check if all unique product IDs exist
    if (foundProducts.length !== uniqueProductIds.length) {
      const foundIds = foundProducts.map(p => p.id);
      const missingIds = uniqueProductIds.filter(id => !foundIds.includes(id));
      console.error(`[Order Creation] Missing product IDs: ${missingIds.join(', ')}`);
      return res.status(400).json({
        error: `Products not found: ${missingIds.join(', ')}`
      });
    }

    // Validate active status and unit on the unique products found
    // Check for inactive products
    const inactiveProducts = foundProducts.filter(p => !p.is_active);
    if (inactiveProducts.length > 0) {
      const inactiveNames = inactiveProducts.map(p => `${p.name_en} (ID: ${p.id})`).join(', ');
      console.error(`[Order Creation] Inactive products: ${inactiveNames}`);
      return res.status(400).json({
        error: `These products are inactive: ${inactiveNames}`
      });
    }

    // Check for products from wrong unit
    const wrongUnitProducts = foundProducts.filter(p => p.unit_id !== targetUnitId);
    if (wrongUnitProducts.length > 0) {
      const wrongUnitNames = wrongUnitProducts.map(p => `${p.name_en} (ID: ${p.id}, belongs to unit ${p.unit_id})`).join(', ');
      console.error(`[Order Creation] Products from wrong unit: ${wrongUnitNames}. Target unit: ${targetUnitId}`);
      return res.status(400).json({
        error: `These products don't belong to the selected unit: ${wrongUnitNames.split(', ').map(n => n.split(' (')[0]).join(', ')}`
      });
    }

    // All validations passed. Now reconstruct the full list of products (including duplicates)
    // based on the incoming product_ids array order and count.
    const products = product_ids.map(id => foundProducts.find(p => p.id === id));

    const perDayTotal = products.reduce((sum, product) => sum + parseFloat(product.price), 0);
    const grandTotal = perDayTotal * datesToUse.length;

    // Get unit for printer config
    const unit = await Unit.findByPk(targetUnitId);
    if (!unit) {
      return res.status(404).json({ error: 'Unit not found' });
    }

    // Create order
    const order = await Order.create({
      code: orderCode.trim(),
      user_id: req.userId,
      unit_id: targetUnitId,
      payment_mode: payment_mode,
      payment_status: payment_mode === 'GUEST' ? 'PAID' : 'PENDING',
      total_amount: grandTotal
    });

    // Create day bills and items
    const dayBills = [];
    for (const date of datesToUse) {
      const dayBill = await OrderDayBill.create({
        order_id: order.id,
        bill_date: date,
        amount: perDayTotal,
        printer_ip_snapshot: unit.printer_ip,
        printer_port_snapshot: unit.printer_port
      });

      // Create items for this day bill
      for (const product of products) {
        await OrderItem.create({
          order_day_bill_id: dayBill.id,
          product_id: product.id,
          quantity: 1,
          unit_price: parseFloat(product.price),
          total_price: parseFloat(product.price)
        });
      }

      dayBills.push(dayBill);
    }

    // Generate QR Code if order is PAID (Testing Mode or Guest)
    let qrData = null;
    if (order.payment_status === 'PAID') {
      try {
        qrData = await generateOrderQR(order.id);
      } catch (qrError) {
        console.error('QR Generation failed in create order:', qrError);
      }
    }

    res.status(201).json({
      order,
      dayBills,
      perDayTotal,
      grandTotal,
      qrImage: qrData ? qrData.qrImage : null,
      qrToken: qrData ? qrData.token : null
    });
  } catch (error) {
    console.error('Create order error:', error);
    // Return more specific error messages
    if (error.name === 'SequelizeDatabaseError' || error.name === 'SequelizeValidationError') {
      return res.status(400).json({ error: error.message || 'Database validation error' });
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Pay with cash
router.post('/:id/pay-cash', requireAuth, async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { emp_code } = req.body; // NEW REQUIREMENT

    const order = await Order.findByPk(req.params.id, {
      include: [{
        model: OrderDayBill,
        as: 'dayBills',
        include: [{
          model: OrderItem,
          as: 'items',
          include: [{
            model: Product,
            as: 'product'
          }]
        }]
      }, {
        model: Unit,
        as: 'unit'
      }],
      transaction
    });

    if (!order) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    // Double Payment Check
    if (order.payment_status === 'PAID') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Order is already paid' });
    }

    if (order.user_id !== req.userId && req.userRole !== 'admin') {
      await transaction.rollback();
      return res.status(403).json({ error: 'Access denied' });
    }

    // Validate Employee using Shared Service
    let employee;
    try {
      employee = await validateEmployeeForPayment(emp_code);
    } catch (valErr) {
      await transaction.rollback();
      return res.status(valErr.status || 400).json({ error: valErr.message, field: valErr.field });
    }

    // Mark CASH payment as successful
    await order.update({
      payment_mode: 'CASH',
      payment_status: 'PAID',
      emp_code: employee.emp_code
    }, { transaction });

    await transaction.commit();

    // Print all day bills AFTER transaction committed (CASH mode - print immediately)
    const { printResults, allPrintsSucceeded, totalTicketsPrinted } = await printOrderBills(order);

    console.log(`[CASH] Order ${order.id}: Printed ${totalTicketsPrinted} tickets, all_success=${allPrintsSucceeded}`);

    if (allPrintsSucceeded) {
      // Generate QR Code
      try {
        const qrData = await generateOrderQR(order.id);

        res.json({
          success: true,
          order,
          printResults,
          totalTicketsPrinted,
          qrImage: qrData.qrImage,
          qrToken: qrData.token
        });
      } catch (qrError) {
        console.error('QR Generation failed:', qrError);
        res.json({
          success: true,
          order,
          printResults,
          totalTicketsPrinted,
          qrError: 'Failed to generate QR code'
        });
      }
    } else {
      // Print failed, but Payment succeeded. Return success with warning so UI shows Digital Bill (QR)
      try {
        const qrData = await generateOrderQR(order.id);

        res.json({
          success: true,
          message: 'Payment successful. Printing failed, check admin logs.',
          order,
          printResults,
          totalTicketsPrinted,
          qrImage: qrData.qrImage,
          qrToken: qrData.token,
          printError: true
        });
      } catch (qrError) {
        console.error('QR Generation failed:', qrError);
        res.json({
          success: true, // Still success for payment
          message: 'Payment successful. Printing and QR generation failed.',
          order,
          printResults,
          totalTicketsPrinted,
          printError: true,
          qrError: 'Failed to generate QR code'
        });
      }
    }
  } catch (error) {
    if (transaction) await transaction.rollback();
    console.error('Pay cash error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Pay with free meals
router.post('/:id/pay-free', requireAuth, async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { emp_code } = req.body;

    const order = await Order.findByPk(req.params.id, {
      include: [{
        model: OrderDayBill,
        as: 'dayBills',
        include: [{
          model: OrderItem,
          as: 'items',
          include: [{
            model: Product,
            as: 'product'
          }]
        }]
      }, {
        model: Unit,
        as: 'unit'
      }],
      transaction
    });

    if (!order) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.payment_status === 'PAID') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Order is already paid' });
    }

    if (order.user_id !== req.userId && req.userRole !== 'admin') {
      await transaction.rollback();
      return res.status(403).json({ error: 'Access denied' });
    }

    // Validate Employee (Mandatory even for Free logic to track WHO authorized it)
    let employee;
    try {
      employee = await validateEmployeeForPayment(emp_code);
    } catch (valErr) {
      await transaction.rollback();
      return res.status(valErr.status || 400).json({ error: valErr.message, field: valErr.field });
    }

    // Mark FREE payment as successful first
    await order.update({
      payment_mode: 'FREE',
      payment_status: 'PAID',
      emp_code: employee.emp_code
    }, { transaction });

    await transaction.commit();

    // Print all day bills AFTER transaction committed (FREE mode - print immediately)
    const { printResults, allPrintsSucceeded, totalTicketsPrinted } = await printOrderBills(order);

    console.log(`[FREE] Order ${order.id}: Printed ${totalTicketsPrinted} tickets, all_success=${allPrintsSucceeded}`);

    if (allPrintsSucceeded) {
      // Generate QR Code
      try {
        const qrData = await generateOrderQR(order.id);

        res.json({
          success: true,
          order,
          printResults,
          totalTicketsPrinted,
          qrImage: qrData.qrImage,
          qrToken: qrData.token
        });
      } catch (qrError) {
        console.error('QR Generation failed:', qrError);
        res.json({
          success: true,
          order,
          printResults,
          totalTicketsPrinted,
          qrError: 'Failed to generate QR code'
        });
      }
    } else {
      // Print failed, but Payment succeeded. Return success with warning so UI shows Digital Bill (QR)
      try {
        const qrData = await generateOrderQR(order.id);

        res.json({
          success: true,
          message: 'Payment successful. Printing failed, check admin logs.',
          order,
          printResults,
          totalTicketsPrinted,
          qrImage: qrData.qrImage,
          qrToken: qrData.token,
          printError: true
        });
      } catch (qrError) {
        console.error('QR Generation failed:', qrError);
        res.json({
          success: true, // Still success for payment
          message: 'Payment successful. Printing and QR generation failed.',
          order,
          printResults,
          totalTicketsPrinted,
          printError: true,
          qrError: 'Failed to generate QR code'
        });
      }
    }
  } catch (error) {
    if (transaction) await transaction.rollback();
    console.error('Pay free error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Pay as guest (no printing)
router.post('/:id/pay-guest', requireAuth, async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.id);

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.user_id !== req.userId && req.userRole !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    await order.update({
      payment_mode: 'GUEST',
      payment_status: 'PAID'
    });

    // No printing for guest mode

    res.json({
      success: true,
      order
    });
  } catch (error) {
    console.error('Pay guest error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Pay with UPI (Manual/Legacy)
router.post('/:id/pay-upi', requireAuth, async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { emp_code } = req.body;
    const order = await Order.findByPk(req.params.id, {
      include: [{
        model: OrderDayBill,
        as: 'dayBills',
        include: [{
          model: OrderItem,
          as: 'items',
          include: [{ model: Product, as: 'product' }]
        }]
      }, { model: Unit, as: 'unit' }],
      transaction
    });

    if (!order) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.payment_status === 'PAID') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Order is already paid' });
    }

    if (order.user_id !== req.userId && req.userRole !== 'admin') {
      await transaction.rollback();
      return res.status(403).json({ error: 'Access denied' });
    }

    // Validate Employee (Mandatory)
    let employee;
    try {
      employee = await validateEmployeeForPayment(emp_code);
    } catch (valErr) {
      await transaction.rollback();
      return res.status(valErr.status || 400).json({ error: valErr.message, field: valErr.field });
    }

    await order.update({
      payment_mode: 'UPI',
      payment_status: 'PAID',
      emp_code: employee.emp_code
    }, { transaction });

    await transaction.commit();

    const { printResults, allPrintsSucceeded, totalTicketsPrinted } = await printOrderBills(order);
    const qrData = await generateOrderQR(order.id);

    res.json({
      success: true,
      order,
      printResults,
      totalTicketsPrinted,
      qrImage: qrData?.qrImage,
      qrToken: qrData?.token
    });
  } catch (error) {
    if (transaction) await transaction.rollback();
    console.error('Pay UPI error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create Razorpay order
router.post('/:id/create-razorpay-order', requireAuth, async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.id);

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.user_id !== req.userId && req.userRole !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const razorpayOrder = await createOrder(
      parseFloat(order.total_amount),
      'INR',
      `order_${order.id}`
    );

    await order.update({
      razorpay_order_id: razorpayOrder.id
    });

    res.json({
      order_id: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      key: process.env.RAZORPAY_KEY_ID
    });
  } catch (error) {
    console.error('Create Razorpay order error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Verify Razorpay payment
router.post('/:id/verify-razorpay', requireAuth, async (req, res) => {
  try {
    /*
    const { razorpay_payment_id, razorpay_signature } = req.body;

    if (!razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ error: 'Missing payment details' });
    }
    */
    // V1 VERIFY ROUTE - NOW IN DIRECT MODE (BYPASS)
    const { emp_code } = req.body;

    const transaction = await sequelize.transaction();
    try {
      const order = await Order.findByPk(req.params.id, {
        include: [{
          model: OrderDayBill,
          as: 'dayBills',
          include: [{
            model: OrderItem,
            as: 'items',
            include: [{
              model: Product,
              as: 'product'
            }]
          }]
        }, {
          model: Unit,
          as: 'unit'
        }],
        lock: transaction.LOCK.UPDATE,
        transaction
      });

      if (!order) {
        await transaction.rollback();
        return res.status(404).json({ error: 'Order not found' });
      }

      if (order.user_id !== req.userId && req.userRole !== 'admin') {
        await transaction.rollback();
        return res.status(403).json({ error: 'Access denied' });
      }

      // If order is already PAID
      if (order.payment_status === 'PAID') {
        await transaction.commit();
        // Generate QR and return success
        let qrData = null;
        try { qrData = await generateOrderQR(order.id); } catch (e) { }

        return res.json({
          success: true,
          order,
          printResults: [],
          qrImage: qrData ? qrData.qrImage : null,
          qrToken: qrData ? qrData.token : null,
          message: 'Order already paid'
        });
      }

      // Validate Employee (Optional in V1 old flow but good to have if sent, 
      // strictness depends on if frontend sends it. Assuming frontend sends it now.)
      /* 
      // Uncomment to enforce strict employee check on UPI too
      let employee;
      if (emp_code) {
          try {
             employee = await validateEmployeeForPayment(emp_code);
          } catch(e) {
             // log but don't fail payment for legacy compatibility if needed? 
             // Or fail strictly? Let's fail strict to prevent mess.
             await transaction.rollback();
             return res.status(400).json({ error: e.message });
          }
      }
      */

      // FORCE VERIFY
      console.log(`[Razorpay Bypass] Order ${order.id} marked PAID.`);

      await order.update({
        payment_mode: 'UPI',
        payment_status: 'PAID',
        razorpay_payment_id: `bypass_v1_${Date.now()}`,
        // emp_code: employee ? employee.emp_code : order.emp_code // Update if we validated
      }, { transaction });

      await transaction.commit();

      // Reload for printing
      const freshOrder = await Order.findByPk(order.id, {
        include: [{
          model: OrderDayBill,
          as: 'dayBills',
          include: [{ model: OrderItem, as: 'items', include: [{ model: Product, as: 'product' }] }]
        }, { model: Unit, as: 'unit' }]
      });

      // Generate QR Code
      let qrData = null;
      try {
        qrData = await generateOrderQR(freshOrder.id);
      } catch (qrError) {
        console.error('QR Generation failed:', qrError);
      }

      // Respond immediately
      res.json({
        success: true,
        order: freshOrder,
        printResults: [],
        qrImage: qrData ? qrData.qrImage : null,
        qrToken: qrData ? qrData.token : null
      });

      // Background Print
      (async () => {
        try {
          const { printResults, allPrintsSucceeded, totalTicketsPrinted } = await printOrderBills(freshOrder);
          console.log(`[UPI Bypass] Order ${freshOrder.id}: printed=${totalTicketsPrinted}, success=${allPrintsSucceeded}`);
        } catch (bgError) {
          console.error('Background print error:', bgError);
        }
      })();
    } catch (error) {
      if (transaction) await transaction.rollback();
      console.error('Verify Razorpay error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  } catch (outerError) {
    console.error('Verify Razorpay outer error:', outerError);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Mark pending order as cancelled/failed (e.g. user closed Razorpay)
router.post('/:id/cancel', requireAuth, async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const order = await Order.findByPk(req.params.id, { transaction });

    if (!order) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.user_id !== req.userId && req.userRole !== 'admin') {
      await transaction.rollback();
      return res.status(403).json({ error: 'Access denied' });
    }

    if (order.payment_status !== 'PENDING') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Only pending orders can be cancelled' });
    }

    await order.update(
      {
        payment_mode: 'UPI',
        payment_status: 'FAILED'
      },
      { transaction }
    );

    await transaction.commit();
    return res.json({ success: true, order });
  } catch (error) {
    await transaction.rollback();
    console.error('Cancel order error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete pending order - disabled to preserve all logs
router.delete('/:id', requireAuth, async (req, res) => {
  return res
    .status(403)
    .json({ error: 'Deleting orders is disabled. All orders are kept for logs.' });
});

// Retry print single bill
router.post('/:orderId/bills/:billId/print', requireAuth, async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.orderId, {
      include: [{
        model: Unit,
        as: 'unit'
      }]
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const dayBill = await OrderDayBill.findByPk(req.params.billId, {
      include: [{
        model: OrderItem,
        as: 'items',
        include: [{
          model: Product,
          as: 'product'
        }]
      }]
    });

    if (!dayBill || dayBill.order_id !== order.id) {
      return res.status(404).json({ error: 'Bill not found' });
    }

    if (order.payment_mode === 'GUEST') {
      return res.status(400).json({ error: 'Cannot print guest orders' });
    }

    const printResults = [];
    let allPrintsSucceeded = true;
    let totalTicketsPrinted = 0;

    try {
      // Print each product the number of times specified by quantity
      for (const item of dayBill.items) {
        const singleProduct = [{
          product: item.product,
          unit_price: item.unit_price,
          quantity: 1,  // Always 1 per ticket
          total_price: item.unit_price  // Price for 1 item
        }];

        // Print 'quantity' times for this product
        for (let i = 0; i < item.quantity; i++) {
          const printResult = await printWithRetry(dayBill, order.unit, order, singleProduct);

          printResults.push({
            billId: dayBill.id,
            productId: item.product_id,
            productName: item.product.name_en,
            ticketNumber: i + 1,
            totalTickets: item.quantity,
            success: printResult.success,
            attempt: printResult.attempt,
            error: printResult.error
          });

          if (printResult.success) {
            totalTicketsPrinted++;
          } else {
            allPrintsSucceeded = false;
          }

          // Add delay between prints
          if (i < item.quantity - 1) {
            await new Promise(resolve => setTimeout(resolve, 500));
          }
        }

        // Delay between different products
        await new Promise(resolve => setTimeout(resolve, 300));
      }

      if (allPrintsSucceeded) {
        await dayBill.update({
          is_printed: true,
          printed_at: new Date()
        });

        res.json({
          success: true,
          printResults,
          totalTicketsPrinted
        });
      } else {
        res.status(500).json({
          error: 'Some prints failed',
          printResults,
          totalTicketsPrinted
        });
      }
    } catch (printError) {
      console.error('Print error:', printError);
      res.status(500).json({
        error: 'Print failed: ' + printError.message,
        printResults,
        totalTicketsPrinted
      });
    }
  } catch (error) {
    console.error('Retry print error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});


// GET scan for browser-based QR scanning (automatic verification & redirect)
router.get('/scan/:token', async (req, res) => {
  try {
    const { token } = req.params;

    const qrToken = await QRToken.findOne({
      where: { token },
      include: [{
        model: Order,
        as: 'order',
        include: [
          { model: PersonnelEmployee, as: 'employee' },
          { model: Unit, as: 'unit' },
          {
            model: OrderDayBill,
            as: 'dayBills',
            include: [
              { model: OrderItem, as: 'items', include: [{ model: Product, as: 'product' }] },
              {
                model: OrderItemV2,
                as: 'v2Items',
                include: [{
                  model: InventoryV2,
                  as: 'variant',
                  include: [
                    { model: ProductV2, as: 'product' },
                    { model: SizeV2, as: 'size' },
                    { model: ColorV2, as: 'color' }
                  ]
                }]
              }
            ]
          }
        ]
      }]
    });

    if (!qrToken || !qrToken.order) {
      return res.status(404).send('<div style="text-align:center; font-family: sans-serif; padding: 20px;"><h1>Invalid QR Code</h1><p>The code you scanned is not recognized or associated with an order.</p></div>');
    }

    const order = qrToken.order;

    if (qrToken.is_used) {
      return res.send(`
        <div style="text-align:center; font-family: sans-serif; padding: 20px; font-family: sans-serif;">
          <h1 style="color: #e74c3c;">Already Scanned</h1>
          <p>Order <b>#${order.code || order.id}</b> was already verified on:</p>
          <div style="background: #f9f9f9; padding: 15px; border-radius: 8px; margin: 10px 0;">
            <b>${new Date(qrToken.used_at).toLocaleString()}</b>
          </div>
          <a href="/" style="display:inline-block; padding: 10px 20px; background: #3498db; color: white; text-decoration: none; border-radius: 5px; margin-top:20px;">Back to Home</a>
        </div>
      `);
    }

    // Mark token as used
    await qrToken.update({
      is_used: true,
      used_at: new Date()
    });

    // Format Data for Socket/Display
    const employeeData = order.employee ? {
      code: order.employee.emp_code,
      name: `${order.employee.first_name || ''} ${order.employee.last_name || ''}`.trim(),
      address: order.employee.address
    } : null;

    // Flatten Items (V1 + V2) for socket
    const allItems = [];
    if (order.dayBills) {
      order.dayBills.forEach(bill => {
        if (bill.items) {
          bill.items.forEach(item => {
            allItems.push({
              name: item.product?.name_en || 'Unknown Product',
              price: item.price,
              quantity: item.quantity,
              total: item.total_price
            });
          });
        }
        if (bill.v2Items) {
          bill.v2Items.forEach(item => {
            const p = item.variant?.product;
            const s = item.variant?.size;
            const c = item.variant?.color;
            const name = p ? `${p.name} (${s?.name || ''}/${c?.name || ''})` : 'Unknown V2 Product';
            allItems.push({
              name,
              price: item.unit_price,
              quantity: item.quantity,
              total: item.total_price
            });
          });
        }
      });
    }

    // Notify connected clients with RICH data
    const io = req.app.get('io');
    if (io) {
      console.log('[Socket] Emitting rich qr-scan-result for order:', qrToken.order_id);
      io.emit('qr-scan-result', {
        success: true,
        message: 'Verified successfully',
        order_id: qrToken.order_id,
        order_code: (order && order.code) || qrToken.order_id,
        employee: employeeData,
        order: {
          id: order.id,
          code: order.code,
          date: order.createdAt,
          total_amount: order.total_amount,
          items: allItems
        }
      });
    }

    // Send Success Response to phone browser
    const frontendBase = process.env.FRONTEND_URL || '#';

    return res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Order Verified</title>
        <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;700&display=swap" rel="stylesheet">
        <style>
          :root {
            --primary: #27ae60;
            --secondary: #2c3e50;
            --bg: #f8fafc;
            --card: #ffffff;
            --text: #1e293b;
            --text-light: #64748b;
          }
          body {
            font-family: 'Outfit', sans-serif;
            background-color: var(--bg);
            color: var(--text);
            margin: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            padding: 20px;
            box-sizing: border-box;
          }
          .container {
            max-width: 450px;
            width: 100%;
            background: var(--card);
            border-radius: 24px;
            box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
            overflow: hidden;
            animation: slideUp 0.6s cubic-bezier(0.16, 1, 0.3, 1);
          }
          @keyframes slideUp {
            from { transform: translateY(30px); opacity: 0; }
            to { transform: translateY(0); opacity: 1; }
          }
          .header {
            background: linear-gradient(135deg, #27ae60 0%, #2ecc71 100%);
            padding: 40px 20px;
            text-align: center;
            color: white;
          }
          .check-icon {
            width: 70px;
            height: 70px;
            background: rgba(255, 255, 255, 0.2);
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            margin: 0 auto 15px;
            font-size: 40px;
            border: 2px solid rgba(255, 255, 255, 0.4);
          }
          .header h1 { margin: 0; font-size: 28px; font-weight: 700; }
          .header p { margin: 5px 0 0; opacity: 0.9; font-size: 16px; }
          
          .content { padding: 30px; }
          
          .order-info {
            background: #f1f5f9;
            padding: 20px;
            border-radius: 16px;
            margin-bottom: 25px;
          }
          .order-info .label { color: var(--text-light); font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }
          .order-info .value { color: var(--secondary); font-size: 18px; font-weight: 700; margin-top: 4px; }
          
          .items-list { margin-bottom: 25px; }
          .item {
            display: flex;
            justify-content: space-between;
            padding: 12px 0;
            border-bottom: 1px solid #f1f5f9;
          }
          .item:last-child { border-bottom: none; }
          .item-details { display: flex; flex-direction: column; }
          .item-name { font-weight: 600; font-size: 15px; }
          .item-qty { font-size: 13px; color: var(--text-light); margin-top: 2px; }
          .item-price { font-weight: 700; font-size: 15px; color: var(--secondary); }
          
          .total {
            margin-top: 15px;
            padding-top: 15px;
            border-top: 2px solid #f1f5f9;
            display: flex;
            justify-content: space-between;
            align-items: center;
          }
          .total-label { font-size: 18px; font-weight: 700; }
          .total-amount { font-size: 24px; font-weight: 800; color: var(--primary); }
          
          .employee-card {
            display: flex;
            align-items: center;
            background: #ecfdf5;
            padding: 16px;
            border-radius: 16px;
            border: 1px solid #d1fae5;
            margin-top: 10px;
          }
          .emp-avatar {
            width: 45px;
            height: 45px;
            background: var(--primary);
            color: white;
            border-radius: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            margin-right: 14px;
            flex-shrink: 0;
          }
          .emp-info { display: flex; flex-direction: column; }
          .emp-role { font-size: 11px; font-weight: 700; color: var(--primary); text-transform: uppercase; }
          .emp-name { font-size: 15px; font-weight: 600; color: var(--secondary); }
          .emp-code { font-size: 12px; color: var(--text-light); }
          
          .footer {
            padding: 0 30px 30px;
            text-align: center;
          }
          .btn {
            display: block;
            background: var(--secondary);
            color: white;
            padding: 16px;
            border-radius: 14px;
            text-decoration: none;
            font-weight: 700;
            font-size: 16px;
            transition: transform 0.2s;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
          }
          .btn:active { transform: scale(0.98); }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <div class="check-icon">✓</div>
            <h1>Verified</h1>
            <p>Order #${order.code || order.id}</p>
          </div>
          
          <div class="content">
            <div class="order-info">
              <div class="label">Accepted At</div>
              <div class="value">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
            </div>
            
            <div class="items-list">
              ${allItems.map(item => `
                <div class="item">
                  <div class="item-details">
                    <span class="item-name">${item.name}</span>
                    <span class="item-qty">Quantity: ${item.quantity}</span>
                  </div>
                  <span class="item-price">₹${parseFloat(item.total).toFixed(2)}</span>
                </div>
              `).join('')}
              
              <div class="total">
                <span class="total-label">Grand Total</span>
                <span class="total-amount">₹${parseFloat(order.total_amount).toFixed(2)}</span>
              </div>
            </div>
            
            ${order.employee ? `
              <div class="employee-card">
                <div class="emp-avatar">${order.employee.first_name?.[0] || 'E'}</div>
                <div class="emp-info">
                  <span class="emp-role">Served By</span>
                  <span class="emp-name">${order.employee.first_name || ''} ${order.employee.last_name || ''}</span>
                  <span class="emp-code">ID: ${order.employee.emp_code}</span>
                </div>
              </div>
            ` : ''}
          </div>
          
          <div class="footer">
            <a href="${frontendBase}" class="btn">Return to Kiosk</a>
          </div>
        </div>
      </body>
      </html>
    `);

  } catch (error) {
    console.error('QR scan GET error:', error);
    res.status(500).send('<div style="text-align:center; padding: 50px; font-family: sans-serif;"><h1>System Error</h1><p>Something went wrong during verification. Please try again or contact support.</p></div>');
  }
});

// Programmatic POST scan
router.post('/scan', async (req, res) => {
  try {
    const transaction = await sequelize.transaction();
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({ error: 'QR token required' });
    }

    const qrToken = await QRToken.findOne({
      where: { token },
      include: [{ model: Order, as: 'order' }]
    });

    if (!qrToken) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Invalid QR code' });
    }

    if (qrToken.is_used) {
      const errorMsg = 'This bill is already used. Cannot accept again.';
      // Fetch Order with full details including Employee
      const order = await Order.findByPk(qrToken.order_id, {
        include: [
          {
            model: PersonnelEmployee,
            as: 'employee',
            attributes: ['emp_code', 'first_name', 'last_name', 'address', 'mobile']
          },
          { model: Unit, as: 'unit' },
          {
            model: OrderDayBill,
            as: 'dayBills',
            include: [
              // V1 Items
              {
                model: OrderItem,
                as: 'items',
                include: [{ model: Product, as: 'product' }]
              },
              // V2 Items
              {
                model: OrderItemV2,
                as: 'v2Items',
                include: [{
                  model: InventoryV2,
                  as: 'variant',
                  include: [
                    { model: ProductV2, as: 'product' },
                    { model: SizeV2, as: 'size' },
                    { model: ColorV2, as: 'color' }
                  ]
                }]
              }
            ]
          }
        ],
        transaction
      });

      if (!order) {
        await transaction.rollback();
        return res.status(404).json({ error: 'Order not found' });
      }

      // Format Data for Display
      const employeeData = order.employee ? {
        code: order.employee.emp_code,
        name: `${order.employee.first_name || ''} ${order.employee.last_name || ''}`.trim(),
        address: order.employee.address
      } : null;

      // Flatten Items (V1 + V2)
      const allItems = [];
      if (order.dayBills) {
        order.dayBills.forEach(bill => {
          // V1
          if (bill.items) {
            bill.items.forEach(item => {
              allItems.push({
                name: item.product?.name_en || 'Unknown Product',
                price: item.price,
                quantity: item.quantity,
                total: item.total_price
              });
            });
          }
          // V2
          if (bill.v2Items) {
            bill.v2Items.forEach(item => {
              const p = item.variant?.product;
              const s = item.variant?.size;
              const c = item.variant?.color;
              const name = p ? `${p.name} (${s?.name || ''}/${c?.name || ''})` : 'Unknown V2 Product';
              allItems.push({
                name,
                price: item.unit_price,
                quantity: item.quantity,
                total: item.total_price
              });
            });
          }
        });
      }

      const io = req.app.get('io');
      if (io) {
        io.emit('qr-scan-result', {
          success: false,
          message: errorMsg,
          order_id: qrToken.order_id,
          order_code: (order && order.code) || qrToken.order_id,
          employee: employeeData,
          order: {
            id: order.id,
            code: order.code,
            date: order.createdAt,
            total_amount: order.total_amount,
            items: allItems
          }
        });
      }
      await transaction.rollback();
      return res.status(400).json({
        error: errorMsg,
        order: {
          id: order.id,
          code: order.code,
          date: order.createdAt,
          total_amount: order.total_amount,
          items: allItems
        },
        employee: employeeData
      });
    }

    // Mark as used
    await qrToken.update({
      is_used: true,
      used_at: new Date()
    }, { transaction });

    // Fetch Order with full details including Employee
    const order = await Order.findByPk(qrToken.order_id, {
      include: [
        {
          model: PersonnelEmployee,
          as: 'employee',
          attributes: ['emp_code', 'first_name', 'last_name', 'address', 'mobile']
        },
        { model: Unit, as: 'unit' },
        {
          model: OrderDayBill,
          as: 'dayBills',
          include: [
            // V1 Items
            {
              model: OrderItem,
              as: 'items',
              include: [{ model: Product, as: 'product' }]
            },
            // V2 Items
            {
              model: OrderItemV2,
              as: 'v2Items',
              include: [{
                model: InventoryV2,
                as: 'variant',
                include: [
                  { model: ProductV2, as: 'product' },
                  { model: SizeV2, as: 'size' },
                  { model: ColorV2, as: 'color' }
                ]
              }]
            }
          ]
        }
      ],
      transaction
    });

    if (!order) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    await transaction.commit();

    // Format Data for Display
    const employeeData = order.employee ? {
      code: order.employee.emp_code,
      name: `${order.employee.first_name || ''} ${order.employee.last_name || ''}`.trim(),
      address: order.employee.address
    } : null;

    // Flatten Items (V1 + V2)
    const allItems = [];
    if (order.dayBills) {
      order.dayBills.forEach(bill => {
        // V1
        if (bill.items) {
          bill.items.forEach(item => {
            allItems.push({
              name: item.product?.name_en || 'Unknown Product',
              price: item.price,
              quantity: item.quantity,
              total: item.total_price
            });
          });
        }
        // V2
        if (bill.v2Items) {
          bill.v2Items.forEach(item => {
            const p = item.variant?.product;
            const s = item.variant?.size;
            const c = item.variant?.color;
            const name = p ? `${p.name} (${s?.name || ''}/${c?.name || ''})` : 'Unknown V2 Product';
            allItems.push({
              name,
              price: item.unit_price,
              quantity: item.quantity,
              total: item.total_price
            });
          });
        }
      });
    }

    // Notify connected clients
    const io = req.app.get('io');
    if (io) {
      io.emit('qr-scan-result', {
        success: true,
        message: 'Verified successfully',
        order_id: qrToken.order_id,
        order_code: (order && order.code) || qrToken.order_id,
        employee: employeeData,
        order: {
          id: order.id,
          code: order.code,
          date: order.createdAt,
          total_amount: order.total_amount,
          items: allItems
        }
      });
    }

    return res.json({
      success: true,
      message: 'QR accepted. Details fetched.',
      order: {
        id: order.id,
        code: order.code,
        date: order.createdAt,
        total_amount: order.total_amount,
        items: allItems
      },
      employee: employeeData
    });

  } catch (error) {
    await transaction.rollback(); // Rollback on error
    console.error('QR scan error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;