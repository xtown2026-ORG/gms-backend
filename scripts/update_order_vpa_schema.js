
import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const updateOrderSchema = async () => {
    try {
        await sequelize.authenticate();
        console.log('Database connection established.');

        // Check if column exists
        const [results] = await sequelize.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_schema = DATABASE() 
      AND table_name = 'orders' 
      AND column_name = 'upi_vpa';
    `);

        if (results.length === 0) {
            console.log('Adding upi_vpa column to orders table...');
            await sequelize.query(`
        ALTER TABLE orders
        ADD COLUMN upi_vpa VARCHAR(255) NULL COMMENT 'Sender UPI ID (VPA) captured from Razorpay'
      `);
            console.log('Schema updated successfully.');
        } else {
            console.log('upi_vpa column already exists.');
        }

        process.exit(0);
    } catch (error) {
        console.error('Error updating schema:', error);
        process.exit(1);
    }
};

updateOrderSchema();
