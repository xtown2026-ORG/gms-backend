import { DataTypes } from 'sequelize';
import sequelize from '../../config/database.js';

const ProductImageV2 = sequelize.define('ProductImageV2', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    product_id: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    url: {
        type: DataTypes.STRING,
        allowNull: false
    },
    alt_text: {
        type: DataTypes.STRING,
        allowNull: true
    },
    is_primary: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    }
}, {
    tableName: 'product_images_v2',
    timestamps: true
});

export default ProductImageV2;
