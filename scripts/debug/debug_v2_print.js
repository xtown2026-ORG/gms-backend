
import { OrderDayBill } from './models/index.js';
import { OrderItemV2, InventoryV2, ProductV2, SizeV2, ColorV2 } from './models/v2/index.js';
import sequelize from './config/database.js';

async function testQuery() {
    try {
        await sequelize.authenticate();
        console.log('DB Connected');

        // Fetch SPECIFIC bill 160
        const bills = await OrderDayBill.findAll({
            where: { id: 160 },
            include: [{
                model: OrderItemV2,
                as: 'v2Items',
                required: false, // Left Join to see if Items missing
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

        console.log(`Found ${bills.length} bills with V2 items.`);
        if (bills.length > 0) {
            const bill = bills[0];
            console.log(`Bill ID: ${bill.id}`);
            console.log(`V2 Items Count: ${bill.v2Items.length}`);
            console.log('First Item:', JSON.stringify(bill.v2Items[0], null, 2));
        } else {
            console.log('No bills found with V2 Items. Association might be broken or data is missing.');
        }

    } catch (error) {
        console.error('Query Failed:', error);
    } finally {
        await sequelize.close();
    }
}

testQuery();
