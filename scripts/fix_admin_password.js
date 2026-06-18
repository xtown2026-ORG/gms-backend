
import sequelize from '../config/database.js';
import { User } from '../models/index.js';

const fixAdminPassword = async () => {
    try {
        await sequelize.authenticate();
        console.log('Database connection established.');

        const admin = await User.findOne({ where: { username: 'appu' } });
        if (admin) {
            console.log('Found admin user. Updating password...');
            admin.password_hash = 'appu123'; // Trigger hook to hash
            await admin.save();
            console.log('Admin password updated to "appu123".');
        } else {
            console.log('Admin user not found, creating...');
            await User.create({
                username: 'appu',
                password_hash: 'appu123',
                role: 'admin'
            });
            console.log('Admin user created.');
        }

        process.exit(0);
    } catch (error) {
        console.error('Error:', error);
        process.exit(1);
    }
};

fixAdminPassword();
