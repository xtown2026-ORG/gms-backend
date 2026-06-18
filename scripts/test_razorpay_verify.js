
import { verifyPayment } from '../services/razorpay.js';

// Dummy implementation if we run this standalone (without context of existing Razorpay service code which might rely on loaded env)
// But our razorpay.js exports verifyPayment directly.

// We need to polyfill process.env for the test if it's not loaded
import dotenv from 'dotenv';
dotenv.config();

console.log('Testing Razorpay Verification Logic...');
console.log('Secret loaded:', process.env.RAZORPAY_KEY_SECRET ? 'YES' : 'NO');

// 1. Generate a valid signature manually
import crypto from 'crypto';

const rzp_order_id = 'order_test_123';
const rzp_payment_id = 'pay_test_456';
const keySecret = process.env.RAZORPAY_KEY_SECRET || 'test_secret';

const body = rzp_order_id + '|' + rzp_payment_id;
const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(body.toString())
    .digest('hex');

console.log('Generated Self-Signature:', expectedSignature);

// 2. Test verifyPayment function
const isValid = verifyPayment(rzp_order_id, rzp_payment_id, expectedSignature);
console.log('Verification Result (Should be TRUE):', isValid);

const isInvalid = verifyPayment(rzp_order_id, rzp_payment_id, 'invalid_signature_string');
console.log('Verification Result (Should be FALSE):', isInvalid);
