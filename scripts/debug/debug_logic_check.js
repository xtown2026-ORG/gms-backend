
import { OrderDayBill } from './models/index.js';
import { OrderItemV2, InventoryV2, ProductV2, SizeV2, ColorV2 } from './models/v2/index.js';
import sequelize from './config/database.js';

async function testLogic() {
    try {
        await sequelize.authenticate();
        console.log('DB Connected');

        const bills = await OrderDayBill.findAll({
            where: { id: 160 },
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
        });

        if (bills.length === 0) {
            console.log('Bill 160 not found');
            return;
        }

        const dayBill = bills[0];
        const groupedItems = {};

        console.log(`Processing ${dayBill.v2Items.length} items...`);

        dayBill.v2Items.forEach(item => {
            const vid = item.inventory_id;
            console.log(`Item ID: ${item.id}, Inventory ID: ${vid}, Total Price: ${item.total_price}`);

            if (!groupedItems[vid]) {
                const p = item.variant?.product;
                const s = item.variant?.size;
                const c = item.variant?.color;

                if (!p) {
                    console.log('ERROR: Product missing for variant!', item.variant);
                    return;
                }

                groupedItems[vid] = {
                    product: {
                        name_en: `${p.name} (${s.name} / ${c.name})`,
                        name_ta: p.name
                    },
                    unit_price: parseFloat(item.unit_price),
                    quantity: 0,
                    total_price: 0
                };
            }
            groupedItems[vid].quantity += item.quantity;
            groupedItems[vid].total_price += parseFloat(item.total_price);
        });

        const allBillProducts = Object.values(groupedItems);
        console.log('Grouped Products:', JSON.stringify(allBillProducts, null, 2));

        let total = 0;
        for (const i of allBillProducts) total += Number(i.total_price || 0);
        console.log(`Calculated Total: ${total}`);

    } catch (error) {
        console.error('Error:', error);
    } finally {
        await sequelize.close();
    }
}

testLogic();
