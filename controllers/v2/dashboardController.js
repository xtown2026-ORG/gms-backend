import { Op } from 'sequelize';
import { Order, OrderDayBill, OrderItem, Product, Unit } from '../../models/index.js';
import { OrderItemV2, InventoryV2, ProductV2 } from '../../models/v2/index.js';

export const getDashboardSummaryV2 = async (req, res, next) => {
    try {
        const { start_date, end_date, unit_id } = req.query;

        const billWhere = {};
        if (start_date && end_date) {
            billWhere.bill_date = { [Op.between]: [start_date, end_date] };
        } else if (start_date) {
            billWhere.bill_date = { [Op.gte]: start_date };
        } else if (end_date) {
            billWhere.bill_date = { [Op.lte]: end_date };
        }

        const orderWhere = {};
        if (unit_id && unit_id.trim() !== '') {
            orderWhere.unit_id = parseInt(unit_id);
        }

        const bills = await OrderDayBill.findAll({
            where: billWhere,
            include: [
                {
                    model: Order,
                    as: 'order',
                    where: Object.keys(orderWhere).length ? orderWhere : undefined,
                    include: [{
                        model: Unit,
                        as: 'unit',
                        attributes: ['id', 'name']
                    }]
                },
                {
                    model: OrderItem,
                    as: 'items',
                    include: [{
                        model: Product,
                        as: 'product',
                        attributes: ['id', 'name_en', 'name_ta', 'price']
                    }]
                },
                {
                    model: OrderItemV2,
                    as: 'v2Items',
                    include: [{
                        model: InventoryV2,
                        as: 'variant',
                        include: [{
                            model: ProductV2,
                            as: 'product',
                            attributes: ['id', 'name']
                        }]
                    }]
                }
            ]
        });

        const modes = {
            CASH: { count: 0, total: 0 },
            UPI: { count: 0, total: 0 }
            // FREE: { count: 0, total: 0 },
            // GUEST: { count: 0, total: 0 }
        };

        const productMap = new Map();
        const dailyMap = new Map();

        bills.forEach((bill) => {
            const order = bill.order;
            if (!order) return;

            const mode = order.payment_mode;
            const status = order.payment_status;
            const isPrinted = bill.is_printed;
            const amount = parseFloat(bill.amount || 0);

            let includeForTotals = false;
            // count as valid if printed OR if it's already PAID (revenue secured)
            includeForTotals = isPrinted || status === 'PAID';

            if (modes[mode] && includeForTotals) {
                modes[mode].count += 1;
                modes[mode].total += amount;

                const dateStr = bill.bill_date;
                const daily = dailyMap.get(dateStr) || { count: 0, amount: 0 };
                daily.count += 1;
                daily.amount += amount;
                dailyMap.set(dateStr, daily);

                // Aggregate V1 Products
                (bill.items || []).forEach((item) => {
                    const product = item.product;
                    if (!product) return;

                    const key = `v1-${product.id}`;
                    const existing = productMap.get(key) || {
                        product_id: product.id,
                        name_en: product.name_en,
                        name_ta: product.name_ta,
                        type: 'V1',
                        totalQty: 0,
                        totalAmount: 0
                    };
                    existing.totalQty += parseFloat(item.quantity || 0);
                    existing.totalAmount += parseFloat(item.total_price || 0);
                    productMap.set(key, existing);
                });

                // Aggregate V2 Products
                (bill.v2Items || []).forEach((item) => {
                    const product = item.variant?.product;
                    if (!product) return;

                    const key = `v2-${product.id}`;
                    const existing = productMap.get(key) || {
                        product_id: product.id,
                        name_en: product.name,
                        name_ta: product.name,
                        type: 'V2',
                        totalQty: 0,
                        totalAmount: 0
                    };
                    existing.totalQty += parseFloat(item.quantity || 0);
                    existing.totalAmount += parseFloat(item.total_price || 0);
                    productMap.set(key, existing);
                });
            }
        });

        const overall = Object.values(modes).reduce(
            (acc, m) => ({
                count: acc.count + m.count,
                total: acc.total + m.total
            }),
            { count: 0, total: 0 }
        );

        const products = Array.from(productMap.values()).sort((a, b) => b.totalAmount - a.totalAmount);
        const dailySeries = Array.from(dailyMap.entries())
            .map(([date, values]) => ({ date, ...values }))
            .sort((a, b) => new Date(a.date) - new Date(b.date));

        // --- Calculate Today's Specific Stats ---
        // Fix: Use Asia/Kolkata timezone to ensure "Today" matches user reality, not just UTC
        const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

        // Fetch Today's Bills
        const todayBills = await OrderDayBill.findAll({
            where: { bill_date: todayStr },
            include: [{
                model: Order,
                as: 'order',
                attributes: ['payment_mode', 'payment_status']
            }]
        });

        let todaySales = 0;
        let todaySoldCount = 0;
        let todayCollection = 0;

        todayBills.forEach(bill => {
            const order = bill.order;
            if (!order) return;
            const amount = parseFloat(bill.amount || 0);

            // Logic for Today's Sales (Valid Orders)
            // A sale is valid if it's Printed (delivered/official) OR if we have received Payment
            let isValidSale = bill.is_printed || order.payment_status === 'PAID';

            if (isValidSale) {
                todaySales += amount;
                todaySoldCount += 1;
            }

            // Logic for Today's Collection (Actual Payment Received)
            if (order.payment_status === 'PAID') {
                todayCollection += amount;
            }
        });

        // Calculate Current Stock Value (Inventory V2)
        const inventoryItems = await InventoryV2.findAll({
            attributes: ['stock', 'price']
        });

        const todayStock = inventoryItems.reduce((acc, item) => {
            return acc + (item.stock * parseFloat(item.price || 0));
        }, 0);

        res.json({
            modes,
            overall,
            products,
            dailySeries,
            billsCount: overall.count,
            todayStats: {
                sales: todaySales,
                soldCount: todaySoldCount,
                collection: todayCollection,
                stockValue: todayStock
            }
        });
    } catch (error) {
        next(error);
    }
};

/* ============================
   Unit-wise Order Statistics
============================ */
export const getUnitWiseStats = async (req, res, next) => {
    try {
        const { date } = req.query;
        // Fix: Use Asia/Kolkata timezone default if no date provided
        const targetDate = date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

        // Fetch bills for the target date with all necessary associations
        const bills = await OrderDayBill.findAll({
            where: {
                bill_date: targetDate
            },
            include: [
                {
                    model: Order,
                    as: 'order',
                    attributes: ['id', 'unit_id', 'payment_mode', 'payment_status', 'code'],
                    include: [{
                        model: Unit,
                        as: 'unit',
                        attributes: ['id', 'name', 'code']
                    }]
                },
                {
                    model: OrderItem,
                    as: 'items',
                    attributes: ['quantity', 'total_price']
                },
                {
                    model: OrderItemV2,
                    as: 'v2Items',
                    attributes: ['quantity', 'total_price']
                }
            ]
        });

        // Initialize Overall Stats
        const overall = {
            total_orders: 0,
            total_revenue: 0,
            total_items: 0,
            units_reporting: 0
        };

        const unitStatsMap = new Map();

        bills.forEach(bill => {
            const order = bill.order;
            if (!order || !order.unit) return;

            // Consistency Check: Only count "valid" bills (matching existing dashboard logic)
            // GUEST -> Must be PAID
            // Others -> Must be PRINTED (implies kitchen/processing accepted)
            const mode = order.payment_mode;
            const status = order.payment_status;
            let isValid = false;

            isValid = bill.is_printed || status === 'PAID';

            if (!isValid) return;

            const unitId = order.unit.id;
            const unitName = order.unit.name;

            // Initialize Unit Entry
            if (!unitStatsMap.has(unitId)) {
                unitStatsMap.set(unitId, {
                    unit_id: unitId,
                    unit_name: unitName,
                    order_count: 0,
                    revenue: 0,
                    item_count: 0,
                    payment_modes: {
                        CASH: { count: 0, total: 0 },
                        UPI: { count: 0, total: 0 }
                        // FREE: { count: 0, total: 0 },
                        // GUEST: { count: 0, total: 0 }
                    }
                });
            }

            const stats = unitStatsMap.get(unitId);
            const amount = parseFloat(bill.amount || 0);

            // Calculate Item Count (V1 + V2)
            let itemsCount = 0;
            if (bill.items) itemsCount += bill.items.reduce((sum, item) => sum + (item.quantity || 0), 0);
            if (bill.v2Items) itemsCount += bill.v2Items.reduce((sum, item) => sum + (item.quantity || 0), 0);

            // Update Unit Stats
            stats.order_count += 1;
            stats.revenue += amount;
            stats.item_count += itemsCount;

            // Update Payment Mode Stats
            if (stats.payment_modes[mode]) {
                stats.payment_modes[mode].count += 1;
                stats.payment_modes[mode].total += amount;
            }
        });

        // Compute Overall Aggregates from Unit Stats
        for (const stats of unitStatsMap.values()) {
            overall.total_orders += stats.order_count;
            overall.total_revenue += stats.revenue;
            overall.total_items += stats.item_count;
        }
        overall.units_reporting = unitStatsMap.size;

        res.json({
            success: true,
            date: targetDate,
            overall,
            unit_stats: Array.from(unitStatsMap.values())
        });

    } catch (error) {
        next(error);
    }
};
