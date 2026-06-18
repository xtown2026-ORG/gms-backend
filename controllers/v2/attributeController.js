import { ColorV2, SizeV2, CategoryV2 } from '../../models/v2/index.js';
import { Op } from 'sequelize';

// Helper for soft delete logic
const softDelete = async (Model, id, res, next, name) => {
    try {
        const item = await Model.findByPk(id);
        if (!item) return res.status(404).json({ success: false, message: `${name} not found` });

        await item.update({ is_active: false });
        res.json({ success: true, message: `${name} soft deleted` });
    } catch (error) {
        next(error);
    }
};

// Helper for restore logic
const restore = async (Model, id, res, next, name) => {
    try {
        const item = await Model.findByPk(id);
        if (!item) return res.status(404).json({ success: false, message: `${name} not found` });

        await item.update({ is_active: true });
        res.json({ success: true, message: `${name} restored`, item });
    } catch (error) {
        next(error);
    }
};

// --- COLORS ---

export const getColors = async (req, res, next) => {
    try {
        // By default, showing all or active? 
        // Typically 'get all' lists everything unless filtered. 
        // User asked for "Get All". We'll include is_active state.
        const { search } = req.query;
        const whereClause = {};
        if (search) {
            whereClause.name = { [Op.like]: `%${search}%` };
        }
        const colors = await ColorV2.findAll({ where: whereClause, order: [['name', 'ASC']] });
        res.json({ success: true, colors });
    } catch (error) {
        next(error);
    }
};

export const getColorById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const color = await ColorV2.findByPk(id);
        if (!color) return res.status(404).json({ success: false, message: 'Color not found' });
        res.json({ success: true, color });
    } catch (error) {
        next(error);
    }
};

export const createColor = async (req, res, next) => {
    try {
        const { name, hex_code } = req.body;
        const color = await ColorV2.create({ name, hex_code, is_active: true });
        res.status(201).json({ success: true, color });
    } catch (error) {
        next(error);
    }
};

export const updateColor = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { name, hex_code, is_active } = req.body; // Allow updating is_active directly too
        const color = await ColorV2.findByPk(id);
        if (!color) return res.status(404).json({ success: false, message: 'Color not found' });

        await color.update({
            name: name || color.name,
            hex_code: hex_code || color.hex_code,
            is_active: is_active !== undefined ? is_active : color.is_active
        });
        res.json({ success: true, color });
    } catch (error) {
        next(error);
    }
};

export const deleteColor = async (req, res, next) => { // Hard Delete
    try {
        const { id } = req.params;
        await ColorV2.destroy({ where: { id } });
        res.json({ success: true, message: 'Color permanently deleted' });
    } catch (error) {
        next(error);
    }
};

export const softDeleteColor = (req, res, next) => softDelete(ColorV2, req.params.id, res, next, 'Color');
export const restoreColor = (req, res, next) => restore(ColorV2, req.params.id, res, next, 'Color');


// --- SIZES ---

export const getSizes = async (req, res, next) => {
    try {
        const { search } = req.query;
        const whereClause = {};
        if (search) {
            whereClause.name = { [Op.like]: `%${search}%` };
        }
        const sizes = await SizeV2.findAll({ where: whereClause, order: [['order', 'ASC'], ['id', 'ASC']] });
        res.json({ success: true, sizes });
    } catch (error) {
        next(error);
    }
};

export const getSizeById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const size = await SizeV2.findByPk(id);
        if (!size) return res.status(404).json({ success: false, message: 'Size not found' });
        res.json({ success: true, size });
    } catch (error) {
        next(error);
    }
};

export const createSize = async (req, res, next) => {
    try {
        const { name, order, type } = req.body;
        const size = await SizeV2.create({
            name,
            order: order || 0,
            is_active: true,
            type: type || 'Alpha'
        });
        res.status(201).json({ success: true, size });
    } catch (error) {
        next(error);
    }
};

export const updateSize = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { name, order, is_active, type } = req.body;
        const size = await SizeV2.findByPk(id);
        if (!size) return res.status(404).json({ success: false, message: 'Size not found' });

        await size.update({
            name: name || size.name,
            order: order || size.order,
            is_active: is_active !== undefined ? is_active : size.is_active,
            type: type || size.type
        });
        res.json({ success: true, size });
    } catch (error) {
        next(error);
    }
};

export const deleteSize = async (req, res, next) => { // Hard Delete
    try {
        const { id } = req.params;
        await SizeV2.destroy({ where: { id } });
        res.json({ success: true, message: 'Size permanently deleted' });
    } catch (error) {
        next(error);
    }
};

export const softDeleteSize = (req, res, next) => softDelete(SizeV2, req.params.id, res, next, 'Size');
export const restoreSize = (req, res, next) => restore(SizeV2, req.params.id, res, next, 'Size');


// --- CATEGORIES ---

export const getCategories = async (req, res, next) => { // Get All (Filtered by is_active=true currently? User wanted ALL)
    try {
        // If query param ?all=true is present, show all, otherwise default to active for frontend compatibility?
        // Or just show all and let backend filter? 
        // Existing code: where: { parent_id: null, is_active: true }
        // We should PROBABLY respect the filtered view for the main "getCategories" used by UI navigation
        // and create a 'getAllCategories' or modify this to support admin view.
        // Assuming current usage is for Menu. Let's add support for 'include_inactive' query.

        const whereClause = { parent_id: null };
        if (req.query.include_inactive !== 'true') {
            whereClause.is_active = true;
        }

        if (req.query.search) {
            whereClause.name = { [Op.like]: `%${req.query.search}%` };
        }

        const categories = await CategoryV2.findAll({
            include: [{
                model: CategoryV2,
                as: 'subcategories',
                // required: false // implies Left Outer Join
                // If we want to see inactive subcategories too when inactive parent is requested?
                // Let's keep it simple: if include_inactive=true, show everything.
                where: req.query.include_inactive === 'true' ? {} : { is_active: true },
                required: false
            }],
            where: whereClause,
            order: [['name', 'ASC']]
        });
        res.json({ success: true, categories });
    } catch (error) {
        next(error);
    }
};

export const getCategoryById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const category = await CategoryV2.findByPk(id, {
            include: [{
                model: CategoryV2,
                as: 'subcategories',
                required: false
            }]
        });
        if (!category) return res.status(404).json({ success: false, message: 'Category not found' });
        res.json({ success: true, category });
    } catch (error) {
        next(error);
    }
};

export const createCategory = async (req, res, next) => {
    try {
        const { name, slug, description, parent_id, gender } = req.body;

        if (!name) {
            return res.status(400).json({ success: false, message: 'Category name is required' });
        }

        const generatedSlug = slug || name.toLowerCase().replace(/ /g, '-').replace(/[^\w-]+/g, '');

        // Check for existing slug to avoid unique constraint error
        const existingCategory = await CategoryV2.findOne({ where: { slug: generatedSlug } });
        if (existingCategory) {
            return res.status(400).json({ success: false, message: `Category with slug '${generatedSlug}' already exists` });
        }

        const category = await CategoryV2.create({
            name,
            slug: generatedSlug,
            description,
            parent_id,
            gender: gender || 'Women',
            is_active: true
        });
        res.status(201).json({ success: true, category });
    } catch (error) {
        next(error);
    }
};

export const updateCategory = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { name, slug, description, parent_id, gender, is_active } = req.body;

        const category = await CategoryV2.findByPk(id);
        if (!category) return res.status(404).json({ success: false, message: 'Category not found' });

        const updatedSlug = slug || (name ? name.toLowerCase().replace(/ /g, '-').replace(/[^\w-]+/g, '') : category.slug);

        if (updatedSlug !== category.slug) {
            const existingCategory = await CategoryV2.findOne({ where: { slug: updatedSlug } });
            if (existingCategory) {
                return res.status(400).json({ success: false, message: `Category with slug '${updatedSlug}' already exists` });
            }
        }

        await category.update({
            name: name || category.name,
            slug: updatedSlug,
            description: description !== undefined ? description : category.description,
            parent_id: parent_id !== undefined ? parent_id : category.parent_id,
            gender: gender || category.gender,
            is_active: is_active !== undefined ? is_active : category.is_active
        });

        res.json({ success: true, category });
    } catch (error) {
        next(error);
    }
};

export const deleteCategory = async (req, res, next) => { // Hard Delete
    try {
        const { id } = req.params;
        const category = await CategoryV2.findByPk(id, {
            include: [{ model: CategoryV2, as: 'subcategories' }]
        });

        if (!category) return res.status(404).json({ success: false, message: 'Category not found' });

        if (category.subcategories && category.subcategories.length > 0) {
            // Check if subcategories are active? Or just exist?
            // Hard delete usually implies rigorous check.
            // If subcategories exist (even inactive), we probably shouldn't orphan them in a relational DB without cascading.
            // But Sequelize might handle cascade if configured (it is not explicitly configured to CASCADE delete in associations).
            // Let's block if ANY subcategories exist.
            return res.status(400).json({ success: false, message: 'Cannot delete category with subcategories. Delete them first.' });
        }

        await category.destroy();
        res.json({ success: true, message: 'Category permanently deleted' });
    } catch (error) {
        next(error);
    }
};

export const softDeleteCategory = (req, res, next) => softDelete(CategoryV2, req.params.id, res, next, 'Category');
export const restoreCategory = (req, res, next) => restore(CategoryV2, req.params.id, res, next, 'Category');
