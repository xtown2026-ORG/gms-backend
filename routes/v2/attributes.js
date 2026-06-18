import express from 'express';
import {
    getColors, getColorById, createColor, updateColor, deleteColor, softDeleteColor, restoreColor,
    getSizes, getSizeById, createSize, updateSize, deleteSize, softDeleteSize, restoreSize,
    getCategories, getCategoryById, createCategory, updateCategory, deleteCategory, softDeleteCategory, restoreCategory
} from '../../controllers/v2/attributeController.js';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { upload } from '../../middleware/upload.js';

const router = express.Router();

// --- COLORS ---
router.get('/colors', requireAuth, getColors);
router.get('/colors/:id', requireAuth, getColorById);
router.post('/colors', requireAdmin, createColor);
router.put('/colors/:id', requireAdmin, updateColor);
router.delete('/colors/:id', requireAdmin, deleteColor);
router.delete('/colors/:id/soft', requireAdmin, softDeleteColor);
router.put('/colors/:id/restore', requireAdmin, restoreColor);

// --- SIZES ---
router.get('/sizes', requireAuth, getSizes);
router.get('/sizes/:id', requireAuth, getSizeById);
router.post('/sizes', requireAdmin, createSize);
router.put('/sizes/:id', requireAdmin, updateSize);
router.delete('/sizes/:id', requireAdmin, deleteSize);
router.delete('/sizes/:id/soft', requireAdmin, softDeleteSize);
router.put('/sizes/:id/restore', requireAdmin, restoreSize);

// --- CATEGORIES ---
router.get('/categories', getCategories);
router.get('/categories/:id', getCategoryById);
router.post('/categories', requireAdmin, createCategory);
router.put('/categories/:id', requireAdmin, updateCategory);
router.delete('/categories/:id', requireAdmin, deleteCategory);
router.delete('/categories/:id/soft', requireAdmin, softDeleteCategory);
router.put('/categories/:id/restore', requireAdmin, restoreCategory);

export default router;
