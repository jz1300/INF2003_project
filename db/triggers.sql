
BEGIN;

-- Keep beds.occupancy_status in sync with admissions.

CREATE OR REPLACE FUNCTION fn_sync_bed_from_admission() RETURNS TRIGGER AS $$
DECLARE
  old_occ BOOLEAN := (TG_OP <> 'INSERT'
                       AND OLD.admission_status='Admitted'
                       AND OLD.bed_id IS NOT NULL);
  new_occ BOOLEAN := (TG_OP <> 'DELETE'
                       AND NEW.admission_status='Admitted'
                       AND NEW.bed_id IS NOT NULL);
BEGIN
  -- Check again after locking the bed in case another discharge just completed.
  IF old_occ AND (TG_OP='DELETE' OR NOT new_occ OR NEW.bed_id IS DISTINCT FROM OLD.bed_id) THEN
    PERFORM 1 FROM beds WHERE bed_id = OLD.bed_id FOR UPDATE;
    UPDATE beds SET occupancy_status='Available'
    WHERE bed_id = OLD.bed_id AND occupancy_status='Occupied'
      AND NOT EXISTS (
        SELECT 1 FROM admissions WHERE bed_id = OLD.bed_id AND admission_status='Admitted'
      );
  END IF;
  -- occupy the new bed
  IF new_occ AND (TG_OP='INSERT' OR NOT old_occ OR NEW.bed_id IS DISTINCT FROM OLD.bed_id) THEN
    UPDATE beds SET occupancy_status='Occupied' WHERE bed_id = NEW.bed_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_admissions_bed_status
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

CREATE OR REPLACE TRIGGER trg_admission_discharge_time
BEFORE INSERT OR UPDATE ON admissions
FOR EACH ROW EXECUTE FUNCTION fn_admission_discharge_time();



-- Check availability and ward capacity when assigning an inpatient bed.
CREATE OR REPLACE FUNCTION fn_admission_ward_capacity() RETURNS TRIGGER AS $$
DECLARE
  ward_of_bed  INT;
  bed_status   VARCHAR(11);
  capacity     INT;
  current_cnt  INT;
BEGIN
  IF NEW.admission_status <> 'Admitted' OR NEW.bed_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.admission_status = 'Admitted' AND OLD.bed_id = NEW.bed_id THEN
    RETURN NEW;
  END IF;

  SELECT ward_id, occupancy_status INTO ward_of_bed, bed_status
  FROM beds WHERE bed_id = NEW.bed_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NEW; -- The foreign key reports an unknown bed.
  END IF;

  IF bed_status <> 'Available' OR EXISTS (
    SELECT 1 FROM admissions WHERE bed_id = NEW.bed_id AND admission_status = 'Admitted'
  ) THEN
    RAISE EXCEPTION 'Bed % is not available', NEW.bed_id
      USING ERRCODE = 'check_violation';
  END IF;

  -- Serialize assignments to different beds in the same ward.
  SELECT bed_capacity INTO capacity
  FROM wards WHERE ward_id = ward_of_bed FOR NO KEY UPDATE;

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

CREATE OR REPLACE TRIGGER trg_admission_ward_capacity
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

DROP TRIGGER IF EXISTS trg_invoiceappointment_patient ON invoiceappointment;
CREATE CONSTRAINT TRIGGER trg_invoiceappointment_patient
AFTER INSERT OR UPDATE ON invoiceappointment
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_validate_invoice_appointment_patient();

DROP TRIGGER IF EXISTS trg_invoice_patient ON invoices;
CREATE CONSTRAINT TRIGGER trg_invoice_patient
AFTER UPDATE OF admission_id ON invoices
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_validate_invoice_appointment_patient();

DROP TRIGGER IF EXISTS trg_admission_invoiceappointment_patient ON admissions;
CREATE CONSTRAINT TRIGGER trg_admission_invoiceappointment_patient
AFTER UPDATE OF nric ON admissions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_validate_invoice_appointment_patient();

DROP TRIGGER IF EXISTS trg_appointment_invoice_patient ON appointments;
CREATE CONSTRAINT TRIGGER trg_appointment_invoice_patient
AFTER UPDATE OF nric ON appointments
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_validate_invoice_appointment_patient();

COMMIT;
