-- STANDARD VIEWS
CREATE OR REPLACE VIEW v_patient_current_admission AS
SELECT
    p.nric,
    p.full_name,
    a.admission_id,
    a.datetime_in,
    b.bed_id,
    w.ward_id,
    w.floor,
    w.unit,
    w.ward_class
FROM patients   p
JOIN admissions a ON a.nric   = p.nric
JOIN beds       b ON b.bed_id = a.bed_id
JOIN wards      w ON w.ward_id = b.ward_id
WHERE a.admission_status = 'Admitted';

CREATE OR REPLACE VIEW v_ward_occupancy AS
SELECT
    w.ward_id, w.floor, w.unit, w.ward_class, w.bed_capacity,
    COUNT(b.bed_id)                                        AS total_beds,
    COUNT(*) FILTER (WHERE b.occupancy_status='Occupied')  AS occupied,
    COUNT(*) FILTER (WHERE b.occupancy_status='Available') AS available,
    COUNT(*) FILTER (WHERE b.occupancy_status='Maintenance') AS maintenance,
    w.bed_capacity
      - COUNT(*) FILTER (WHERE b.occupancy_status='Occupied') AS free_capacity
FROM wards w
LEFT JOIN beds b ON b.ward_id = w.ward_id
GROUP BY w.ward_id, w.floor, w.unit, w.ward_class, w.bed_capacity;

-- HTA 2.4: each ward with its free beds AND its staff, in one query.
-- Bed counts come from v_ward_occupancy. Doctors come from doctorwards (a doctor can cover
-- several wards); nurses from nurses.ward_id. The staff lists are subqueries (LATERAL), so
-- joining two one-to-many tables doesn't multiply the bed counts. A ward with no doctors or
-- nurses gets an empty list ([]) and a count of 0.
CREATE OR REPLACE VIEW v_ward_staffing AS
SELECT
    o.ward_id, o.floor, o.unit, o.ward_class, o.bed_capacity,
    o.total_beds, o.occupied, o.available, o.maintenance, o.free_capacity,
    d.doctor_count, n.nurse_count,
    d.doctors, n.nurses
FROM v_ward_occupancy o
CROSS JOIN LATERAL (
    SELECT COUNT(*) AS doctor_count,
           COALESCE(json_agg(json_build_object(
               'doctor_id', dr.doctor_id, 'doctor_name', dr.doctor_name, 'department', dr.department)
             ORDER BY dr.doctor_name), '[]'::json) AS doctors
    FROM doctorwards dw
    JOIN doctors dr ON dr.doctor_id = dw.doctor_id
    WHERE dw.ward_id = o.ward_id AND dr.resigned_on IS NULL   -- staff still working (db/staff.sql)
) d
CROSS JOIN LATERAL (
    SELECT COUNT(*) AS nurse_count,
           COALESCE(json_agg(json_build_object(
               'nurse_id', nu.nurse_id, 'nurse_name', nu.nurse_name, 'contact', nu.contact)
             ORDER BY nu.nurse_name), '[]'::json) AS nurses
    FROM nurses nu
    WHERE nu.ward_id = o.ward_id AND nu.resigned_on IS NULL
) n;

CREATE OR REPLACE VIEW v_bed_availability AS
SELECT
    b.bed_id, b.ward_id, w.floor, w.unit, w.ward_class,
    b.occupancy_status,
    a.admission_id,
    p.nric,
    p.full_name
FROM beds b
JOIN wards w              ON w.ward_id = b.ward_id
LEFT JOIN admissions a    ON a.bed_id  = b.bed_id
                          AND a.admission_status = 'Admitted'
LEFT JOIN patients p      ON p.nric    = a.nric;

CREATE OR REPLACE VIEW v_overdue_invoices AS
SELECT i.invoice_id, i.payment_status, a.admission_id, a.nric, a.datetime_out
FROM invoices i
JOIN admissions a ON a.admission_id = i.admission_id
WHERE i.payment_status <> 'Paid'
  AND a.admission_status = 'Discharged'
  AND a.datetime_out < CURRENT_TIMESTAMP - INTERVAL '30 days';

CREATE OR REPLACE VIEW v_outstanding_invoices AS
SELECT invoice_id, admission_id, payment_status
FROM invoices
WHERE payment_status IN ('Unpaid', 'Partial');

-- HTA 2.7: every invoice with its total (summed from the three line tables), what was paid and the balance.
CREATE OR REPLACE VIEW v_invoice_balances AS
SELECT
    i.invoice_id, i.admission_id, a.nric, p.full_name, i.payment_status,
    t.ward_charges, t.procedure_charges, t.pharmacy_charges,
    t.ward_charges + t.procedure_charges + t.pharmacy_charges                  AS total_amount,
    i.amount_paid,
    t.ward_charges + t.procedure_charges + t.pharmacy_charges - i.amount_paid  AS balance
FROM invoices i
LEFT JOIN admissions a ON a.admission_id = i.admission_id
LEFT JOIN patients   p ON p.nric = a.nric
CROSS JOIN LATERAL (
    SELECT (SELECT COALESCE(SUM(cost), 0) FROM invoicebeds          WHERE invoice_id = i.invoice_id) AS ward_charges,
           (SELECT COALESCE(SUM(cost), 0) FROM invoiceoperations    WHERE invoice_id = i.invoice_id) AS procedure_charges,
           (SELECT COALESCE(SUM(cost), 0) FROM invoiceprescriptions WHERE invoice_id = i.invoice_id) AS pharmacy_charges
) t;

-- HTA 2.7: each patient's outstanding balance across all their invoices (patients with any invoice).
CREATE OR REPLACE VIEW v_patient_balances AS
SELECT
    nric, full_name,
    COUNT(*)                                     AS invoices,
    COUNT(*) FILTER (WHERE payment_status <> 'Paid') AS open_invoices,
    SUM(total_amount)                            AS billed,
    SUM(amount_paid)                             AS paid,
    SUM(balance)                                 AS outstanding
FROM v_invoice_balances
WHERE nric IS NOT NULL
GROUP BY nric, full_name;

-- MATERIALIZED VIEWS

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_invoice_summary AS
SELECT
    i.invoice_id, i.admission_id, i.payment_status,
    COALESCE(op.total,0) AS operations_total,
    COALESCE(rx.total,0) AS prescriptions_total,
    COALESCE(bd.total,0) AS beds_total,
    COALESCE(appt.total,0) AS appointments_total,
    COALESCE(op.total,0)+COALESCE(rx.total,0)+COALESCE(bd.total,0)+COALESCE(appt.total,0) AS grand_total
FROM invoices i
LEFT JOIN (SELECT invoice_id, SUM(cost) total FROM invoiceoperations   GROUP BY invoice_id) op ON op.invoice_id = i.invoice_id
LEFT JOIN (SELECT invoice_id, SUM(cost) total FROM invoiceprescriptions GROUP BY invoice_id) rx ON rx.invoice_id = i.invoice_id
LEFT JOIN (SELECT invoice_id, SUM(cost) total FROM invoicebeds         GROUP BY invoice_id) bd ON bd.invoice_id = i.invoice_id
LEFT JOIN (SELECT invoice_id, SUM(cost) total FROM invoiceappointment   GROUP BY invoice_id) appt ON appt.invoice_id = i.invoice_id
WITH DATA;

-- Required for REFRESH ... CONCURRENTLY (also lets the planner index it)
CREATE UNIQUE INDEX IF NOT EXISTS uq_mv_invoice_summary_pk
    ON mv_invoice_summary (invoice_id);

CREATE MATERIALIZED VIEW IF NOT EXISTS mv_doctor_workload AS
SELECT
    d.doctor_id, d.doctor_name, d.department,
    COUNT(DISTINCT a.appointment_id) FILTER (WHERE a.appointment_status='Scheduled') AS scheduled_appts,
    COUNT(DISTINCT a.appointment_id) FILTER (WHERE a.appointment_status='Completed') AS completed_appts,
    COUNT(DISTINCT o.operation_id)   FILTER (WHERE o.operation_status='Completed')   AS completed_ops,
    COUNT(DISTINCT o.operation_id)   FILTER (WHERE o.operation_status='Scheduled')   AS scheduled_ops
FROM doctors d
LEFT JOIN appointments a ON a.doctor_id = d.doctor_id
LEFT JOIN operations   o ON o.doctor_id = d.doctor_id
GROUP BY d.doctor_id, d.doctor_name, d.department
WITH DATA;

CREATE UNIQUE INDEX IF NOT EXISTS uq_mv_doctor_workload_pk
    ON mv_doctor_workload (doctor_id);


