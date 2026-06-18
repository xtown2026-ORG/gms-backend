
import sequelize from '../config/database.js';

async function checkColumns() {
    try {
        await sequelize.authenticate();
        const [results, metadata] = await sequelize.query("DESCRIBE users;");
        console.log(results);
        process.exit(0);
    } catch (error) {
        console.error('Error:', error);
        process.exit(1);
    }
}

checkColumns();
