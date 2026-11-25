-- Costs: bed = days x rate per day by ward class (A 498, B1 275, B2 79, C 35); operations and medications use a fixed price list (db/seed.py)
-- invoiceprescriptions: 18 rows
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (2, 42, 18.4);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (4, 43, 24.6);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (4, 44, 16.75);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (6, 10, 9.8);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (6, 35, 16.75);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (7, 21, 86);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (13, 2, 86);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (13, 26, 19.2);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (16, 39, 32.9);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (16, 57, 21.3);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (16, 58, 9.8);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (17, 5, 6.5);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (17, 16, 6.5);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (17, 20, 16.75);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (18, 25, 6.5);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (18, 45, 16.75);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (19, 52, 19.2);
INSERT INTO invoiceprescriptions (invoice_id, prescription_id, cost) VALUES (21, 31, 9.8);
