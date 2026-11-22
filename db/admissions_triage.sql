-- Run once on a database created with the pre-triage schema.
BEGIN;

ALTER TABLE Admissions
  ALTER COLUMN datetime_in DROP NOT NULL,
  DROP CONSTRAINT admissions_admission_status_check,
  ADD COLUMN reported_condition TEXT,
  ADD COLUMN assessed_condition TEXT,
  ADD COLUMN urgency VARCHAR(8) CHECK (urgency IN ('low','medium','high','critical')),
  ADD COLUMN nurse_id INT REFERENCES Nurses(nurse_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD COLUMN assessed_at TIMESTAMPTZ,
  ADD CONSTRAINT admissions_admission_status_check
    CHECK (admission_status IN ('Triage','Pending','Admitted','Discharged','Closed')),
  ADD CONSTRAINT chk_adm_assessment CHECK (
    (assessed_at IS NULL AND reported_condition IS NULL AND assessed_condition IS NULL
      AND urgency IS NULL AND nurse_id IS NULL)
    OR (assessed_at IS NOT NULL AND reported_condition IS NOT NULL AND assessed_condition IS NOT NULL
      AND urgency IS NOT NULL AND nurse_id IS NOT NULL)
  ),
  ADD CONSTRAINT chk_adm_visit_status CHECK (
    (admission_status IN ('Admitted','Discharged') AND datetime_in IS NOT NULL)
    OR (admission_status = 'Pending' AND assessed_at IS NULL AND datetime_in IS NOT NULL)
    OR (admission_status IN ('Triage','Pending','Closed') AND assessed_at IS NOT NULL
      AND bed_id IS NULL AND datetime_in IS NULL AND datetime_out IS NULL)
  );

CREATE UNIQUE INDEX triage
  ON Admissions (nric)
  WHERE assessed_at IS NOT NULL AND admission_status IN ('Triage','Pending');

COMMIT;
