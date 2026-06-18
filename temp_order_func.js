
// GET ORDER BY ID V2
export const getOrderByIdV2 = async (req, res, next) => {
    try {
        const { id } = req.params;
        const order = await Order.findByPk(id, {
            include: [
                {
                    model: User,
                    as: 'user',
                    attributes: ['id', 'username']
                },
                {
                    model: Unit,
                    as: 'unit',
                    attributes: ['id', 'name', 'code']
                },
                {
                    model: QRToken,
                    as: 'qrToken',
                    attributes: ['token', 'is_used', 'used_at']
                },
                {
                    model: OrderDayBill,
                    as: 'dayBills',
                    include: [{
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
                }
            ]
        });

        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        // Access Control
        if (req.userRole !== 'admin') {
            if (req.userRole === 'employee') {
                if (order.employee_id !== req.userId) {
                    return res.status(403).json({ error: 'Access denied: You can only view your own orders' });
                }
            } else {
                if (order.user_id !== req.userId) {
                    return res.status(403).json({ error: 'Access denied: You can only view your own orders' });
                }
            }
        }

        res.json({ success: true, order });
    } catch (error) {
        next(error);
    }
};
