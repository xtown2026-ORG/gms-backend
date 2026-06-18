import { DataTypes } from 'sequelize';
import sequelize from '../../config/database.js';

const OrderItemV2 = sequelize.define('OrderItemV2', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    order_day_bill_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: 'order_day_bills',
            key: 'id'
        }
    },
    inventory_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: 'inventory_v2',
            key: 'id'
        },
        comment: 'Link to specific variant (size/color)'
    },
    quantity: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
    },
    unit_price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false
    },
    total_price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false
    }
}, {
    tableName: 'order_items_v2',
    timestamps: true
});

export default OrderItemV2;
