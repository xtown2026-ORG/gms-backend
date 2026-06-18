import express from 'express';
import { getLogsV2, getLogByIdV2 } from '../../controllers/v2/logController.js';
import { requireAdmin } from '../../middleware/auth.js';

const router = express.Router();

router.get('/', requireAdmin, getLogsV2);
router.get('/:id', requireAdmin, getLogByIdV2);

export default router;
