
-- Keep beds.occupancy_status in sync with admissions

CREATE OR REPLACE FUNCTION fn_sync_bed_from_admission() RETURNS TRIGGER AS $$
DECLARE
  old_occ BOOLEAN := (TG_OP <> 'INSERT'
                       AND OLD.admission_status='Admitted'
                       AND OLD.bed_id IS NOT NULL);
  new_occ BOOLEAN := (TG_OP <> 'DELETE'
                       AND NEW.admission_status='Admitted'
                       AND NEW.bed_id IS NOT NULL);
BEGIN
  -- free the old bed if it changed / admission ended
  IF old_occ AND (TG_OP='DELETE' OR NOT new_occ OR NEW.bed_id <> OLD.bed_id) THEN
    UPDATE beds SET occupancy_status='Available'
    WHERE bed_id = OLD.bed_id AND occupancy_status='Occupied';
  END IF;
  -- occupy the new bed
  IF new_occ AND (TG_OP='INSERT' OR NOT old_occ OR NEW.bed_id <> OLD.bed_id) THEN
    UPDATE beds SET occupancy_status='Occupied' WHERE bed_id = NEW.bed_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_admissions_bed_status
AFTER INSERT OR UPDATE OR DELETE ON admissions
FOR EACH ROW EXECUTE FUNCTION fn_sync_bed_from_admission();



-- Auto-set datetime_out when discharged
CREATE OR REPLACE FUNCTION fn_admission_discharge_time() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.admission_status = 'Discharged' AND NEW.datetime_out IS NULL THEN
    NEW.datetime_out := CURRENT_TIMESTAMP;
  ELSIF NEW.admission_status = 'Admitted' THEN
    NEW.datetime_out := NULL;                       -- re-admitting: clear old time
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_admission_discharge_time
BEFORE INSERT OR UPDATE ON admissions
FOR EACH ROW EXECUTE FUNCTION fn_admission_discharge_time();



-- Enfore ward capacity
CREATE OR REPLACE FUNCTION fn_admission_ward_capacity() RETURNS TRIGGER AS $$
DECLARE
  ward_of_bed  INT;
  capacity     INT;
  current_cnt  INT;
BEGIN
  IF NEW.admission_status <> 'Admitted' OR NEW.bed_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT b.ward_id, w.bed_capacity INTO ward_of_bed, capacity
  FROM beds b JOIN wards w ON w.ward_id = b.ward_id
  WHERE b.bed_id = NEW.bed_id;

  SELECT COUNT(*) INTO current_cnt
  FROM admissions a JOIN beds b ON b.bed_id = a.bed_id
  WHERE b.ward_id = ward_of_bed
    AND a.admission_status = 'Admitted'
    AND a.admission_id <> COALESCE(NEW.admission_id, -1);

  IF current_cnt + 1 > capacity THEN
    RAISE EXCEPTION 'Ward % is at capacity (% beds)', ward_of_bed, capacity
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_admission_ward_capacity
BEFORE INSERT OR UPDATE OF bed_id, admission_status ON admissions
FOR EACH ROW EXECUTE FUNCTION fn_admission_ward_capacity();


-- Keep appointment invoice lines tied to the invoice admission's patient.
CREATE OR REPLACE FUNCTION fn_validate_invoice_appointment_patient() RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM invoiceappointment ia
    LEFT JOIN invoices i ON i.invoice_id = ia.invoice_id
    LEFT JOIN admissions a ON a.admission_id = i.admission_id
    JOIN appointments ap ON ap.appointment_id = ia.appointment_id
    WHERE i.admission_id IS NULL OR a.nric IS DISTINCT FROM ap.nric
  ) THEN
    RAISE EXCEPTION 'Invoice appointments must match the invoice admission patient'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_invoiceappointment_patient
AFTER INSERT OR UPDATE ON invoiceappointment
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_validate_invoice_appointment_patient();

CREATE CONSTRAINT TRIGGER trg_invoice_patient
AFTER UPDATE OF admission_id ON invoices
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_validate_invoice_appointment_patient();

CREATE CONSTRAINT TRIGGER trg_admission_invoiceappointment_patient
AFTER UPDATE OF nric ON admissions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_validate_invoice_appointment_patient();

CREATE CONSTRAINT TRIGGER trg_appointment_invoice_patient
AFTER UPDATE OF nric ON appointments
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_validate_invoice_appointment_patient();