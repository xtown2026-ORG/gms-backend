
import sequelize from '../config/database.js';

async function checkEmpColumns() {
    try {
        await sequelize.authenticate();
        const [results] = await sequelize.query("SHOW COLUMNS FROM personnel_employee LIKE 'mobile'");

        if (results.length > 0) {
            console.log('MOBILE_COLUMN_EXISTS');
        } else {
            console.log('MOBILE_COLUMN_MISSING');
        }
        process.exit(0);
    } catch (error) {
        console.error('Error:', error);
        process.exit(1);
    }
}

checkEmpColumns();
