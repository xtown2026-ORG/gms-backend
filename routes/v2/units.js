import express from 'express';
import { Unit } from '../../models/index.js'; // Using V1 Unit model as it's shared
import { Op } from 'sequelize';
import { requireAuth, requireAdmin } from '../../middleware/auth.js';
import { printBill } from '../../services/printer.js';
import { Order } from '../../models/index.js';

const router = express.Router();

// GET /api/v2/units
router.get('/', requireAuth, async (req, res, next) => {
    try {
        const { search, is_active, page = 1, limit = 10, start_date, end_date, export_pdf } = req.query;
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
            where[Op.or] = [
                { name: { [Op.like]: `%${search}%` } },
                { code: { [Op.like]: `%${search}%` } }
            ];
        }

        // Active filter
        if (req.userRole !== 'admin' && req.userRole !== 'user') {
            where.is_active = true;
        } else if (is_active !== undefined) {
            // Admin & User can see inactive if specifically requested
            where.is_active = is_active === 'true' || is_active === true;
        }

        const { count, rows } = await Unit.findAndCountAll({
            where,
            order: [['name', 'ASC']],
            limit: limitNum,
            offset: offset
        });

        // PDF Export
        if (export_pdf === 'true') {
            if (req.userRole !== 'admin') {
                return res.status(403).json({ success: false, message: 'Access denied: Admin only' });
            }
            const { buildPdfStream, generateUnitsPDF } = await import('../../services/pdf.js');
            return buildPdfStream((doc) => generateUnitsPDF(doc, rows), res);
        }

        res.json({
            success: true,
            total: count,
            page: pageNum,
            limit: limitNum,
            units: rows
        });

    } catch (error) {
        next(error);
    }
});

// GET /api/v2/units/:id
router.get('/:id', requireAuth, async (req, res, next) => {
    try {
        const unit = await Unit.findByPk(req.params.id);

        if (!unit) {
            return res.status(404).json({ success: false, message: 'Unit not found' });
        }

        if (req.userRole !== 'admin' && !unit.is_active) {
            return res.status(403).json({ success: false, message: 'Access denied' });
        }

        res.json({
            success: true,
            unit
        });
    } catch (error) {
        next(error);
    }
});

// POST /api/v2/units
router.post('/', requireAdmin, async (req, res, next) => {
    try {
        const { name, code, printer_ip, printer_port, is_active } = req.body;

        if (!name || !code || !printer_ip) {
            return res.status(400).json({ success: false, message: 'Missing required fields' });
        }

        const unit = await Unit.create({
            name,
            code,
            printer_ip,
            printer_port: printer_port || 9100,
            is_active: is_active !== undefined ? is_active : true
        });

        res.status(201).json({
            success: true,
            message: 'Unit created successfully',
            unit
        });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(400).json({ success: false, message: 'Unit code already exists' });
        }
        next(error);
    }
});

// PUT /api/v2/units/:id
router.put('/:id', requireAdmin, async (req, res, next) => {
    try {
        const unit = await Unit.findByPk(req.params.id);

        if (!unit) {
            return res.status(404).json({ success: false, message: 'Unit not found' });
        }

        const { name, code, printer_ip, printer_port, is_active } = req.body;

        await unit.update({
            name: name || unit.name,
            code: code || unit.code,
            printer_ip: printer_ip || unit.printer_ip,
            printer_port: printer_port !== undefined ? printer_port : unit.printer_port,
            is_active: is_active !== undefined ? is_active : unit.is_active
        });

        res.json({
            success: true,
            message: 'Unit updated successfully',
            unit
        });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(400).json({ success: false, message: 'Unit code already exists' });
        }
        next(error);
    }
});

// DELETE /api/v2/units/:id
router.delete('/:id', requireAdmin, async (req, res, next) => {
    try {
        const unit = await Unit.findByPk(req.params.id);

        if (!unit) {
            return res.status(404).json({ success: false, message: 'Unit not found' });
        }

        // Check for orders
        const orderCount = await Order.count({ where: { unit_id: unit.id } });
        if (orderCount > 0) {
            return res.status(400).json({ success: false, message: 'Cannot delete unit with existing orders' });
        }

        await unit.destroy();

        res.json({ success: true, message: 'Unit deleted successfully' });
    } catch (error) {
        next(error);
    }
});

// POST /api/v2/units/:id/test-print
router.post('/:id/test-print', requireAdmin, async (req, res, next) => {
    try {
        const unit = await Unit.findByPk(req.params.id);

        if (!unit) {
            return res.status(404).json({ success: false, message: 'Unit not found' });
        }

        // Dummy Test Data
        const testOrder = { id: 'TEST', payment_mode: 'CASH' };
        const testBill = { id: 'TEST', bill_date: new Date().toISOString().split('T')[0], amount: 0 };
        const testProducts = [{
            product: { name_en: 'Test Item', name_ta: 'சோதனை பொருள்' },
            unit_price: 0, quantity: 1, total_price: 0
        }];

        try {
            await printBill(testBill, unit, testOrder, testProducts);
            res.json({ success: true, message: 'Test print successful' });
        } catch (printError) {
            console.error('Test print error:', printError);
            res.status(500).json({ success: false, message: 'Print failed: ' + printError.message });
        }
    } catch (error) {
        next(error);
    }
});

export default router;
