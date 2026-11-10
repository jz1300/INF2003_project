-- Prevent double occupancy of a bed
CREATE UNIQUE INDEX uq_bed_single_occupancy
  ON admissions (bed_id)
  WHERE admission_status = 'Admitted' AND bed_id IS NOT NULL;