
import sequelize from '../config/database.js';

async function checkSchema() {
    try {
        await sequelize.authenticate();
        console.log('DB Connected.');

        const [results] = await sequelize.query("SHOW COLUMNS FROM orders LIKE 'order_status'");
        if (results.length > 0) {
            console.log('SUCCESS: order_status column exists.');
            console.log('Details:', results[0]);
        } else {
            console.log('FAILURE: order_status column MISSING. Restart server to apply patch.');
        }

    } catch (err) {
        console.error('Error:', err);
    } finally {
        await sequelize.close();
    }
}

checkSchema();
