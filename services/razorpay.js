import Razorpay from 'razorpay';
import crypto from 'crypto';

// Initialize Razorpay lazily to ensure env vars are loaded
let razorpayInstance = null;

export const getRazorpay = () => {
  if (!razorpayInstance) {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      throw new Error('Razorpay credentials not configured. Please set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env file');
    }

    razorpayInstance = new Razorpay({
      key_id: keyId,
      key_secret: keySecret
    });
  }
  return razorpayInstance;
};

export const createOrder = async (amount, currency = 'INR', receipt = null) => {
  try {
    const razorpay = getRazorpay();
    const sanitizedReceipt = receipt ? String(receipt).slice(0, 40) : `receipt_${Date.now()}`;

    const options = {
      amount: Math.round(amount * 100), // Convert to paise
      currency: currency,
      receipt: sanitizedReceipt
    };

    console.log(`[Razorpay] Creating Order with amount: ${options.amount}, receipt: ${options.receipt}`);

    const order = await razorpay.orders.create(options);
    return order;
  } catch (error) {
    console.error('Razorpay order creation error details:', {
      message: error.message,
      code: error.code,
      statusCode: error.statusCode,
      field: error.field,
      description: error.description,
      options: { amount, currency } // Log safe options
    });
    throw error;
  }
};

export const verifyPayment = (razorpay_order_id, razorpay_payment_id, razorpay_signature) => {
  try {
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keySecret) {
      console.error('[Razorpay] CRITICAL: RAZORPAY_KEY_SECRET is not defined in environment!');
      return false;
    }

    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(body.toString())
      .digest('hex');

    const isAuthentic = expectedSignature === razorpay_signature;

    if (!isAuthentic) {
      console.error('[Razorpay] Verification Failed:');
      console.error(' - Expected Signature:', expectedSignature);
      console.error(' - Received Signature:', razorpay_signature);
      console.error(' - Payload Hashed:', body);
    }

    return isAuthentic;
  } catch (error) {
    console.error('Payment verification error:', error);
    return false;
  }
};

export default getRazorpay;

