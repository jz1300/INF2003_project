-- Checks for the INF2003 PostgreSQL setup. Safe to run: every change is rolled back.
\pset footer off

\echo '== 1. Row counts (expect 50 10 60 20 30 40 80 30 40 60)'
SELECT (SELECT count(*) FROM patients) patients, (SELECT count(*) FROM wards) wards,
       (SELECT count(*) FROM beds) beds, (SELECT count(*) FROM doctors) doctors,
       (SELECT count(*) FROM nurses) nurses, (SELECT count(*) FROM admissions) admissions,
       (SELECT count(*) FROM appointments) appointments, (SELECT count(*) FROM operations) operations,
       (SELECT count(*) FROM invoices) invoices, (SELECT count(*) FROM prescriptions) prescriptions;

\echo '== 2. Views'
SELECT count(*) AS currently_admitted FROM v_patient_current_admission;
SELECT ward_id, ward_class, total_beds, occupied, available, maintenance, free_capacity
  FROM v_ward_occupancy ORDER BY ward_id;
SELECT count(*) AS overdue_invoices FROM v_overdue_invoices;
SELECT * FROM mv_invoice_summary WHERE invoice_id = 3;
SELECT doctor_name, scheduled_appts, completed_appts, completed_ops
  FROM mv_doctor_workload ORDER BY completed_appts DESC, doctor_id LIMIT 3;
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_invoice_summary;
\echo 'materialized view refreshed OK'

\echo '== 3. Trigger: admitting fills the bed, discharging frees it and stamps the time'
BEGIN;
SELECT bed_id, occupancy_status AS before_admit FROM beds WHERE bed_id = 1;
INSERT INTO admissions (nric, bed_id, datetime_in, admission_status)
  VALUES ('S0781151F', 1, now(), 'Admitted');
SELECT bed_id, occupancy_status AS after_admit FROM beds WHERE bed_id = 1;
UPDATE admissions SET admission_status = 'Discharged' WHERE nric = 'S0781151F' AND bed_id = 1;
SELECT a.datetime_out IS NOT NULL AS discharge_time_set, b.occupancy_status AS after_discharge
  FROM admissions a JOIN beds b ON b.bed_id = a.bed_id WHERE a.nric = 'S0781151F' AND a.bed_id = 1;
ROLLBACK;

\echo '== 4. Trigger: ward capacity (ward 5 holds 5; it has 4 admitted)'
BEGIN;
INSERT INTO admissions (nric, bed_id, datetime_in, admission_status) VALUES ('S2457852P', 26, now(), 'Admitted');
\echo 'first admission into ward 5 accepted; the next one should be refused:'
INSERT INTO admissions (nric, bed_id, datetime_in, admission_status) VALUES ('S2718828O', 27, now(), 'Admitted');
ROLLBACK;

\echo '== 5. Why indexes.sql fails: beds with two Admitted patients in the seed data'
SELECT bed_id, count(*) AS admitted FROM admissions
  WHERE admission_status = 'Admitted' GROUP BY bed_id HAVING count(*) > 1 ORDER BY bed_id;
