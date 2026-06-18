import { DataTypes } from 'sequelize';
import sequelize from '../../config/database.js';

const InventoryV2 = sequelize.define('InventoryV2', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    product_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: 'products_v2',
            key: 'id'
        }
    },
    size_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: 'sizes_v2',
            key: 'id'
        }
    },
    color_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: 'colors_v2',
            key: 'id'
        }
    },
    stock: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    },
    price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        comment: 'Specific price for this variant',
        get() {
            const value = this.getDataValue('price');
            return value === null ? null : parseFloat(value);
        }
    }
}, {
    tableName: 'inventory_v2',
    timestamps: true,
    indexes: [
        {
            fields: ['product_id']
        },
        {
            fields: ['size_id']
        },
        {
            fields: ['color_id']
        },
        {
            fields: ['price']
        }
    ]
});

export default InventoryV2;
