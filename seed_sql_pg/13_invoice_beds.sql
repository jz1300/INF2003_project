-- Costs: bed = days x rate per day by ward class (A 498, B1 275, B2 79, C 35); operations and medications use a fixed price list (db/seed.py)
-- invoicebeds: 14 rows
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (1, 18, 315);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (3, 19, 1494);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (4, 24, 6972);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (5, 15, 245);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (8, 38, 1925);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (9, 37, 825);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (10, 34, 1925);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (11, 42, 825);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (12, 55, 553);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (14, 8, 553);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (15, 49, 316);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (16, 56, 158);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (17, 45, 4482);
INSERT INTO invoicebeds (invoice_id, bed_id, cost) VALUES (20, 16, 280);
