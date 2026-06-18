import sequelize from './config/database.js';

async function fixSizeTypeColumn() {
    try {
        await sequelize.authenticate();
        console.log('DB Connected');

        // Alter the column to VARCHAR(50)
        await sequelize.query(`
            ALTER TABLE sizes_v2 
            MODIFY COLUMN type VARCHAR(50) NOT NULL DEFAULT 'Alpha'
        `);

        console.log('✅ Successfully changed type column to VARCHAR(50)');

    } catch (error) {
        console.error('❌ Error:', error.message);
    } finally {
        await sequelize.close();
    }
}

fixSizeTypeColumn();
