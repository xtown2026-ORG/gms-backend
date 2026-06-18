import 'dotenv/config'; // Load env vars before anything else
import express from 'express';
import cors from 'cors';
import session from 'express-session';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer } from 'http';
import { Server } from 'socket.io';
import fs from 'fs';

// Database and Models
import sequelize from './config/database.js';
import { User, Unit, Product, Order, OrderDayBill, OrderItem, QRToken } from './models/index.js';
import './models/v2/index.js'; // Initialize V2 associations

// V1 Routes
import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import unitRoutes from './routes/units.js';
import orderRoutes from './routes/orders.js';
import logRoutes from './routes/logs.js';
import userRoutes from './routes/users.js';
import dashboardRoutes from './routes/dashboard.js';
import printerRoutes from './routes/printer.js';

// V2 Routes
import productV2Routes from './routes/v2/products.js';
import attributeV2Routes from './routes/v2/attributes.js';
import orderV2Routes from './routes/v2/orders.js';
import dashboardV2Routes from './routes/v2/dashboard.js';
import logV2Routes from './routes/v2/logs.js';
import unitV2Routes from './routes/v2/units.js';
import userV2Routes from './routes/v2/users.js';
import employeeV2Routes from './routes/v2/employees.js'; // Moved to top


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// ✅ Works for absolutely everything - no CORS errors ever
// Cors Configuration
app.use(cors({
  origin: true, // Reflects the request origin, effectively allowing all origins dynamically
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin']
}));

const httpServer = createServer(app);
const io = new Server(httpServer, {
  path: '/socket.io/',
  cors: {
    origin: (origin, callback) => callback(null, true),
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept", "Origin"],
    credentials: true
  }
});

// Make io accessible in routes
app.set('io', io);

const PORT = process.env.PORT || 5005;




app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Session configuration
app.use(session({
  secret: process.env.SESSION_SECRET || 'prithvi-kiosk-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000 // 24 hours
  }
}));

// Serve uploaded files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check
app.get('/', (req, res) => res.send("Happy Garment Healthy API"));

// API Routes - V1
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/units', unitRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/logs', logRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/printer', printerRoutes);


// API Routes - V2
const v2Router = express.Router();

// Specific routes first
v2Router.use('/employees', employeeV2Routes);
v2Router.use('/orders', orderV2Routes);
v2Router.use('/dashboard', dashboardV2Routes);
v2Router.use('/logs', logV2Routes);
v2Router.use('/units', unitV2Routes);
v2Router.use('/users', userV2Routes);
v2Router.use('/products', productV2Routes);
v2Router.use('/attribute', attributeV2Routes);


// General routes (handle multiple endpoints like /products, /colors, etc.)
v2Router.use('/', productV2Routes);
v2Router.use('/attribute', attributeV2Routes);

app.use('/api/v2', v2Router);

// Static Assets & SPA Fallback
// Must be after API routes
app.use(express.static(path.join(__dirname, '..', 'client', 'dist')));

app.get('*', (req, res, next) => {
  // Skip API routes
  if (req.path.startsWith('/api/')) {
    return next();
  }

  const indexPath = path.join(__dirname, '..', 'client', 'dist', 'index.html');

  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).send(`
      <div style="text-align:center; padding: 50px; font-family: sans-serif;">
        <h1>Frontend Not Found</h1>
        <p>Your web app is likely running in development mode on port 5173.</p>
        <p>The backend (port 5000) cannot find the production build at <code>/client/dist/</code>.</p>
        <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}" style="color: blue;">Open Web App (Development Port)</a>
      </div>
    `);
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  let errorDetail = '';
  if (err.original || err.parent) {
    errorDetail = `\nSQL Error: ${JSON.stringify(err.original || err.parent)}\nSQL: ${err.sql}\n`;
  }
  const errorLog = `[${new Date().toISOString()}] ${req.method} ${req.url}\n${err.stack}${errorDetail}\n\n`;
  try { fs.appendFileSync(path.join(__dirname, 'debug_errors.log'), errorLog); } catch (e) { }

  console.error('Error:', err);
  const response = { error: 'Internal server error' };

  if (process.env.NODE_ENV !== 'production') {
    response.details = err.message;
    response.stack = err.stack;
  }

  res.status(500).json(response);
});

// Initialize database and start server
const startServer = async () => {
  try {
    await sequelize.authenticate();
    console.log('Database connection established.');

    // Sync models (use with caution in production)
    if (process.env.NODE_ENV === 'development') {
      await sequelize.sync({ alter: true });
      console.log('Database models synced.');
    }

    // Schema Patch: Ensure delivery_address exists (Fix for Unknown Column Error)
    try {
      const [cols] = await sequelize.query("SHOW COLUMNS FROM orders LIKE 'delivery_address'");
      if (cols.length === 0) {
        console.log('Schema Patch: Adding missing column "delivery_address" to "orders" table...');
        await sequelize.query("ALTER TABLE orders ADD COLUMN delivery_address TEXT NULL");
        console.log('Schema Patch: Applied successfully.');
      }
    } catch (schemaErr) {
      console.error('Schema Patch Warning:', schemaErr.message);
    }

    // Schema Patch: Ensure order_status exists
    try {
      const [cols] = await sequelize.query("SHOW COLUMNS FROM orders LIKE 'order_status'");
      if (cols.length === 0) {
        console.log('Schema Patch: Adding missing column "order_status" to "orders" table...');
        await sequelize.query("ALTER TABLE orders ADD COLUMN order_status ENUM('PENDING', 'PACKING', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'PENDING'");
        console.log('Schema Patch: Applied successfully.');
      }
    } catch (schemaErr) {
      console.error('Schema Patch Warning (order_status):', schemaErr.message);
    }

    // Schema Patch: Ensure Product Price is DECIMAL
    try {
      // Products V2
      const [prodCols] = await sequelize.query("SHOW COLUMNS FROM products_v2 LIKE 'base_price'");
      if (prodCols.length > 0) {
        const type = prodCols[0].Type.toLowerCase();
        if (!type.includes('decimal')) {
          console.log('Schema Patch: Converting products_v2.base_price to DECIMAL(10,2)...');
          await sequelize.query("ALTER TABLE products_v2 MODIFY COLUMN base_price DECIMAL(10,2) NULL DEFAULT NULL");
          console.log('Schema Patch: Applied successfully (products_v2).');
        }
      }

      // Inventory V2
      const [invCols] = await sequelize.query("SHOW COLUMNS FROM inventory_v2 LIKE 'price'");
      if (invCols.length > 0) {
        const type = invCols[0].Type.toLowerCase();
        if (!type.includes('decimal')) {
          console.log('Schema Patch: Converting inventory_v2.price to DECIMAL(10,2)...');
          await sequelize.query("ALTER TABLE inventory_v2 MODIFY COLUMN price DECIMAL(10,2) NOT NULL DEFAULT 0.00");
          console.log('Schema Patch: Applied successfully (inventory_v2).');
        }
      }

    } catch (schemaErr) {
      console.error('Schema Patch Warning (Price Decimal):', schemaErr.message);
    }

    const host = '0.0.0.0'

    io.on('connection', (socket) => {
      console.log('Client connected to socket');
      socket.on('disconnect', () => console.log('Client disconnected from socket'));
    });

    httpServer.listen(PORT, host, () => {
      console.log(`Server running on ${host}:${PORT}`);
      console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
      if (process.env.NODE_ENV === 'production') {
        console.log(`Access from network: http://YOUR_SERVER_IP:${PORT}`);
      }
    });
  } catch (error) {
    console.error('Unable to start server:', error);
    process.exit(1);
  }
};

startServer();
