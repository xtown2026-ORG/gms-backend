import crypto from 'crypto';
import QRCode from 'qrcode';
import { QRToken } from '../models/index.js';

export async function generateOrderQR(orderId) {
    let qrToken = await QRToken.findOne({ where: { order_id: orderId } });

    if (!qrToken) {
        const rawToken = crypto.randomBytes(32).toString('hex');
        qrToken = await QRToken.create({
            order_id: orderId,
            token: rawToken
        });
    }

    const rawToken = qrToken.token;

    // Use a URL instead of JSON so QR scanners can open it directly
    // URL points to Frontend Verification Page
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const qrPayload = `${frontendUrl}/qr-verify/${rawToken}`;

    const qrImage = await QRCode.toDataURL(qrPayload);
    const qrBuffer = await QRCode.toBuffer(qrPayload);

    return {
        token: rawToken,
        qrImage,
        qrBuffer
    };
}
