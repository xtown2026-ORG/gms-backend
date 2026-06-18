import { DataTypes } from 'sequelize';
import sequelize from '../../config/database.js';

const ProductV2 = sequelize.define('ProductV2', {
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
    category_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: 'categories_v2',
            key: 'id'
        }
    },
    unit_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
            model: 'units', // Assuming the table name is 'units'
            key: 'id'
        }
    },
    base_price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        comment: 'Base price used for display if variants vary',
        get() {
            const value = this.getDataValue('base_price');
            return value === null ? null : parseFloat(value);
        }
    },
    image: {
        type: DataTypes.STRING,
        allowNull: true
    },
    is_active: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    }
}, {
    tableName: 'products_v2',
    timestamps: true,
    indexes: [
        {
            fields: ['category_id']
        },
        {
            fields: ['is_active']
        },
        {
            fields: ['base_price']
        }
    ]
});

export default ProductV2;
