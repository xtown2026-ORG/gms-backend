
import { EmployeeV2 } from './models/v2/index.js';
import sequelize from './config/database.js';

async function checkEmp42() {
    try {
        await sequelize.authenticate();
        console.log('DB Connected');

        // Check raw '42'
        const [results] = await sequelize.query("SELECT id, emp_code, password, self_password FROM personnel_employee WHERE emp_code IN ('2', '42')");
        console.log(results);

    } catch (error) {
        console.error(error);
    } finally {
        await sequelize.close();
    }
}
checkEmp42();
