import { DataTypes } from 'sequelize';
import sequelize from '../../config/database.js';

const ColorV2 = sequelize.define('ColorV2', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false
    },
    hex_code: {
        type: DataTypes.STRING,
        allowNull: true
    },
    is_active: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    }
}, {
    tableName: 'colors_v2',
    timestamps: false
});

export default ColorV2;
