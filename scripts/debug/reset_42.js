
import { EmployeeV2 } from './models/v2/index.js';
import sequelize from './config/database.js';

async function resetEmp42() {
    try {
        await sequelize.authenticate();

        const emp = await EmployeeV2.findOne({ where: { emp_code: '42' } });
        if (emp) {
            console.log(`Resetting password for ${emp.first_name}...`);
            await emp.update({ self_password: null });
            console.log('Password set to NULL. You can now login with 1234 to claim it.');
        } else {
            console.log('Emp 42 not found.');
        }

    } catch (e) {
        console.error(e);
    } finally {
        await sequelize.close();
    }
}

resetEmp42();
