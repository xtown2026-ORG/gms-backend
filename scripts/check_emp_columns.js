
import sequelize from '../config/database.js';

async function checkEmpColumns() {
    try {
        await sequelize.authenticate();
        const [results, metadata] = await sequelize.query("DESCRIBE personnel_employee;");
        const fields = results.map(r => r.Field);
        console.log('Columns in personnel_employee:', fields);

        if (fields.includes('mobile')) {
            console.log('SUCCESS: Mobile column exists.');
        } else {
            console.log('FAIL: Mobile column MISSING.');
        }
        process.exit(0);
    } catch (error) {
        console.error('Error:', error);
        process.exit(1);
    }
}

checkEmpColumns();
