import express from 'express';
import { Product, Unit } from '../models/index.js';
import { Op } from 'sequelize';
import { requireAdmin } from '../middleware/auth.js';
import { upload, deleteImage } from '../middleware/upload.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Get all products (filtered by unit_id if provided)
router.get('/', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      unit_id,
      gender,
      category,
      size,
      is_active,
      search,
      created_start,
      created_end
    } = req.query;

    const offset = (page - 1) * limit;
    const where = {};

    // Search
    if (search) {
      where[Op.or] = [
        { name_en: { [Op.like]: `%${search}%` } },
        { name_ta: { [Op.like]: `%${search}%` } },
        { description_en: { [Op.like]: `%${search}%` } },
        { description_ta: { [Op.like]: `%${search}%` } }
      ];
    }

    // Filters
    if (unit_id) where.unit_id = parseInt(unit_id);
    if (gender) where.gender = gender;
    if (category) where.category = category;
    if (size) where.size = size;

    // Default to active only unless specified
    if (is_active !== undefined) {
      where.is_active = is_active === 'true' || is_active === true;
    } else {
      where.is_active = true;
    }

    // Date Range (Creation Date)
    if (created_start && created_end) {
      where.createdAt = { [Op.between]: [new Date(created_start), new Date(created_end)] };
    } else if (created_start) {
      where.createdAt = { [Op.gte]: new Date(created_start) };
    } else if (created_end) {
      where.createdAt = { [Op.lte]: new Date(created_end) };
    }

    const { count, rows } = await Product.findAndCountAll({
      where,
      include: [{
        model: Unit,
        as: 'unit',
        attributes: ['id', 'name', 'code']
      }],
      order: [['name_en', 'ASC']],
      limit: parseInt(limit),
      offset: parseInt(offset),
      distinct: true
    });

    res.json({
      products: rows,
      totalPages: Math.ceil(count / limit),
      currentPage: parseInt(page),
      totalProducts: count
    });
  } catch (error) {
    console.error('Get products error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get single product
router.get('/:id', async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id, {
      include: [{
        model: Unit,
        as: 'unit',
        attributes: ['id', 'name', 'code']
      }]
    });

    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    res.json(product);
  } catch (error) {
    console.error('Get product error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create product (admin only)
router.post('/', requireAdmin, upload.single('image'), async (req, res) => {
  try {
    const { name_en, name_ta, price, unit_id, is_active, description_en, description_ta, gender, category, size } = req.body;

    if (!name_en || !name_ta || !price || !unit_id) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const imagePath = req.file ? `/uploads/products/${req.file.filename}` : null;

    // Normalize gender input
    let normalizedGender = gender;
    if (gender === 'male') normalizedGender = 'men';
    if (gender === 'female') normalizedGender = 'women';

    const product = await Product.create({
      name_en,
      name_ta,
      description_en,
      description_ta,
      gender: normalizedGender,
      category: category || 'General',
      size,
      price: parseFloat(price),
      unit_id: parseInt(unit_id),
      is_active: is_active === 'true' || is_active === true,
      image_path: imagePath
    });

    const productWithUnit = await Product.findByPk(product.id, {
      include: [{
        model: Unit,
        as: 'unit',
        attributes: ['id', 'name', 'code']
      }]
    });

    res.status(201).json(productWithUnit);
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update product (admin only)
router.put('/:id', requireAdmin, upload.single('image'), async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id);

    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const { name_en, name_ta, price, unit_id, is_active, description_en, description_ta, gender, category, size } = req.body;

    // Delete old image if new one is uploaded
    if (req.file && product.image_path) {
      deleteImage(product.image_path);
    }

    const imagePath = req.file ? `/uploads/products/${req.file.filename}` : product.image_path;

    // Normalize gender input if provided
    let normalizedGender = gender;
    if (gender === 'male') normalizedGender = 'men';
    if (gender === 'female') normalizedGender = 'women';

    await product.update({
      name_en: name_en || product.name_en,
      name_ta: name_ta || product.name_ta,
      description_en: description_en !== undefined ? description_en : product.description_en,
      description_ta: description_ta !== undefined ? description_ta : product.description_ta,
      gender: normalizedGender || product.gender,
      category: category || product.category,
      size: size || product.size,
      price: price ? parseFloat(price) : product.price,
      unit_id: unit_id ? parseInt(unit_id) : product.unit_id,
      is_active: is_active !== undefined ? (is_active === 'true' || is_active === true) : product.is_active,
      image_path: imagePath
    });

    const updatedProduct = await Product.findByPk(product.id, {
      include: [{
        model: Unit,
        as: 'unit',
        attributes: ['id', 'name', 'code']
      }]
    });

    res.json(updatedProduct);
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete product (admin only)
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id);

    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    // Instead of hard deleting, we "Soft Delete" by marking as inactive
    // This avoids Foreign Key errors with old orders
    await product.update({ is_active: false });

    // Optionally keep the image for historical order records, 
    // or comment out deleteImage if you want to keep it.
    // if (product.image_path) {
    //   deleteImage(product.image_path);
    // }

    res.json({ success: true, message: 'Product marked as inactive' });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get unique categories and genders for filters
router.get('/meta/filters', async (req, res) => {
  try {
    const categories = await Product.findAll({
      attributes: [[sequelize.fn('DISTINCT', sequelize.col('category')), 'category']],
      where: { is_active: true }
    });

    const genders = ['men', 'women', 'kids', 'unisex'];

    res.json({
      categories: categories.map(c => c.category).filter(Boolean),
      genders
    });
  } catch (error) {
    console.error('Get filters error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

