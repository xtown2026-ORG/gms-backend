import { Op } from 'sequelize';
import { OrderItemV2, InventoryV2, ProductV2, SizeV2 } from '../models/v2/index.js';
import { Order, OrderDayBill, sequelize } from '../models/index.js';

/**
 * Fetches and aggregates manufacturing requirements for pending orders.
 * Groups by Product Name and Size, summing the quantity.
 * Supports filtering by Search (Product Name), Date Range, and Unit ID.
 */
export const getPendingManufacturingRequirements = async (filters = {}) => {
    try {
        const { search, start_date, end_date, unit_id } = filters;

        // Order Level Filters
        const orderWhere = {
            order_status: 'PENDING'
        };

        if (unit_id) {
            orderWhere.unit_id = unit_id;
        }

        if (start_date && end_date) {
            orderWhere.createdAt = { [Op.between]: [`${start_date} 00:00:00`, `${end_date} 23:59:59`] };
        } else if (start_date) {
            orderWhere.createdAt = { [Op.gte]: `${start_date} 00:00:00` };
        } else if (end_date) {
            orderWhere.createdAt = { [Op.lte]: `${end_date} 23:59:59` };
        }

        // Product Level Filters
        const productWhere = {};
        if (search) {
            productWhere.name = { [Op.like]: `%${search}%` };
        }

        const requirements = await OrderItemV2.findAll({
            attributes: [
                [sequelize.col('variant.product.name'), 'product_name'],
                [sequelize.col('variant.size.name'), 'size_name'],
                [sequelize.fn('SUM', sequelize.col('OrderItemV2.quantity')), 'total_quantity_required']
            ],
            include: [
                {
                    model: OrderDayBill,
                    as: 'dayBill',
                    attributes: [],
                    required: true,
                    include: [{
                        model: Order,
                        as: 'order',
                        attributes: [],
                        where: orderWhere,
                        required: true
                    }]
                },
                {
                    model: InventoryV2,
                    as: 'variant',
                    attributes: [],
                    required: true,
                    include: [
                        {
                            model: ProductV2,
                            as: 'product',
                            attributes: [],
                            where: productWhere,
                            required: true
                        },
                        {
                            model: SizeV2,
                            as: 'size',
                            attributes: []
                        }
                    ]
                }
            ],
            group: [sequelize.col('variant.product.name'), sequelize.col('variant.size.name')],
            raw: true,
            order: [
                [sequelize.col('variant.product.name'), 'ASC'],
                [sequelize.col('variant.size.name'), 'ASC']
            ]
        });

        // Map to ensure numbers are numbers (SUM returns string often)
        return requirements.map(req => ({
            product_name: req.product_name,
            size: req.size_name,
            total_quantity_required: parseInt(req.total_quantity_required, 10) || 0
        }));

    } catch (error) {
        console.error('Error fetching manufacturing requirements:', error);
        throw error;
    }
};
