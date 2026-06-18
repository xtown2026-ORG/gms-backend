import express from 'express';
import {
    createOrderV2,
    getAllOrdersV2,
    getOrderQRCodeV2,
    payCashV2,
    createRazorpayOrderV2,
    verifyRazorpayPaymentV2,
    trackOrderByCode,
    reprintOrderV2,
    updateOrderStatusV2,
    handleRazorpayWebhook,
    scanOrderQR,
    getPublicQRData,
    getOrderById,
    getManufacturingRequirements
} from '../../controllers/v2/orderController.js';
import { requireAuth } from '../../middleware/auth.js';

const router = express.Router();

// Public Routes
router.get('/track/:code', trackOrderByCode);
router.post('/webhook/razorpay', handleRazorpayWebhook);
router.get('/qr-public/:token', getPublicQRData);

router.use(requireAuth);

router.get('/order', getAllOrdersV2);
router.get('/manufacturing-requirements', getManufacturingRequirements);
router.get('/details/:id', getOrderById);
router.get('/:id/qr', getOrderQRCodeV2);
router.post('/order', createOrderV2);
router.post('/:id/pay-cash', payCashV2);
router.post('/:id/create-razorpay-order', createRazorpayOrderV2);
router.post('/:id/verify-razorpay', verifyRazorpayPaymentV2);
router.post('/:id/verify-payment', verifyRazorpayPaymentV2);

// New Reprint Route
router.post('/:id/print', reprintOrderV2);

// UPDATE STATUS ROUTE
router.put('/:id/status', updateOrderStatusV2);

// SCAN QR ROUTE
router.post('/scan-qr', scanOrderQR);

export default router;
