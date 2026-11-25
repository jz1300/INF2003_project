-- One final invoice per discharged stay; some current stays have an interim pharmacy invoice. Every line belongs to the invoice's own patient.
-- invoices: 21 rows
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (1, 4, 'Unpaid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (2, 2, 'Partial');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (3, 35, 'Partial');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (4, 1, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (5, 25, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (6, 20, 'Partial');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (7, 8, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (8, 21, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (9, 37, 'Unpaid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (10, 22, 'Partial');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (11, 18, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (12, 11, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (13, 32, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (14, 40, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (15, 27, 'Unpaid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (16, 36, 'Partial');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (17, 14, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (18, 30, 'Partial');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (19, 26, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (20, 16, 'Paid');
INSERT INTO invoices (invoice_id, admission_id, payment_status) VALUES (21, 12, 'Paid');
