import express from 'express';
import { User, Unit } from '../../models/index.js';
import { Op } from 'sequelize';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';

const router = express.Router();


// GET /api/v2/users
router.get('/', requireAuth, async (req, res, next) => {
    try {
        const { search, role, unit_id, is_active, start_date, end_date, page = 1, limit = 10, export_pdf } = req.query;
        let pageNum = parseInt(page) || 1;
        let limitNum = parseInt(limit) || 10;
        let offset = (pageNum - 1) * limitNum;

        if (export_pdf === 'true') {
            limitNum = 2000;
            offset = 0;
        }

        const where = {};

        // Search
        if (search) {
            where.username = { [Op.like]: `%${search}%` };
        }

        // Filters
        if (role) where.role = role;
        if (unit_id) where.unit_id = unit_id;
        if (is_active !== undefined) {
            where.is_active = is_active === 'true' || is_active === true;
        }

        // Date Range
        if (start_date && end_date) {
            where.createdAt = { [Op.between]: [new Date(start_date), new Date(end_date)] };
        }

        const { count, rows } = await User.findAndCountAll({
            where,
            attributes: ['id', 'username', 'role', 'unit_id', 'is_active', 'createdAt'],
            include: [{
                model: Unit,
                as: 'unit',
                attributes: ['id', 'name', 'code'],
                required: false
            }],
            order: [['createdAt', 'DESC']],
            limit: limitNum,
            offset: offset
        });

        // PDF Export
        if (export_pdf === 'true') {
            const { buildPdfStream, generateUsersPDF } = await import('../../services/pdf.js');
            return buildPdfStream((doc) => generateUsersPDF(doc, rows), res);
        }

        res.json({
            success: true,
            total: count,
            page: pageNum,
            limit: limitNum,
            totalPages: Math.ceil(count / limitNum),
            users: rows
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/v2/users/:id
router.get('/:id', requireAuth, async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id, {
            attributes: ['id', 'username', 'role', 'unit_id', 'is_active', 'createdAt'],
            include: [{
                model: Unit,
                as: 'unit',
                attributes: ['id', 'name', 'code'],
                required: false
            }]
        });

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        res.json({
            success: true,
            user
        });
    } catch (error) {
        next(error);
    }
});

// POST /api/v2/users
router.post('/', requireAdmin, async (req, res, next) => {
    try {
        const { username, password, role, unit_id, is_active } = req.body;

        if (!username || !password) {
            return res.status(400).json({ success: false, message: 'Username and password are required' });
        }

        if (role && !['admin', 'user'].includes(role)) {
            return res.status(400).json({ success: false, message: 'Invalid role. Must be admin or user' });
        }

        const finalRole = role || 'user';

        // Validation: user role must have unit_id
        if (finalRole === 'user' && !unit_id) {
            return res.status(400).json({ success: false, message: 'Unit assignment is required for user role' });
        }

        // Verify unit exists if provided
        if (unit_id) {
            const unit = await Unit.findByPk(unit_id);
            if (!unit) {
                return res.status(400).json({ success: false, message: 'Invalid unit selected' });
            }
        }

        const user = await User.create({
            username,
            password_hash: password, // Will be hashed by hook
            role: finalRole,
            unit_id: finalRole === 'admin' ? null : unit_id,
            is_active: is_active !== undefined ? is_active : true
        });

        const userWithUnit = await User.findByPk(user.id, {
            include: [{
                model: Unit,
                as: 'unit',
                attributes: ['id', 'name', 'code']
            }]
        });

        res.status(201).json({
            success: true,
            message: 'User created successfully',
            user: {
                id: userWithUnit.id,
                username: userWithUnit.username,
                role: userWithUnit.role,
                unit_id: userWithUnit.unit_id,
                is_active: userWithUnit.is_active,
                unit: userWithUnit.unit,
                createdAt: userWithUnit.createdAt
            }
        });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(400).json({ success: false, message: 'Username already exists' });
        }
        next(error);
    }
});

// PUT /api/v2/users/:id
router.put('/:id', requireAdmin, async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id);

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const { username, password, role, unit_id, is_active } = req.body;

        const updateData = {};
        if (username) updateData.username = username;
        if (password) updateData.password_hash = password; // Will be hashed by hook
        if (is_active !== undefined) updateData.is_active = is_active;

        if (role && ['admin', 'user'].includes(role)) {
            updateData.role = role;
            // If changing to user role, require unit_id
            if (role === 'user' && !unit_id && !user.unit_id) {
                return res.status(400).json({ success: false, message: 'Unit assignment is required for user role' });
            }
            // If changing to admin, remove unit_id
            if (role === 'admin') {
                updateData.unit_id = null;
            }
        }

        // Handle unit_id update
        if (unit_id !== undefined) {
            if (user.role === 'user' && !unit_id) {
                return res.status(400).json({ success: false, message: 'Unit assignment is required for user role' });
            }
            if (unit_id) {
                const unit = await Unit.findByPk(unit_id);
                if (!unit) {
                    return res.status(400).json({ success: false, message: 'Invalid unit selected' });
                }
                updateData.unit_id = unit_id;
            } else if (user.role === 'admin') {
                updateData.unit_id = null;
            }
        }

        await user.update(updateData);

        const updatedUser = await User.findByPk(user.id, {
            include: [{
                model: Unit,
                as: 'unit',
                attributes: ['id', 'name', 'code']
            }]
        });

        res.json({
            success: true,
            message: 'User updated successfully',
            user: {
                id: updatedUser.id,
                username: updatedUser.username,
                role: updatedUser.role,
                unit_id: updatedUser.unit_id,
                is_active: updatedUser.is_active,
                unit: updatedUser.unit,
                createdAt: updatedUser.createdAt
            }
        });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(400).json({ success: false, message: 'Username already exists' });
        }
        next(error);
    }
});

// DELETE /api/v2/users/:id
router.delete('/:id', requireAdmin, async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id);

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        // Prevent deleting yourself
        if (user.id === req.userId) {
            return res.status(400).json({ success: false, message: 'Cannot delete your own account' });
        }

        await user.destroy();

        res.json({ success: true, message: 'User deleted successfully' });
    } catch (error) {
        next(error);
    }
});

export default router;
