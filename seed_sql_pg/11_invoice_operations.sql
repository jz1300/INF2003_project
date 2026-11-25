-- Costs: bed = days x rate per day by ward class (A 498, B1 275, B2 79, C 35); operations and medications use a fixed price list (db/seed.py)
-- invoiceoperations: 1 rows
INSERT INTO invoiceoperations (invoice_id, operation_id, cost) VALUES (15, 9, 18200);
