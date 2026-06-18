# Employee Code Workflow Implementation - Summary

## Changes Made

### 1. Database Model Updates

#### `models/Order.js`
- **Added `emp_code` field** (STRING(50), nullable)
  - Stores the validated employee code for billing
  - Captured from logged-in employee session OR validated user input during UPI payment

### 2. Order Creation Flow

#### `controllers/v2/orderController.js`
- **Added EmployeeV2 import**
- **Modified `createOrderV2` function**:
  - Captures `emp_code` from logged-in employee's session
  - Stores it in the order record when employee creates an order
  - Variable: `empCodeToSave = emp.emp_code`

### 3. UPI Payment Validation

#### `controllers/v2/orderController.js` - `verifyRazorpayPaymentV2`
- **Added mandatory `emp_code` parameter** in request body
- **Validation logic**:
  1. Checks if `emp_code` is provided (returns 400 error if missing)
  2. Validates against `personnel_employee` table
  3. Checks employee is active (`deleted: 0`, `is_active: 1`)
  4. Returns error if employee code is invalid or inactive
  5. Stores validated `emp_code` in order before processing payment

**Error Responses**:
```json
{
  "error": "Employee code is required for payment",
  "field": "emp_code"
}
```
```json
{
  "error": "Invalid employee code or inactive employee account",
  "field": "emp_code"
}
```

### 4. Bill Printing

#### `services/printer.js`
- **Changed EMP CODE display** from `order.code` to `order.emp_code`
- Now prints the actual validated employee code on the bill

### 5. Debugging Enhancements

#### `services/printer.js`
- Added console logging to show number of items being printed
- Added fallback message "No items in this order" if products array is empty
- Logs first item structure for debugging

#### `controllers/v2/orderController.js`
- Added logging in `printOrderBillsV2` to show:
  - Number of V2 items found
  - Number of grouped products
  - Structure of first grouped product

## Workflow Summary

### For Employee Login Orders:
1. Employee logs in → `emp_code` stored in JWT/session
2. Employee creates order → `emp_code` automatically captured and stored
3. Payment processed → Bill printed with employee's `emp_code`

### For UPI Payments (Guest/User):
1. User creates order → `emp_code` is NULL initially
2. User proceeds to UPI payment → **Must enter valid employee code**
3. System validates employee code against database
4. If valid → Payment proceeds, `emp_code` stored, bill printed
5. If invalid → Payment blocked with validation error

## Removed Features
- ❌ Random employee code generation (completely removed)
- ✅ All bills now require valid employee code from either:
  - Logged-in employee session, OR
  - Validated user input during payment

## Database Migration Required

You'll need to add the `emp_code` column to the `orders` table:

```sql
ALTER TABLE orders 
ADD COLUMN emp_code VARCHAR(50) NULL 
COMMENT 'Employee code for billing - captured from login or validated input';
```

## Frontend Changes Required

### UPI Payment Screen
Add an input field for employee code:

```javascript
{
  label: "Employee Code",
  name: "emp_code",
  type: "text",
  required: true,
  placeholder: "Enter employee code"
}
```

### API Request Update
When calling `POST /api/v2/orders/:id/verify-payment`:

```javascript
{
  razorpay_payment_id: "...",
  razorpay_order_id: "...",
  razorpay_signature: "...",
  emp_code: "EMP001" // NEW: Required field
}
```

## Testing Checklist

- [ ] Employee login captures emp_code correctly
- [ ] Order creation stores emp_code from employee session
- [ ] UPI payment requires emp_code input
- [ ] Invalid emp_code blocks payment with proper error
- [ ] Valid emp_code allows payment to proceed
- [ ] Bill prints with correct emp_code
- [ ] QR scan shows order details correctly (already working ✓)
