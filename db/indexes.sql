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

COMMIT;
