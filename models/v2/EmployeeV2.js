import PersonnelEmployee from '../PersonnelEmployee.js';

// We use the existing PersonnelEmployee model as the V2 Employee model
// since it maps to the correct 'personnel_employee' table and has the necessary fields.
const EmployeeV2 = PersonnelEmployee;

export default EmployeeV2;
