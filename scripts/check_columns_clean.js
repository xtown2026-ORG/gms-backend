
import sequelize from '../config/database.js';

async function checkColumns() {
    try {
        await sequelize.authenticate();
        const [results, metadata] = await sequelize.query("DESCRIBE users;");
        const fields = results.map(r => r.Field);
        console.log('Columns:', fields);
        process.exit(0);
    } catch (error) {
        console.error('Error:', error);
        process.exit(1);
    }
}

checkColumns();
