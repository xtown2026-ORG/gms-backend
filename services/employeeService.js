import { PersonnelEmployee as EmployeeV2, User } from '../models/index.js';

/**
 * Validate Employee for Payment (Shared Logic)
 * Checks both EmployeeV2 (for staff) and User (for admins) tables.
 * @param {string} emp_code - The employee code or username
 * @returns {Promise<Object>} - The found employee or user object
 * @throws {Object} - Error object with status, message, and field
 */
export const validateEmployeeForPayment = async (emp_code) => {
    if (!emp_code) {
        throw { status: 400, message: 'Employee code is required for payment', field: 'emp_code' };
    }

    const codeStr = String(emp_code).trim();
    console.log(`[DEBUG] validateEmployeeForPayment inputs:`, { original: emp_code, parsed: codeStr });

    // 1. Try finding in EmployeeV2 table (Staff)
    // using raw attribute 'emp_code'
    let employee = await EmployeeV2.findOne({
        where: { emp_code: codeStr }
    });

    let isUser = false;

    // 2. Fallback: Try finding in User table (Admins)
    if (!employee) {
        const user = await User.findOne({ where: { username: codeStr } });
        if (user) {
            employee = user;
            isUser = true;

            // Normalize fields for consistency with Employee object
            // This allows the caller to just use `employee.emp_code` without checking type
            employee.emp_code = user.username;
            employee.is_active = user.is_active ? 1 : 0;
            employee.deleted = 0; // Users usually don't have this, assume active
        }
    }

    // 3. Validation Checks
    if (!employee) {
        throw { status: 400, message: 'Invalid employee code', field: 'emp_code' };
    }

    // Check account status
    // Note: User model uses boolean is_active, Employee uses 1/0
    // The normalization above handles the User case.
    const isActive = isUser ? (employee.is_active === 1 || employee.is_active === true) : (employee.is_active === 1);
    const isDeleted = isUser ? false : (employee.deleted === 1);

    if (isDeleted || !isActive) {
        throw { status: 400, message: 'Account is inactive or deleted', field: 'emp_code' };
    }

    return employee;
};
