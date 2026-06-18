import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';
import bcrypt from 'bcrypt';
import crypto from 'crypto';

const PersonnelEmployee = sequelize.define('PersonnelEmployee', {
    id: {
        type: DataTypes.STRING(36),
        primaryKey: true
    },
    emp_code: {
        type: DataTypes.STRING(50),
        allowNull: false,
        field: 'emp_code'
    },
    title: { type: DataTypes.STRING(20) },
    first_name: { type: DataTypes.STRING(200), field: 'first_name', allowNull: true },
    last_name: { type: DataTypes.STRING(100), field: 'last_name' , allowNull: true},
    gender: { type: DataTypes.STRING(20) , allowNull: true},
    company: { type: DataTypes.STRING(200) , allowNull: true},
    division_unit: { type: DataTypes.STRING(200) , allowNull: true},
    business_category: { type: DataTypes.STRING(200), allowNull: true },
    type_of_sector: { type: DataTypes.STRING(200) , allowNull: true},
    function: { type: DataTypes.STRING(200), allowNull: true },
    department: { type: DataTypes.STRING(200) , allowNull: true},
    sub_department: { type: DataTypes.STRING(200) , allowNull: true},
    zone_name: { type: DataTypes.STRING(200) , allowNull: true},
    line: { type: DataTypes.STRING(200) , allowNull: true},
    cost_center: { type: DataTypes.STRING(200) , allowNull: true},
    country: { type: DataTypes.STRING(200), allowNull: true },
    zone: { type: DataTypes.STRING(200) , allowNull: true},
    state: { type: DataTypes.STRING(200) , allowNull: true},
    district: { type: DataTypes.STRING(200) , allowNull: true},
    base_location: { type: DataTypes.STRING(200) , allowNull: true},
    work_location: { type: DataTypes.STRING(200) , allowNull: true},
    personal_email: { type: DataTypes.STRING(200), allowNull: true },
    email: { type: DataTypes.STRING(200), field: 'email' , allowNull: true},
    designation: { type: DataTypes.STRING(200) , allowNull: true},
    emp_type_text: { type: DataTypes.STRING(100) , allowNull: true}, // "Employee Category Type"
    confirmation_status_text: { type: DataTypes.STRING(100) , allowNull: true}, // "Confirmation Status"
    address: { type: DataTypes.STRING(500), field: 'address', allowNull: true },
    address_line_2: { type: DataTypes.STRING(500) , allowNull: true},
    perm_state: { type: DataTypes.STRING(200) , allowNull: true},
    city: { type: DataTypes.STRING(200), field: 'city', allowNull: true },
    perm_country: { type: DataTypes.STRING(200) , allowNull: true },
    mobile: { type: DataTypes.STRING(50), field: 'mobile', allowNull: true },
    password: {
        type: DataTypes.STRING(255),
        allowNull: true
    },
    is_active: {
        type: DataTypes.TINYINT(1),
        defaultValue: 1
    },
    status: {
        type: DataTypes.SMALLINT,
        defaultValue: 1
    },
    deleted: {
        type: DataTypes.TINYINT(1),
        defaultValue: 0
    },
    del_tag: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    }
}, {
    tableName: 'personnel_employee',
    timestamps: false,
    indexes: [
        {
            unique: true,
            fields: ['emp_code']
        }
    ]
});

PersonnelEmployee.prototype.comparePassword = async function (passwordInput) {
    // Check 'password' column (Raw text)
    if (this.password && this.password === passwordInput) {
        return true;
    }

    return false;
};

export default PersonnelEmployee;
