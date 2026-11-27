BEGIN;

-- Legacy seed data includes shared beds. The admission trigger prevents new conflicts.
CREATE INDEX IF NOT EXISTS idx_admissions_active_bed
  ON admissions (bed_id)
  WHERE admission_status = 'Admitted' AND bed_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_admissions_nric
  ON admissions (nric);

CREATE INDEX IF NOT EXISTS idx_appointments_scheduled_time
  ON appointments (scheduled_time);

-- Appointments store one timestamp. Compare the recorded slots directly.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'appointments'::regclass AND conname = 'appointments_doctor_slot_exclusion'
  ) THEN
    ALTER TABLE appointments
      ADD CONSTRAINT appointments_doctor_slot_exclusion
      EXCLUDE USING btree (doctor_id WITH =, scheduled_time WITH =)
      WHERE (appointment_status = 'Scheduled');
  END IF;
END;
$$;

-- HTA 2.7: an operation or a prescription is billed at most once, on any invoice.
-- (A bed is billed again on each new stay, so invoicebeds has no such rule.)
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoiceoperations_operation ON invoiceoperations (operation_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoiceprescriptions_prescription ON invoiceprescriptions (prescription_id);

-- HTA 2.5: no clashes in the operating schedule. Two operations that aren't cancelled can't overlap in time
-- in the same room, or for the same surgeon. tsrange(start, end) is half-open, so one can start when another ends.
-- btree_gist lets a GiST exclusion constraint compare plain columns (room, doctor) with "=".
CREATE EXTENSION IF NOT EXISTS btree_gist;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'operations_room_clash') THEN
    ALTER TABLE operations ADD CONSTRAINT operations_room_clash
      EXCLUDE USING gist (operating_room WITH =, tsrange(scheduled_start, scheduled_end) WITH &&)
      WHERE (operation_status <> 'Cancelled');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'operations_surgeon_clash') THEN
    ALTER TABLE operations ADD CONSTRAINT operations_surgeon_clash
      EXCLUDE USING gist (doctor_id WITH =, tsrange(scheduled_start, scheduled_end) WITH &&)
      WHERE (operation_status <> 'Cancelled');
  END IF;
END;
$$;

-- The operating schedule is read by day and by room or surgeon.
CREATE INDEX IF NOT EXISTS idx_operations_start ON operations (scheduled_start);

-- HTA 4.2: Trigram indexes: fast '%text%' and typo-tolerant search
-- Switches on the pg_trgm extension 
CREATE EXTENSION IF NOT EXISTS pg_trgm;
-- Create a trigram index on the patients.name column for fast search
CREATE INDEX IF NOT EXISTS idx_patients_name_trgm ON patients USING gin (full_name gin_trgm_ops);
-- Create a trigram index on the patients.nric column for fast search, indexed nric as text to avoid type mismatch issues from whitespace from schema.sql 
CREATE INDEX IF NOT EXISTS idx_patients_nric_trgm ON patients USING gin ((nric::text) gin_trgm_ops);

COMMIT;
