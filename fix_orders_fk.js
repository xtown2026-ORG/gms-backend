
import sequelize from './config/database.js';

const runFix = async () => {
    try {
        console.log('Connecting to database...');
        await sequelize.authenticate();
        console.log('Connected.');

        console.log('Fixing orphan orders...');
        // Update orders that reference non-existent users
        const query = `
      UPDATE orders 
      SET user_id = NULL 
      WHERE user_id IS NOT NULL 
      AND user_id NOT IN (SELECT id FROM users);
    `;

        // In raw queries, Sequelize returns [results, metadata]. 
        // For UPDATE in MySQL, metadata usually contains affectedRows.
        const [results, metadata] = await sequelize.query(query);
        console.log('Fix executed.');
        if (metadata) {
            console.log(`Affected rows: ${metadata.affectedRows}`);
        } else {
            console.log('Result:', results);
        }

        console.log('Repair complete. You can now restart the server.');
        process.exit(0);
    } catch (error) {
        console.error('Error fixing database:', error);
        process.exit(1);
    }
};

runFix();
