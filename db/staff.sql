-- HTA 2.4: resigned staff.
-- Staff who leave are kept, because past appointments, operations, prescriptions and triage visits
-- still point at them, but they are marked with the date they left (resigned_on; NULL = still working).
-- Loaded after the seed files (db/load-order.txt). Safe to run again on an existing database.

ALTER TABLE doctors ADD COLUMN IF NOT EXISTS resigned_on DATE;
ALTER TABLE nurses  ADD COLUMN IF NOT EXISTS resigned_on DATE;

-- 1. Marking someone resigned takes them off their wards.
CREATE OR REPLACE FUNCTION fn_staff_resigned() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.resigned_on IS NOT NULL AND OLD.resigned_on IS NULL THEN
    IF TG_TABLE_NAME = 'doctors' THEN
      DELETE FROM doctorwards WHERE doctor_id = NEW.doctor_id;
    ELSE
      NEW.ward_id := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_doctor_resigned
  BEFORE UPDATE OF resigned_on ON doctors
  FOR EACH ROW EXECUTE FUNCTION fn_staff_resigned();

CREATE OR REPLACE TRIGGER trg_nurse_resigned
  BEFORE UPDATE OF resigned_on ON nurses
  FOR EACH ROW EXECUTE FUNCTION fn_staff_resigned();

-- 2. Resigned staff get no new work. Existing rows stay editable (e.g. cancelling an appointment),
--    so the checks run on INSERT and when the doctor/nurse of a row is changed.
--    check_violation (23514) makes the API answer 400 with this message.
CREATE OR REPLACE FUNCTION fn_require_active_doctor() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.doctor_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM doctors WHERE doctor_id = NEW.doctor_id AND resigned_on IS NOT NULL) THEN
    RAISE EXCEPTION 'Doctor % has resigned and cannot be given new work', NEW.doctor_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_require_active_nurse() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.nurse_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM nurses WHERE nurse_id = NEW.nurse_id AND resigned_on IS NOT NULL) THEN
    RAISE EXCEPTION 'Nurse % has resigned and cannot be given new work', NEW.nurse_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_appointment_active_doctor
  BEFORE INSERT OR UPDATE OF doctor_id ON appointments
  FOR EACH ROW EXECUTE FUNCTION fn_require_active_doctor();
CREATE OR REPLACE TRIGGER trg_operation_active_doctor
  BEFORE INSERT OR UPDATE OF doctor_id ON operations
  FOR EACH ROW EXECUTE FUNCTION fn_require_active_doctor();
CREATE OR REPLACE TRIGGER trg_prescription_active_doctor
  BEFORE INSERT OR UPDATE OF doctor_id ON prescriptions
  FOR EACH ROW EXECUTE FUNCTION fn_require_active_doctor();
CREATE OR REPLACE TRIGGER trg_doctorward_active_doctor
  BEFORE INSERT OR UPDATE OF doctor_id ON doctorwards
  FOR EACH ROW EXECUTE FUNCTION fn_require_active_doctor();
CREATE OR REPLACE TRIGGER trg_patientnurse_active_nurse
  BEFORE INSERT OR UPDATE OF nurse_id ON patientnurses
  FOR EACH ROW EXECUTE FUNCTION fn_require_active_nurse();
CREATE OR REPLACE TRIGGER trg_admission_active_nurse      -- the triage nurse on a visit
  BEFORE INSERT OR UPDATE OF nurse_id ON admissions
  FOR EACH ROW EXECUTE FUNCTION fn_require_active_nurse();

-- 3. A resigned nurse can't be put back on a ward without being reinstated first.
CREATE OR REPLACE FUNCTION fn_nurse_ward_active() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.ward_id IS NOT NULL AND NEW.resigned_on IS NOT NULL THEN
    RAISE EXCEPTION 'Nurse % has resigned: reinstate them before assigning a ward', NEW.nurse_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_nurse_ward_active
  BEFORE INSERT OR UPDATE OF ward_id ON nurses
  FOR EACH ROW EXECUTE FUNCTION fn_nurse_ward_active();
