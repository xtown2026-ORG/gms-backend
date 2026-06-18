import sequelize from '../config/database.js';

async function updateOrderSchema() {
    const transaction = await sequelize.transaction();
    try {
        console.log('Starting Order Schema Update...');

        // 1. Add employee_id column if not exists
        try {
            await sequelize.query(
                "ALTER TABLE `orders` ADD COLUMN `employee_id` VARCHAR(36) NULL AFTER `user_id`;",
                { transaction }
            );
            console.log('✅ Added employee_id column.');
        } catch (error) {
            if (error.original && error.original.code === 'ER_DUP_FIELDNAME') {
                console.log('ℹ️ employee_id column already exists.');
            } else {
                throw error;
            }
        }

        // 2. Modify user_id to allow NULL
        // Note: We need to handle potential Foreign Key constraints if they exist.
        // If strict mode is on or FK exists, we might need:
        // ALTER TABLE orders DROP FOREIGN KEY orders_ibfk_1;
        // ALTER TABLE orders MODIFY user_id INTEGER NULL;
        // ALTER TABLE orders ADD CONSTRAINT orders_ibfk_1 FOREIGN KEY (user_id) REFERENCES users(id);

        // Attempt simple modify first
        try {
            await sequelize.query(
                "ALTER TABLE `orders` MODIFY COLUMN `user_id` INTEGER NULL;",
                { transaction }
            );
            console.log('✅ Modified user_id to allow NULL.');
        } catch (err) {
            console.warn('⚠️ Could not modify user_id directly. If it fails due to FK, manual update might be needed.', err.message);
            // If it's a FK issue, we might proceed as the column might naturally allow nulls depending on DB creation, 
            // but 'allowNull: false' in model usually implies NOT NULL in DB.
            throw err;
        }

        await transaction.commit();
        console.log('🎉 Schema update completed successfully.');
    } catch (error) {
        await transaction.rollback();
        console.error('❌ Schema update failed:', error);
    } finally {
        process.exit();
    }
}

updateOrderSchema();
