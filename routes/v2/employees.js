import express from 'express';
import {
    loginEmployee,
    getEmployeeProfile,
    updateGlobalPassword,
    updateEmployeePassword,
    createEmployee,
    getAllEmployees,
    bulkUploadEmployees,
    getEmployeeTemplate,
    updateEmployee,
    getEmployeeById,
    getEmployeeByCode
} from '../../controllers/v2/employeeController.js';

import { requireAuth, requireAdmin } from '../../middleware/auth.js';
import { uploadExcel } from '../../middleware/uploadExcel.js';
import { validateLogin } from '../../middleware/validateLogin.js';

const router = express.Router();

// Public
router.post('/login', validateLogin, loginEmployee);
router.post('/auth/login', validateLogin, loginEmployee);

// Protected
router.get('/me', requireAuth, getEmployeeProfile);

// Admin
router.put('/global-password', requireAdmin, updateGlobalPassword);
router.put('/:id/password', requireAdmin, updateEmployeePassword);
router.put('/:id', requireAdmin, updateEmployee);
router.post('/', requireAdmin, createEmployee);
router.get('/bulk-upload/template', requireAdmin, getEmployeeTemplate);
router.post('/bulk-upload', uploadExcel.single('file'), bulkUploadEmployees);
router.get('/all-employee', requireAuth, getAllEmployees);
router.get('/code/:emp_code', requireAuth, getEmployeeByCode);
router.get('/:id', requireAuth, getEmployeeById);

export default router;
