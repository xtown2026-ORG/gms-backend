import CategoryV2 from './CategoryV2.js';
import ProductV2 from './ProductV2.js';
import SizeV2 from './SizeV2.js';
import ColorV2 from './ColorV2.js';
import InventoryV2 from './InventoryV2.js';
import ProductImageV2 from './ProductImageV2.js';
import SizeChartV2 from './SizeChartV2.js';
import OrderItemV2 from './OrderItemV2.js';
import EmployeeV2 from './EmployeeV2.js';
// Note: We'll need to import OrderDayBill from the parent models if needed, 
// but typically we can use the table name in references or define it here if shared.
import OrderDayBill from '../OrderDayBill.js';
import Order from '../Order.js';

// Category Hierarchy
CategoryV2.hasMany(CategoryV2, { foreignKey: 'parent_id', as: 'subcategories' });
CategoryV2.belongsTo(CategoryV2, { foreignKey: 'parent_id', as: 'parent' });

// Product -> Category
CategoryV2.hasMany(ProductV2, { foreignKey: 'category_id', as: 'products' });
ProductV2.belongsTo(CategoryV2, { foreignKey: 'category_id', as: 'category' });

// Product -> Images
ProductV2.hasMany(ProductImageV2, { foreignKey: 'product_id', as: 'images' });
ProductImageV2.belongsTo(ProductV2, { foreignKey: 'product_id', as: 'product' });

// Product -> Inventory (Variants)
ProductV2.hasMany(InventoryV2, { foreignKey: 'product_id', as: 'variants' });
InventoryV2.belongsTo(ProductV2, { foreignKey: 'product_id', as: 'product' });

// Inventory -> OrderItems
InventoryV2.hasMany(OrderItemV2, { foreignKey: 'inventory_id', as: 'order_items' });
OrderItemV2.belongsTo(InventoryV2, { foreignKey: 'inventory_id', as: 'variant' });

// OrderDayBill -> OrderItemsV2
OrderDayBill.hasMany(OrderItemV2, { foreignKey: 'order_day_bill_id', as: 'v2Items' });
OrderItemV2.belongsTo(OrderDayBill, { foreignKey: 'order_day_bill_id', as: 'dayBill' });

// Inventory relationships
SizeV2.hasMany(InventoryV2, { foreignKey: 'size_id', as: 'inventory_items' });
InventoryV2.belongsTo(SizeV2, { foreignKey: 'size_id', as: 'size' });

ColorV2.hasMany(InventoryV2, { foreignKey: 'color_id', as: 'inventory_items' });
InventoryV2.belongsTo(ColorV2, { foreignKey: 'color_id', as: 'color' });

// SizeChart -> Category
CategoryV2.hasOne(SizeChartV2, { foreignKey: 'category_id', as: 'size_chart' });
SizeChartV2.belongsTo(CategoryV2, { foreignKey: 'category_id', as: 'category' });

export {
    CategoryV2,
    ProductV2,
    SizeV2,
    ColorV2,
    InventoryV2,
    ProductImageV2,
    SizeChartV2,
    OrderItemV2,
    EmployeeV2
};
