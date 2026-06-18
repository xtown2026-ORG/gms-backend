import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const Unit = sequelize.define('Unit', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },

  name: {
    type: DataTypes.STRING(100),
    allowNull: false
  },

  code: {
    type: DataTypes.STRING(50),   // IMPORTANT: fixed length
    allowNull: false
  },

  printer_ip: {
    type: DataTypes.STRING(45),   // supports IPv4 + IPv6
    allowNull: false
  },

  printer_port: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 9100
  },

  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true
  }

}, {
  tableName: 'units',
  timestamps: true,

  indexes: [
    {
      unique: true,
      name: 'uniq_unit_code',
      fields: ['code']
    }
  ]
});

export default Unit;
