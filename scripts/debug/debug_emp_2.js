
import { EmployeeV2 } from './models/v2/index.js';
import sequelize from './config/database.js';

async function checkEmployee() {
    try {
        await sequelize.authenticate();
        console.log('DB Connected');

        let emp = await EmployeeV2.findOne({
            where: { emp_code: '00002' }
        });

        if (!emp) {
            emp = await EmployeeV2.findOne({ where: { emp_code: '2' } });
        }

        const result = {
            found: !!emp,
            id: emp?.id,
            emp_code: emp?.emp_code,
            is_active: emp?.is_active,
            deleted: emp?.deleted,
            self_password: emp?.self_password,
            match_1234: emp ? await emp.comparePassword('1234') : false,
            plain_match: emp ? emp.self_password === '1234' : false
        };

        const fs = await import('fs');
        fs.writeFileSync('status.json', JSON.stringify(result, null, 2));
        console.log('Written to status.json');

    } catch (error) {
        console.error('Error:', error);
    } finally {
        await sequelize.close();
    }
}

checkEmployee();
