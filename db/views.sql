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


