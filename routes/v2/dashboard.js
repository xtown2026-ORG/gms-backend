import express from 'express';
import { getDashboardSummaryV2, getUnitWiseStats } from '../../controllers/v2/dashboardController.js';
import { requireAdmin } from '../../middleware/auth.js';

const router = express.Router();

router.get('/summary', requireAdmin, getDashboardSummaryV2);
router.get('/unit-stats', requireAdmin, getUnitWiseStats);

export default router;
