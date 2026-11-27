-- HTA 4.2: complex queries for the demo (aggregate, nested and window-function queries).
-- Each query starts with a "-- @name:" line and a "-- @about:" line. The API serves them read-only at
--   GET /api/reports            (the list)       GET /api/reports/:name   (run one)
-- and docs/COMPLEX_QUERIES.md shows each one with its output on the seed data.
-- Run them all by hand with:  psql -d INF2003_project -f db/complex_queries.sql

-- @name: ward_occupancy
-- @about: Occupancy rate per ward, ranked, next to the average for its ward class (aggregate + RANK + AVG OVER PARTITION)
SELECT w.ward_id,
       w.ward_class,
       w.bed_capacity,
       count(a.admission_id)                                                      AS admitted,
       round(100.0 * count(a.admission_id) / NULLIF(w.bed_capacity, 0), 1)       AS occupancy_pct,
       round(avg(100.0 * count(a.admission_id) / NULLIF(w.bed_capacity, 0))
             OVER (PARTITION BY w.ward_class), 1)                                AS class_avg_pct,
       RANK() OVER (ORDER BY count(a.admission_id)::numeric / NULLIF(w.bed_capacity, 0) DESC) AS busiest_rank
FROM wards w
LEFT JOIN beds b       ON b.ward_id = w.ward_id
LEFT JOIN admissions a ON a.bed_id = b.bed_id AND a.admission_status = 'Admitted'
GROUP BY w.ward_id, w.ward_class, w.bed_capacity
ORDER BY busiest_rank, w.ward_id;

-- @name: doctor_weekly_workload
-- @about: Each doctor's hours per week (30-minute appointments + operation time), ranked within the week (CTE + UNION + FILTER + RANK)
WITH work AS (
  SELECT doctor_id, date_trunc('week', scheduled_time)::date AS week, 'appointment' AS kind, 0.5 AS hours
  FROM appointments WHERE appointment_status IN ('Scheduled', 'Completed')
  UNION ALL
  SELECT doctor_id, date_trunc('week', scheduled_start)::date, 'operation',
         extract(epoch FROM scheduled_end - scheduled_start) / 3600
  FROM operations WHERE operation_status <> 'Cancelled'
)
SELECT w.week,
       d.doctor_name,
       d.department,
       count(*) FILTER (WHERE w.kind = 'appointment')               AS appointments,
       count(*) FILTER (WHERE w.kind = 'operation')                 AS operations,
       round(sum(w.hours)::numeric, 1)                              AS hours,
       RANK() OVER (PARTITION BY w.week ORDER BY sum(w.hours) DESC) AS rank_in_week
FROM work w
JOIN doctors d ON d.doctor_id = w.doctor_id
WHERE w.week >= date_trunc('week', DATE '2026-11-26') - interval '3 weeks'
  AND w.week <= date_trunc('week', DATE '2026-11-26') + interval '4 weeks'
GROUP BY w.week, d.doctor_id, d.doctor_name, d.department
ORDER BY w.week, rank_in_week, d.doctor_name;

-- @name: top_procedures_by_revenue
-- @about: Completed procedures by revenue, with their share of all procedure revenue and what is billed so far (aggregate + DENSE_RANK + SUM OVER ())
SELECT o.procedure_name,
       count(*)                                                       AS performed,
       sum(o.cost)                                                    AS revenue,
       round(100 * sum(o.cost) / sum(sum(o.cost)) OVER (), 1)         AS share_pct,
       count(io.operation_id)                                         AS billed,
       COALESCE(sum(io.cost), 0)                                      AS billed_amount,
       DENSE_RANK() OVER (ORDER BY sum(o.cost) DESC)                  AS revenue_rank
FROM operations o
LEFT JOIN invoiceoperations io ON io.operation_id = o.operation_id
WHERE o.operation_status = 'Completed'
GROUP BY o.procedure_name
ORDER BY revenue_rank, o.procedure_name;

-- @name: balance_above_average
-- @about: Patients who owe more than the average outstanding balance of patients who owe anything (nested subqueries)
SELECT pb.nric,
       pb.full_name,
       pb.open_invoices,
       pb.billed,
       pb.paid,
       pb.outstanding,
       round((SELECT avg(outstanding) FROM v_patient_balances WHERE outstanding > 0), 2) AS average_outstanding,
       round(pb.outstanding - (SELECT avg(outstanding) FROM v_patient_balances WHERE outstanding > 0), 2) AS above_average_by
FROM v_patient_balances pb
WHERE pb.outstanding > (SELECT avg(outstanding) FROM v_patient_balances WHERE outstanding > 0)
ORDER BY pb.outstanding DESC;

-- @name: length_of_stay_by_class
-- @about: Average length of stay per ward class against the hospital-wide average (aggregate + window over the groups)
SELECT w.ward_class,
       count(*)                                                                    AS stays,
       round(avg(extract(epoch FROM a.datetime_out - a.datetime_in) / 86400)::numeric, 1) AS avg_days,
       round((sum(sum(extract(epoch FROM a.datetime_out - a.datetime_in) / 86400)) OVER ()
              / sum(count(*)) OVER ())::numeric, 1)                                AS hospital_avg_days,
       max(round((extract(epoch FROM a.datetime_out - a.datetime_in) / 86400)::numeric, 1)) AS longest_days
FROM admissions a
JOIN beds  b ON b.bed_id = a.bed_id
JOIN wards w ON w.ward_id = b.ward_id
WHERE a.admission_status = 'Discharged' AND a.datetime_out IS NOT NULL
GROUP BY w.ward_class
ORDER BY avg_days DESC;

-- @name: monthly_billing_trend
-- @about: Amount billed per discharge month with a running total and the change from the month before (aggregate + SUM OVER ORDER BY + LAG)
SELECT to_char(date_trunc('month', COALESCE(a.datetime_out, a.datetime_in)), 'YYYY-MM') AS month,
       count(*)                                                        AS invoices,
       sum(ib.total_amount)                                            AS billed,
       sum(ib.amount_paid)                                             AS paid,
       sum(sum(ib.total_amount)) OVER (ORDER BY date_trunc('month', COALESCE(a.datetime_out, a.datetime_in))) AS running_billed,
       sum(ib.total_amount) - LAG(sum(ib.total_amount)) OVER (ORDER BY date_trunc('month', COALESCE(a.datetime_out, a.datetime_in))) AS change_from_last_month
FROM v_invoice_balances ib
JOIN admissions a ON a.admission_id = ib.admission_id
GROUP BY date_trunc('month', COALESCE(a.datetime_out, a.datetime_in))
ORDER BY month;

-- @name: no_show_rate_by_doctor
-- @about: Each doctor's no-show rate, the average for their department (correlated subquery) and their quartile (FILTER + NTILE)
WITH rates AS (
  SELECT d.doctor_id, d.doctor_name, d.department,
         count(*)                                                    AS past_appointments,
         count(*) FILTER (WHERE ap.appointment_status = 'No-show')   AS no_shows,
         round(100.0 * count(*) FILTER (WHERE ap.appointment_status = 'No-show') / count(*), 1) AS no_show_pct
  FROM doctors d
  JOIN appointments ap ON ap.doctor_id = d.doctor_id
  WHERE ap.appointment_status IN ('Completed', 'No-show')
  GROUP BY d.doctor_id, d.doctor_name, d.department
)
SELECT r.doctor_name,
       r.department,
       r.past_appointments,
       r.no_shows,
       r.no_show_pct,
       (SELECT round(avg(r2.no_show_pct), 1) FROM rates r2 WHERE r2.department = r.department) AS department_avg_pct,
       NTILE(4) OVER (ORDER BY r.no_show_pct DESC)                                        AS quartile
FROM rates r
ORDER BY r.no_show_pct DESC, r.doctor_name;

-- @name: patient_visit_gaps
-- @about: For patients with more than one hospital stay, the gap since their previous stay and their stay number (LAG + ROW_NUMBER)
WITH stays AS (
  SELECT a.nric, p.full_name, a.admission_id, a.datetime_in, a.datetime_out, a.admission_status,
         ROW_NUMBER() OVER (PARTITION BY a.nric ORDER BY a.datetime_in) AS stay_no,
         LAG(a.datetime_out) OVER (PARTITION BY a.nric ORDER BY a.datetime_in) AS previous_out,
         count(*) OVER (PARTITION BY a.nric) AS stays
  FROM admissions a
  JOIN patients p ON p.nric = a.nric
  WHERE a.admission_status IN ('Admitted', 'Discharged')
)
SELECT nric, full_name, stay_no, stays, admission_id, admission_status,
       datetime_in, previous_out,
       round((extract(epoch FROM datetime_in - previous_out) / 86400)::numeric, 1) AS days_since_previous
FROM stays
WHERE stays > 1
ORDER BY nric, stay_no;
