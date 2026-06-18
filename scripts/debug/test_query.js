import sequelize from './config/database.js';
import { Order, User, Unit, OrderDayBill, QRToken } from './models/index.js';
import { OrderItemV2, InventoryV2, ProductV2, SizeV2, ColorV2 } from './models/v2/index.js';

async function test() {
    try {
        console.log('Testing Order.findAndCountAll...');
        const result = await Order.findAndCountAll({
            limit: 10,
            offset: 0,
            include: [
                { model: User, as: 'user', attributes: ['id', 'username'] },
                { model: Unit, as: 'unit', attributes: ['id', 'name'] },
                { model: QRToken, as: 'qrToken' },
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
            ],
            order: [['createdAt', 'DESC']],
            distinct: true
        });
        console.log('Success! Found', result.count, 'orders.');
    } catch (error) {
        console.error('FAILED!');
        console.error('Error name:', error.name);
        console.error('Error message:', error.message);
        if (error.original) {
            console.error('Original error message:', error.original.message);
            // console.error('SQL:', error.sql);
        }
    } finally {
        await sequelize.close();
    }
}

test();
