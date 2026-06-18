import PDFDocument from 'pdfkit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper helper to set headers and pipe
export const buildPdfStream = (dataCallback, res) => {
    const doc = new PDFDocument({ margin: 30, size: 'A4' });

    try {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=export-${Date.now()}.pdf`);

        doc.pipe(res);
        dataCallback(doc);
        doc.end();
    } catch (err) {
        console.error('[PDF Service] Generation Error:', err);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to generate PDF' });
        } else {
            // If headers sent, we can't send JSON error, so we end stream
            doc.end();
        }
    }
};

// --- PDF Helpers ---

// Draw a table with headers and rows
const drawTable = (doc, headers, rows, startY = 100) => {
    let y = startY;
    const startX = 30;
    const colWidth = (doc.page.width - 60) / headers.length;

    // Header
    doc.fontSize(10).font('Helvetica-Bold');
    headers.forEach((header, i) => {
        doc.text(header, startX + i * colWidth, y, { width: colWidth, align: 'left' });
    });

    y += 20;
    doc.moveTo(startX, y - 5).lineTo(doc.page.width - 30, y - 5).stroke();

    // Rows
    doc.fontSize(10).font('Helvetica');
    rows.forEach((row) => {
        if (y > doc.page.height - 50) {
            doc.addPage();
            y = 30;
            // Re-draw header on new page? Optional, simplifying for now.
        }

        row.forEach((cell, i) => {
            doc.text(String(cell || ''), startX + i * colWidth, y, { width: colWidth, align: 'left' });
        });
        y += 20;
    });
};

// Title helper
const drawTitle = (doc, title) => {
    doc.fontSize(18).text(title, { align: 'center' });
    doc.moveDown();
    doc.fontSize(10).text(`Generated: ${new Date().toLocaleString()}`, { align: 'right' });
    doc.moveDown();
};

// --- Export Functions ---

export const generateLogsPDF = (doc, logs) => {
    drawTitle(doc, 'Logs Export');

    const headers = ['ID', 'Date', 'Amount', 'Payment Mode', 'Status'];
    const rows = logs.map(log => [
        log.id,
        new Date(log.bill_date).toLocaleDateString(),
        log.amount, // Using bill amount, or line_total if flattened?
        // The logs route flattens to items mostly.
        // Let's use the fields available in log object.
        log.payment_mode || '-',
        log.payment_status || '-'
    ]);

    // If logs are flattened items, maybe add product info?
    // Let's check keys: id, bill_date, amount, payment_mode, payment_status, product_name_en, quantity, line_total

    // Revised headers for flattened logs
    const detailedHeaders = ['Date', 'Bill ID', 'Product', 'Qty', 'Total', 'Mode'];
    const detailedRows = logs.map(log => [
        new Date(log.bill_date).toLocaleDateString(),
        log.id.toString().substring(0, 8), // Shorten ID for fit
        log.product_name_en || 'N/A',
        log.quantity || '-',
        log.line_total || log.amount,
        log.payment_mode || '-'
    ]);

    drawTable(doc, detailedHeaders, detailedRows);
};

export const generateOrdersPDF = (doc, orders) => {
    drawTitle(doc, 'Orders Export');

    const headers = ['Order Code', 'Date', 'User', 'Payment', 'Total', 'Status'];
    const rows = orders.map(order => [
        order.code || order.id,
        new Date(order.createdAt).toLocaleDateString(),
        order.user?.username || 'Unknown',
        order.payment_mode,
        order.total_amount,
        order.payment_status
    ]);

    drawTable(doc, headers, rows);
};

export const generateDashboardPDF = (doc, data) => {
    drawTitle(doc, 'Dashboard Summary');

    // Overall Stats
    doc.fontSize(14).text('Overall Stats', { underline: true });
    doc.moveDown();
    doc.fontSize(12).text(`Total Bills: ${data.overall.count}`);
    doc.text(`Total Revenue: ${data.overall.total.toFixed(2)}`);
    doc.moveDown();

    // Mode Breakdown
    doc.fontSize(14).text('Payment Modes', { underline: true });
    doc.moveDown();
    Object.entries(data.modes).forEach(([mode, stats]) => {
        doc.text(`${mode}: ${stats.count} bills - ${stats.total.toFixed(2)}`);
    });
    doc.moveDown();

    // Products
    doc.addPage();
    drawTitle(doc, 'Product Performance');

    const headers = ['Product', 'Total Qty', 'Total Amount'];
    const rows = data.products.map(p => [
        p.name_en,
        p.totalQty,
        p.totalAmount.toFixed(2)
    ]);

    drawTable(doc, headers, rows);
};

export const generateUsersPDF = (doc, users) => {
    drawTitle(doc, 'Users Export');

    const headers = ['Username', 'Role', 'Unit', 'Created At'];
    const rows = users.map(user => [
        user.username,
        user.role,
        user.unit?.name || 'N/A',
        new Date(user.createdAt).toLocaleDateString()
    ]);

    drawTable(doc, headers, rows);
};

export const generateUnitsPDF = (doc, units) => {
    drawTitle(doc, 'Units Export');

    const headers = ['Name', 'Code', 'Printer IP', 'Active'];
    const rows = units.map(unit => [
        unit.name,
        unit.code,
        unit.printer_ip,
        unit.is_active ? 'Yes' : 'No'
    ]);

    drawTable(doc, headers, rows);
};
