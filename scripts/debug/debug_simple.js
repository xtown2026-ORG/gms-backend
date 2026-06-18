
import { OrderDayBill } from './models/index.js';
import { OrderItemV2 } from './models/v2/index.js';
import sequelize from './config/database.js';

async function testQuery() {
    try {
        await sequelize.authenticate();
        console.log('DB Connected');

        const bills = await OrderDayBill.findAll({
            where: { id: 160 },
            include: [{
                model: OrderItemV2,
                as: 'v2Items',
                include: ['variant'] // Use string alias if registered, or object
            }]
        });

        if (bills.length > 0) {
            const item = bills[0].v2Items[0];
            console.log(`Bill 160 found. V2 Items: ${bills[0].v2Items.length}`);
            console.log(`Item 1 Variant: ${item.variant ? 'FOUND' : 'MISSING'}`);
            if (item.variant) console.log(`Variant Stock: ${item.variant.stock}`);

        } else {
            console.log('Bill 160 NOT FOUND.');
        }

    } catch (error) {
        console.error('Error:', error);
    } finally {
        await sequelize.close();
    }
}

testQuery();
