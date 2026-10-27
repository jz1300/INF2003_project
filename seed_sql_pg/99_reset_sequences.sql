-- Reset IDENTITY sequences after explicit-ID inserts
SELECT setval(pg_get_serial_sequence('wards', 'ward_id'), COALESCE((SELECT MAX(ward_id) FROM wards), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('doctors', 'doctor_id'), COALESCE((SELECT MAX(doctor_id) FROM doctors), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('beds', 'bed_id'), COALESCE((SELECT MAX(bed_id) FROM beds), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('nurses', 'nurse_id'), COALESCE((SELECT MAX(nurse_id) FROM nurses), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('admissions', 'admission_id'), COALESCE((SELECT MAX(admission_id) FROM admissions), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('appointments', 'appointment_id'), COALESCE((SELECT MAX(appointment_id) FROM appointments), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('operations', 'operation_id'), COALESCE((SELECT MAX(operation_id) FROM operations), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('invoices', 'invoice_id'), COALESCE((SELECT MAX(invoice_id) FROM invoices), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('prescriptions', 'prescription_id'), COALESCE((SELECT MAX(prescription_id) FROM prescriptions), 0) + 1, false);
