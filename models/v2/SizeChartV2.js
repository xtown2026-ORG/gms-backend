import { DataTypes } from 'sequelize';
import sequelize from '../../config/database.js';

const SizeChartV2 = sequelize.define('SizeChartV2', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    category_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: 'categories_v2',
            key: 'id'
        }
    },
    image_url: {
        type: DataTypes.STRING,
        allowNull: true
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: true
    }
}, {
    tableName: 'size_charts_v2',
    timestamps: true
});

export default SizeChartV2;
