import { body, validationResult } from "express-validator";

export const validateLogin = [
    // emp_code: required, non-empty string
    body("emp_code")
        .exists().withMessage("emp_code is required")
        .bail()
        .isString().withMessage("emp_code must be a string")
        .bail()
        .trim()
        .notEmpty().withMessage("emp_code cannot be empty"),

    // password: required, min length
    body("password")
        .exists().withMessage("password is required")
        .bail()
        .isString().withMessage("password must be a string"),

    // Attach validated data
    (req, res, next) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({
                message: "Invalid request body",
                errors: errors.array(),
            });
        }

        // DIRECT PASS-THROUGH
        req.validated = {
            emp_code: req.body.emp_code.trim(),
            password: req.body.password,
        };
        next();
    },
];
