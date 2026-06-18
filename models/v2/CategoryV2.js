import { DataTypes } from 'sequelize';
import sequelize from '../../config/database.js';

const CategoryV2 = sequelize.define('CategoryV2', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false
    },
    slug: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    parent_id: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    gender: {
        type: DataTypes.ENUM('Men', 'Women', 'Kids', 'Unisex'),
        allowNull: false,
        defaultValue: 'Women'
    },
    is_active: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    }
}, {
    tableName: 'categories_v2',
    timestamps: true
});

export default CategoryV2;
