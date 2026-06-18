import { Op } from 'sequelize';
import { Order, OrderDayBill, OrderItem, Product, Unit } from '../../models/index.js';
import { OrderItemV2, InventoryV2, ProductV2, SizeV2, ColorV2 } from '../../models/v2/index.js';

export const getLogsV2 = async (req, res, next) => {
    try {
        const {
            start_date,
            end_date,
            unit_id,
            payment_mode,
            order_status,
            page = 1,
            limit = 10
        } = req.query;

        const where = {};
        const orderWhere = {};

        if (start_date && end_date) {
            where.bill_date = { [Op.between]: [start_date, end_date] };
        } else if (start_date) {
            where.bill_date = { [Op.gte]: start_date };
        } else if (end_date) {
            where.bill_date = { [Op.lte]: end_date };
        }

        if (unit_id && unit_id.trim() !== '') {
            orderWhere.unit_id = parseInt(unit_id);
        }
        if (payment_mode) orderWhere.payment_mode = payment_mode;
        if (order_status) orderWhere.order_status = order_status;

        // Search Filter
        if (req.query.search) {
            const search = req.query.search;
            const isNumeric = !isNaN(search);
            const searchConditions = [
                { code: { [Op.like]: `%${search}%` } },
                { emp_code: { [Op.like]: `%${search}%` } }
            ];

            if (isNumeric) {
                searchConditions.push({ id: parseInt(search) });
                searchConditions.push({ total_amount: parseFloat(search) });
            }

            orderWhere[Op.or] = searchConditions;
        }

        const pageNum = Math.max(1, parseInt(page));
        const limitNum = Math.max(1, parseInt(limit));
        const offset = (pageNum - 1) * limitNum;

        const { count, rows: bills } = await OrderDayBill.findAndCountAll({
            where,
            include: [{
                model: Order,
                as: 'order',
                where: Object.keys(orderWhere).length > 0 ? orderWhere : undefined,
                required: true,
                include: [{
                    model: Unit,
                    as: 'unit',
                    attributes: ['id', 'name', 'code']
                }]
            }, {
                model: OrderItem,
                as: 'items',
                include: [{
                    model: Product,
                    as: 'product',
                    attributes: ['id', 'name_en', 'name_ta']
                }]
            }, {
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
            }],
            order: [['bill_date', 'DESC'], ['createdAt', 'DESC']],
            limit: limitNum,
            offset: offset
        });

        const logs = [];
        bills.forEach(bill => {
            const baseLog = {
                id: bill.id,
                bill_date: bill.bill_date,
                amount: bill.amount,
                is_printed: bill.is_printed,
                printed_at: bill.printed_at,
                order_id: bill.order?.id,
                payment_mode: bill.order?.payment_mode,
                payment_status: bill.order?.payment_status,
                order_status: bill.order?.order_status,
                unit: bill.order?.unit
            };

            // V1 Items
            (bill.items || []).forEach(item => {
                logs.push({
                    ...baseLog,
                    type: 'V1',
                    item_id: item.id,
                    product_name: item.product?.name_en || 'Unknown',
                    variant_info: 'N/A',
                    quantity: item.quantity,
                    total: item.total_price
                });
            });

            // V2 Items
            (bill.v2Items || []).forEach(item => {
                const variant = item.variant;
                const pName = variant?.product?.name || 'Unknown';
                const sName = variant?.size?.name || '-';
                const cName = variant?.color?.name || '-';

                logs.push({
                    ...baseLog,
                    type: 'V2',
                    item_id: item.id,
                    product_name: pName,
                    variant_info: `${sName} / ${cName}`,
                    quantity: item.quantity,
                    total: item.total_price
                });
            });

            if ((bill.items?.length || 0) === 0 && (bill.v2Items?.length || 0) === 0) {
                logs.push({ ...baseLog, type: 'EMPTY', product_name: 'No Items' });
            }
        });

        // Enhancing logs with Employee/User info from the order
        const enhancedLogs = logs.map(log => {
            // Find the original bill to access the order
            const bill = bills.find(b => b.id === log.id);
            const order = bill?.order;
            return {
                ...log,
                employee_id: order?.employee_id || null,
                emp_code: order?.emp_code || null,
                user_id: order?.user_id || null
            };
        });

        res.json({
            success: true,
            logs: enhancedLogs,
            total: count,
            page: pageNum,
            totalPages: Math.ceil(count / limitNum)
        });

    } catch (error) {
        next(error);
    }
};

export const getLogByIdV2 = async (req, res, next) => {
    try {
        const { id } = req.params;

        const bill = await OrderDayBill.findByPk(id, {
            include: [{
                model: Order,
                as: 'order',
                required: true,
                include: [{
                    model: Unit,
                    as: 'unit',
                    attributes: ['id', 'name', 'code']
                }]
            }, {
                model: OrderItem,
                as: 'items',
                include: [{
                    model: Product,
                    as: 'product',
                    attributes: ['id', 'name_en', 'name_ta']
                }]
            }, {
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
            }]
        });

        if (!bill) {
            return res.status(404).json({ success: false, message: 'Log not found' });
        }

        const baseLog = {
            id: bill.id,
            bill_date: bill.bill_date,
            amount: bill.amount,
            is_printed: bill.is_printed,
            printed_at: bill.printed_at,
            order_id: bill.order?.id,
            payment_mode: bill.order?.payment_mode,
            payment_status: bill.order?.payment_status,
            unit: bill.order?.unit
        };

        const logs = [];

        // V1 Items
        (bill.items || []).forEach(item => {
            logs.push({
                ...baseLog,
                type: 'V1',
                item_id: item.id,
                product_name: item.product?.name_en || 'Unknown',
                variant_info: 'N/A',
                quantity: item.quantity,
                total: item.total_price
            });
        });

        // V2 Items
        (bill.v2Items || []).forEach(item => {
            const variant = item.variant;
            const pName = variant?.product?.name || 'Unknown';
            const sName = variant?.size?.name || '-';
            const cName = variant?.color?.name || '-';

            logs.push({
                ...baseLog,
                type: 'V2',
                item_id: item.id,
                product_name: pName,
                variant_info: `${sName} / ${cName}`,
                quantity: item.quantity,
                total: item.total_price
            });
        });

        if (logs.length === 0) {
            logs.push({ ...baseLog, type: 'EMPTY', product_name: 'No Items' });
        }

        // Return the detailed log (array of items for this bill)
        const enhancedLog = logs.map(log => ({
            ...log,
            employee_id: bill.order?.employee_id || null,
            emp_code: bill.order?.emp_code || null,
            user_id: bill.order?.user_id || null
        }));

        res.json({ success: true, log: enhancedLog });
    } catch (error) {
        next(error);
    }
};
