
import { Sequelize } from 'sequelize';

async function migrate() {
    try {
        const password = 'root';
        const sequelize = new Sequelize('gms', 'root', password, {
            host: 'localhost',
            dialect: 'mysql',
            logging: console.log
        });

        console.log('Authenticating...');
        await sequelize.authenticate();
        console.log('Connected to database.');

        console.log('Checking for emp_code column in orders table...');
        const [results] = await sequelize.query("SHOW COLUMNS FROM `orders` LIKE 'emp_code'");

        if (results.length === 0) {
            console.log('Adding emp_code column...');
            await sequelize.query("ALTER TABLE `orders` ADD COLUMN `emp_code` VARCHAR(50) NULL COMMENT 'Employee code for billing - captured from login or validated input'");
            console.log('Column added successfully.');
        } else {
            console.log('Column emp_code already exists.');
        }

        await sequelize.close();
    } catch (error) {
        console.error('Migration failed:', error);
    }
}

migrate();
