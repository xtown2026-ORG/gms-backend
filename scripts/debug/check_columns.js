
import sequelize from './config/database.js';

async function listColumns() {
    try {
        await sequelize.authenticate();
        const [results] = await sequelize.query('DESCRIBE personnel_employee');
        console.log('Columns in personnel_employee:');
        results.forEach(col => {
            console.log(`- ${col.Field} (${col.Type})`);
        });
    } catch (e) {
        console.error(e);
    } finally {
        await sequelize.close();
    }
}

listColumns();
