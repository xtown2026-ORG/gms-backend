import express from 'express';
import {
    getProducts,
    getProductById,
    createProduct,
    updateProduct,
    softDeleteProduct,
    hardDeleteProduct,
    restoreProduct,
    bulkUploadProducts,
    getProductTemplate
} from '../../controllers/v2/productController.js';

import { upload } from '../../middleware/upload.js';
import { uploadExcel } from '../../middleware/uploadExcel.js';
import { requireAuth, requireAdmin } from '../../middleware/auth.js';
const router = express.Router();

// Base path: /api/v2/products

router.get('/', requireAuth, getProducts);

router.get('/bulk-upload/template', requireAdmin, getProductTemplate);

router.post('/bulk-upload', requireAdmin, uploadExcel.single('file'), bulkUploadProducts);

router.get('/:id', requireAuth, getProductById);

router.post('/', requireAdmin, upload.fields([{ name: 'image', maxCount: 10 }, { name: 'images', maxCount: 10 }, { name: 'images[]', maxCount: 10 }]), createProduct);

router.put('/:id', requireAdmin, upload.fields([{ name: 'image', maxCount: 10 }, { name: 'images', maxCount: 10 }, { name: 'images[]', maxCount: 10 }]), updateProduct);

router.delete('/:id', requireAdmin, softDeleteProduct);

router.delete('/:id/hard', requireAdmin, hardDeleteProduct);

router.post('/:id/restore', requireAdmin, restoreProduct);

export default router;
