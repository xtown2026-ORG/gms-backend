
import sequelize from '../config/database.js';
import { User } from '../models/index.js';

const updateMoni = async () => {
    try {
        await sequelize.authenticate();
        const [updated] = await User.update(
            { mobile: '9876543210' },
            { where: { username: 'Moni' } }
        );

        if (updated > 0) {
            console.log('Successfully updated mobile for user Moni');
        } else {
            console.log('User Moni not found or not updated');
        }
        process.exit(0);
    } catch (error) {
        console.error('Error:', error);
        process.exit(1);
    }
};

updateMoni();
