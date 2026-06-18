
import sequelize from '../config/database.js';
import { DataTypes } from 'sequelize';

const migrate = async () => {
    try {
        await sequelize.authenticate();
        console.log('Database connection established.');

        const queryInterface = sequelize.getQueryInterface();
        const tableInfo = await queryInterface.describeTable('users');

        if (!tableInfo.mobile) {
            console.log('Adding mobile column to users table...');
            await queryInterface.addColumn('users', 'mobile', {
                type: DataTypes.STRING,
                allowNull: true
            });
            console.log('Mobile column added successfully.');
        } else {
            console.log('Mobile column already exists.');
        }

        process.exit(0);
    } catch (error) {
        console.error('Migration failed:', error);
        process.exit(1);
    }
};

migrate();
