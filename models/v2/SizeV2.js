import { DataTypes } from 'sequelize';
import sequelize from '../../config/database.js';

const SizeV2 = sequelize.define('SizeV2', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false,
        comment: 'Size label like S, M, L, 32B'
    },
    order: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        comment: 'Display order for sorting sizes'
    },
    is_active: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    },
    type: {
        type: DataTypes.STRING(50),
        allowNull: false,
        defaultValue: 'Alpha',
        comment: 'Type of size: Alpha, Numeric, etc. Stored as string to avoid Enum truncation errors.'
    }
}, {
    tableName: 'sizes_v2',
    timestamps: false
});

export default SizeV2;
