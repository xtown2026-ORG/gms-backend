# Debug Scripts

This directory contains utility scripts for debugging and testing the GMS application.

## Scripts

### Employee Testing
- **`debug_emp_2.js`** - Debug script for testing employee #2 authentication
- **`debug_emp_42.js`** - Debug script for testing employee #42 authentication  
- **`reset_42.js`** - Reset password for employee #42 to NULL

### Database Testing
- **`check_columns.js`** - List columns in personnel_employee table
- **`fix_size_type.js`** - Migrate SizeV2.type column from ENUM to VARCHAR
- **`test_query.js`** - General database query testing

### Order/Print Testing
- **`debug_v2_print.js`** - Debug V2 order printing and item associations
- **`debug_logic_check.js`** - Test item grouping logic for bill printing
- **`debug_simple.js`** - Simple debug script for V2 items

## Usage

Run any script from the server root directory:

```bash
node scripts/debug/script_name.js
```

Example:
```bash
node scripts/debug/check_columns.js
```

## Note

These scripts are for development and debugging purposes only. Do not run in production.
