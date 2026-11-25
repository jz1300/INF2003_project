-- Data consistency checks (HTA 1.4: "validate the dataset").
-- Loaded straight after the seed files (db/load-order.txt), so `npm run db:reset` and Docker
-- stop with a clear message if the seed data breaks a rule. Run it at any time with:
--     SELECT * FROM data_consistency();
-- Every row should show 0 problems.

CREATE OR REPLACE FUNCTION data_consistency()
RETURNS TABLE (rule TEXT, problems BIGINT)
LANGUAGE sql STABLE AS $$
  -- Beds and stays
  SELECT 'A bed has at most one admitted patient',
         count(*) FROM (SELECT bed_id FROM admissions WHERE admission_status = 'Admitted' AND bed_id IS NOT NULL
                        GROUP BY bed_id HAVING count(*) > 1) x
  UNION ALL
  SELECT 'A patient has at most one current stay',
         count(*) FROM (SELECT nric FROM admissions WHERE admission_status = 'Admitted'
                        GROUP BY nric HAVING count(*) > 1) x
  UNION ALL
  SELECT 'A patient''s stays do not overlap',
         count(*) FROM admissions a JOIN admissions b
           ON a.nric = b.nric AND a.admission_id < b.admission_id
          AND a.admission_status IN ('Admitted', 'Discharged') AND b.admission_status IN ('Admitted', 'Discharged')
          AND tsrange(a.datetime_in, COALESCE(a.datetime_out, 'infinity')) && tsrange(b.datetime_in, COALESCE(b.datetime_out, 'infinity'))
  UNION ALL
  SELECT 'Bed status matches the admissions (Occupied <=> someone admitted)',
         count(*) FROM beds b
          WHERE (b.occupancy_status = 'Occupied')
             <> EXISTS (SELECT 1 FROM admissions a WHERE a.bed_id = b.bed_id AND a.admission_status = 'Admitted')
  UNION ALL
  SELECT 'A ward has no more admitted patients than its capacity',
         count(*) FROM (SELECT w.ward_id FROM wards w JOIN beds b ON b.ward_id = w.ward_id
                          JOIN admissions a ON a.bed_id = b.bed_id AND a.admission_status = 'Admitted'
                        GROUP BY w.ward_id, w.bed_capacity HAVING count(*) > w.bed_capacity) x
  UNION ALL
  -- Billing
  SELECT 'An invoice belongs to an admitted or discharged stay',
         count(*) FROM invoices i JOIN admissions a ON a.admission_id = i.admission_id
          WHERE a.admission_status NOT IN ('Admitted', 'Discharged')
  UNION ALL
  SELECT 'Operation charges belong to the invoice''s patient and are completed',
         count(*) FROM invoiceoperations io
          JOIN invoices i ON i.invoice_id = io.invoice_id JOIN admissions a ON a.admission_id = i.admission_id
          JOIN operations o ON o.operation_id = io.operation_id
          WHERE o.nric <> a.nric OR o.operation_status <> 'Completed'
  UNION ALL
  SELECT 'Prescription charges belong to the invoice''s patient',
         count(*) FROM invoiceprescriptions ip
          JOIN invoices i ON i.invoice_id = ip.invoice_id JOIN admissions a ON a.admission_id = i.admission_id
          JOIN prescriptions p ON p.prescription_id = ip.prescription_id
          WHERE p.nric <> a.nric
  UNION ALL
  SELECT 'Bed charges are for the stay''s own bed',
         count(*) FROM invoicebeds ib
          JOIN invoices i ON i.invoice_id = ib.invoice_id JOIN admissions a ON a.admission_id = i.admission_id
          WHERE ib.bed_id IS DISTINCT FROM a.bed_id
  UNION ALL
  SELECT 'An operation is billed at most once',
         count(*) FROM (SELECT operation_id FROM invoiceoperations GROUP BY operation_id HAVING count(*) > 1) x
  UNION ALL
  SELECT 'A prescription is billed at most once',
         count(*) FROM (SELECT prescription_id FROM invoiceprescriptions GROUP BY prescription_id HAVING count(*) > 1) x
  UNION ALL
  -- Staff (db/staff.sql, HTA 2.4)
  SELECT 'Resigned staff are not assigned to a ward',
         (SELECT count(*) FROM doctorwards dw JOIN doctors d ON d.doctor_id = dw.doctor_id WHERE d.resigned_on IS NOT NULL)
       + (SELECT count(*) FROM nurses WHERE resigned_on IS NOT NULL AND ward_id IS NOT NULL)
$$;

-- Fail the load if any rule is broken, naming the rules and how many rows break each.
DO $$
DECLARE
  broken TEXT;
BEGIN
  SELECT string_agg(rule || ': ' || problems, E'\n  ') INTO broken FROM data_consistency() WHERE problems > 0;
  IF broken IS NOT NULL THEN
    RAISE EXCEPTION E'Seed data breaks these rules:\n  %', broken;
  END IF;
END $$;
