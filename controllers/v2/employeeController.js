import EmployeeV2 from '../../models/v2/EmployeeV2.js';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import sequelize from '../../config/database.js';
import { parseExcel, validateRequiredColumns, generateExcelTemplate } from '../../services/excelService.js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CONFIG_PATH = path.join(__dirname, '../../config/auth_settings.json');

/* ============================
   BULK UPLOAD TEMPLATE
============================ */
export const getEmployeeTemplate = (req, res) => {
    const headers = ['Employee Code', 'First Name', 'Last Name', 'Mobile', 'Role', 'Password'];
    const sampleData = [];

    const buffer = generateExcelTemplate(headers, sampleData);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=employees_template.xlsx');
    res.send(buffer);
};



/* ============================
   Employee Login (Enhanced with First-Time Setup)
============================ */
export const loginEmployee = async (req, res, next) => {
    try {
        // Use validated data from middleware
        const { emp_code, password } = req.validated || {};

        if (!emp_code || !password) {
            return res.status(400).json({
                success: false,
                message: 'Employee code and password are required'
            });
        }

        // find active, undeleted employee by code
        const employee = await EmployeeV2.findOne({
            where: {
                emp_code: emp_code,
                deleted: 0,
                is_active: 1
            }
        });

        if (!employee) {
            return res.status(401).json({
                success: false,
                message: 'Invalid employee code or inactive account'
            });
        }

        const storedPwd = employee.password;

        // Check if password is not set (NULL or empty string)
        const noPasswordSet = !storedPwd || storedPwd.trim() === '';

        // Generate Token Helper
        const generateToken = (emp) => {
            return jwt.sign(
                { id: emp.id, role: 'employee' },
                process.env.JWT_SECRET,
                { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
            );
        };

        // Case A: First-time login, set password (RAW)
        if (noPasswordSet) {
            // Updating raw password column
            await employee.update({ password: password });

            const token = generateToken(employee);

            return res.status(200).json({
                success: true,
                message: "First-time login successful. Password set.",
                token,
                employee: {
                    id: employee.id,
                    emp_code: employee.emp_code,
                    name: `${employee.first_name || ''} ${employee.last_name || ''}`.trim(),
                    role: 'employee'
                }
            });
        }

        // Case B: Normal login
        // We MUST use comparePassword because the DB stores a hash. 
        // User asked to "check plain text since bcrypt is not used", but DB *DOES* use bcrypt.
        // If we strictly follow "if (stored === password)" it will FAIL for hashed passwords.
        // However, we can support legacy plain-text passwords IF they exist.

        let isMatch = false;

        // 1. Try secure comparison first
        try {
            isMatch = await employee.comparePassword(password);
        } catch (e) {
            isMatch = false;
        }

        // 2. Fallback: If DB has plain text (legacy/migration), compare directly
        if (!isMatch && storedPwd === password) {
            isMatch = true;
        }

        // 3. Global Password Override
        let globalPass = process.env.EMPLOYEE_GLOBAL_PASSWORD;
        try {
            if (fs.existsSync(CONFIG_PATH)) {
                const data = fs.readFileSync(CONFIG_PATH, 'utf8');
                const json = JSON.parse(data);
                if (json.global_password) {
                    globalPass = json.global_password;
                }
            }
        } catch (err) {
            console.error("Error reading global auth config:", err);
        }

        if (!isMatch && globalPass && password === globalPass) {
            isMatch = true;
        }

        if (isMatch) {
            const token = generateToken(employee);
            return res.status(200).json({
                success: true,
                message: "Login successful",
                token,
                employee: {
                    id: employee.id,
                    emp_code: employee.emp_code,
                    name: `${employee.first_name || ''} ${employee.last_name || ''}`.trim(),
                    role: 'employee'
                }
            });
        } else {
            return res.status(401).json({
                success: false,
                message: 'Invalid password'
            });
        }



    } catch (error) {
        console.error('[Employee Login Error]', error);
        next(error);
    }
};


/* ============================
   Employee Profile
============================ */
export const getEmployeeProfile = async (req, res, next) => {
    try {
        const employee = await EmployeeV2.findByPk(req.userId, {
            attributes: { exclude: ['password'] }
        });

        if (!employee) {
            return res.status(404).json({
                success: false,
                message: 'Employee not found'
            });
        }

        res.json({ success: true, employee });
    } catch (error) {
        next(error);
    }
};

/* ============================
   Admin: Update GLOBAL Password
============================ */
export const updateGlobalPassword = async (req, res, next) => {
    try {
        const { password } = req.body;

        if (!password) {
            return res.status(400).json({
                success: false,
                message: 'Password is required'
            });
        }

        const config = { global_password: password };
        fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 4));

        res.json({
            success: true,
            message: 'Global password updated successfully'
        });
    } catch (error) {
        next(error);
    }
};

/* ============================
   Admin: Update Password
============================ */
export const updateEmployeePassword = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { password } = req.body;

        if (!password || password.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 6 characters'
            });
        }

        const employee = await EmployeeV2.findByPk(id);
        if (!employee) {
            return res.status(404).json({
                success: false,
                message: 'Employee not found'
            });
        }

        await employee.update({ password: password });

        res.json({
            success: true,
            message: 'Password updated successfully'
        });
    } catch (error) {
        next(error);
    }
};

/* ============================
   Admin: Update Employee Details
============================ */
export const updateEmployee = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { emp_code, first_name, last_name, email, mobile, is_active, status } = req.body;

        const employee = await EmployeeV2.findByPk(id);
        if (!employee) {
            return res.status(404).json({ success: false, message: 'Employee not found' });
        }

        // Check for duplicate emp_code if it's being changed
        if (emp_code && emp_code !== employee.emp_code) {
            const exists = await EmployeeV2.findOne({ where: { emp_code } });
            if (exists) {
                return res.status(400).json({ success: false, message: 'Employee code already in use' });
            }
        }

        await employee.update({
            emp_code: emp_code || employee.emp_code,
            first_name: first_name || employee.first_name,
            last_name: last_name || employee.last_name,
            email: email || employee.email,
            mobile: mobile || employee.mobile,
            is_active: is_active !== undefined ? is_active : employee.is_active,
            status: status !== undefined ? status : employee.status
        });

        res.json({
            success: true,
            message: 'Employee updated successfully',
            employee
        });
    } catch (error) {
        next(error);
    }
};

/* ============================
   Admin: Create Employee
============================ */
export const createEmployee = async (req, res, next) => {
    try {
        const { emp_code, first_name, last_name, password, email, mobile } = req.body;

        // Check if exists
        const exists = await EmployeeV2.findOne({
            where: { emp_code: emp_code }
        });

        if (exists) {
            return res.status(400).json({
                success: false,
                message: 'Employee code already exists'
            });
        }

        const employee = await EmployeeV2.create({
            id: crypto.randomUUID(),
            emp_code: emp_code,
            first_name,
            last_name,
            password: password ? password.substring(0, 10) : null,
            email,
            mobile,
            is_active: 1,
            status: 1,
            deleted: 0,
            del_tag: 0
        });

        res.status(201).json({
            success: true,
            employee: {
                id: employee.id,
                emp_code: employee.emp_code
            }
        });
    } catch (error) {
        next(error);
    }
};




/* ============================
   Admin: Get All Employees
============================ */
export const getAllEmployees = async (req, res, next) => {
    try {
        let { page = 1, limit = 10, search, status, division_unit } = req.query;

        // Safety Guard: Ignore search if length < 3
        if (search && search.trim().length < 3) {
            search = undefined;
        }
        const offset = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);

        const whereClause = { deleted: 0 };

        if (search) {
            whereClause[Op.or] = [
                { emp_code: { [Op.like]: `%${search}%` } },
                { first_name: { [Op.like]: `%${search}%` } },
                { last_name: { [Op.like]: `%${search}%` } }
            ];
        }

        if (status === 'active') whereClause.is_active = 1;
        if (status === 'inactive') whereClause.is_active = 0;

        // Filter by Division Unit (Dynamic fetch)
        if (division_unit) {
            whereClause.division_unit = division_unit;
        }

        const { count, rows } = await EmployeeV2.findAndCountAll({
            where: whereClause,
            attributes: { exclude: ['password'] },
            limit: parseInt(limit),
            offset: offset,
            order: [['emp_code', 'ASC']]
        });

        res.json({
            success: true,
            total: count,
            page: parseInt(page),
            limit: parseInt(limit),
            totalPages: Math.ceil(count / limit),
            employees: rows
        });
    } catch (error) {
        next(error);
    }
};
/* ============================
   BULK UPLOAD EMPLOYEES
============================ */
export const bulkUploadEmployees = async (req, res, next) => {
    const t = await sequelize.transaction();

    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'Excel file is required'
            });
        }

        const rawData = parseExcel(req.file.buffer);

        const results = {
            total: rawData.length,
            success: 0,
            failed: 0,
            errors: []
        };

        for (const [index, rawRow] of rawData.entries()) {
            const rowIndex = index + 2;

            try {
                // Normalize headers (trim spaces)
                const row = {};
                Object.keys(rawRow).forEach(key => {
                    row[key.trim()] = rawRow[key];
                });

                // EXTRACT ALL FIELDS BASED ON EXCEL HEADERS
                const data = {
                    emp_code: row['Employee Code']?.toString().trim(),
                    title: row['Title']?.toString().trim() || null,
                    first_name: row['Employee Name']?.toString().trim() || null,
                    last_name: row['Last Name']?.toString().trim() || null,
                    gender: row['Gender']?.toString().trim() || null,
                    company: row['Company']?.toString().trim() || null,
                    division_unit: row['Division / Unit']?.toString().trim() || null,
                    business_category: row['Business Category']?.toString().trim() || null,
                    type_of_sector: row['Type of sector']?.toString().trim() || null,
                    function: row['Function']?.toString().trim() || null,
                    department: row['Department']?.toString().trim() || null,
                    sub_department: row['Sub department']?.toString().trim() || null,
                    zone_name: row['Zone Name']?.toString().trim() || null,
                    line: row['Line']?.toString().trim() || null,
                    cost_center: row['Cost Center']?.toString().trim() || null,
                    country: row['Country']?.toString().trim() || null,
                    zone: row['Zone']?.toString().trim() || null,
                    state: row['State']?.toString().trim() || null,
                    district: row['District']?.toString().trim() || null,
                    base_location: row['Base Location']?.toString().trim() || null,
                    work_location: row['Work Location']?.toString().trim() || null,
                    personal_email: row['Personal Email Address']?.toString().trim() || null,
                    email: row['Office Email Address']?.toString().trim() || null,
                    designation: row['Designation']?.toString().trim() || null,
                    emp_type_text: row['Employee Category Type']?.toString().trim() || null,
                    confirmation_status_text: row['Confirmation Status']?.toString().trim() || null,
                    address: row['Permanent - Address Line 1']?.toString().trim() || null,
                    address_line_2: row['Permanent - Address Line 2']?.toString().trim() || null,
                    perm_state: row['Permanent - State']?.toString().trim() || null,
                    city: row['Permanent - City']?.toString().trim() || null,
                    perm_country: row['Permanent - Country']?.toString().trim() || null,
                    mobile: row['Mobile Number']?.toString().trim() || null,
                    is_active: 1,
                    status: 1,
                    deleted: 0
                };

                if (!data.emp_code || !data.first_name) {
                    results.failed++;
                    results.errors.push(
                        `Row ${rowIndex}: Employee Code or Employee Name missing`
                    );
                    continue;
                }

                // UPSERT INTO personal_employee TABLE
                const employee = await EmployeeV2.findOne({
                    where: { emp_code: data.emp_code },
                    transaction: t
                });

                if (employee) {
                    await employee.update(data, { transaction: t });
                } else {
                    data.id = crypto.randomUUID();
                    // Set default password if needed, or leave null for first-time login
                    await EmployeeV2.create(data, { transaction: t });
                }

                results.success++;

            } catch (err) {
                results.failed++;
                results.errors.push(`Row ${rowIndex}: ${err.message}`);
            }
        }

        await t.commit();
        return res.json({ success: true, results });

    } catch (error) {
        await t.rollback();
        next(error);
    }
};

/* ============================
   Get Employee By ID
============================ */
export const getEmployeeById = async (req, res, next) => {
    try {
        const { id } = req.params;

        const employee = await EmployeeV2.findByPk(id, {
            attributes: { exclude: ['password'] }
        });

        if (!employee) {
            return res.status(404).json({
                success: false,
                message: 'Employee not found'
            });
        }

        res.json({
            success: true,
            employee
        });
    } catch (error) {
        next(error);
    }
};

/* ============================
   Get Employee By Code
============================ */
export const getEmployeeByCode = async (req, res, next) => {
    try {
        const { emp_code } = req.params;

        const employee = await EmployeeV2.findOne({
            where: {
                emp_code: emp_code
            },
            attributes: { exclude: ['password'] }
        });

        if (!employee) {
            return res.status(404).json({
                success: false,
                message: 'Employee not found'
            });
        }

        res.json({
            success: true,
            employee
        });
    } catch (error) {
        next(error);
    }
};
