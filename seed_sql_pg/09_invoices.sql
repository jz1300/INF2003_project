-- One final invoice per discharged stay; some current stays have an interim pharmacy invoice. Every line belongs to the invoice's own patient.
-- invoices: 21 rows
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (1, 4, 'Unpaid', 0.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (2, 2, 'Partial', 9.20);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (3, 35, 'Partial', 740.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (4, 1, 'Paid', 7013.35);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (5, 25, 'Paid', 245.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (6, 20, 'Partial', 10.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (7, 8, 'Paid', 86.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (8, 21, 'Paid', 1925.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (9, 37, 'Unpaid', 0.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (10, 22, 'Partial', 960.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (11, 18, 'Paid', 825.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (12, 11, 'Paid', 553.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (13, 32, 'Paid', 105.20);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (14, 40, 'Paid', 553.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (15, 27, 'Unpaid', 0.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (16, 36, 'Partial', 110.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (17, 14, 'Paid', 4511.75);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (18, 30, 'Partial', 10.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (19, 26, 'Paid', 19.20);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (20, 16, 'Paid', 280.00);
INSERT INTO invoices (invoice_id, admission_id, payment_status, amount_paid) VALUES (21, 12, 'Paid', 9.80);
