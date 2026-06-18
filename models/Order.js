import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const Order = sequelize.define('Order', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'users',
      key: 'id'
    }
  },
  employee_id: {
    type: DataTypes.STRING(36), // Matching PersonnelEmployee.id (varchar 36)
    allowNull: true,
    references: {
      model: 'personnel_employee',
      key: 'id'
    }
  },
  emp_code: {
    type: DataTypes.STRING(50),
    allowNull: true,
    comment: 'Employee code for billing - captured from login or validated input'
  },
  unit_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'units',
      key: 'id'
    }
  },
  code: {
    type: DataTypes.STRING(50),
    allowNull: false
  },
  payment_mode: {
    type: DataTypes.ENUM('PENDING', 'UPI', 'CASH', 'FREE', 'GUEST'),
    allowNull: false,
    defaultValue: 'PENDING'
  },
  payment_status: {
    type: DataTypes.ENUM('PENDING', 'PAID', 'FAILED'),
    allowNull: false,
    defaultValue: 'PENDING'
  },
  order_status: {
    type: DataTypes.ENUM('PENDING', 'PACKING', 'DELIVERED', 'CANCELLED'),
    allowNull: false,
    defaultValue: 'PENDING',
    comment: 'Fulfillment status: PENDING -> PACKING -> DELIVERED'
  },
  total_amount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false
  },
  razorpay_order_id: {
    type: DataTypes.STRING,
    allowNull: true
  },
  razorpay_payment_id: {
    type: DataTypes.STRING,
    allowNull: true
  },
  razorpay_signature: {
    type: DataTypes.STRING,
    allowNull: true
  },
  upi_vpa: {
    type: DataTypes.STRING,
    allowNull: true,
    comment: 'Sender UPI ID (VPA) captured from Razorpay'
  },
  delivery_address: {
    type: DataTypes.TEXT,
    allowNull: true,
    comment: 'Snapshot of employee address at time of order'
  }
}, {
  tableName: 'orders',
  timestamps: true
});

export default Order;

