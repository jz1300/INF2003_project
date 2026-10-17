-- ============================================================
-- INF2003 ERD  ->  MariaDB schema  (all table names plural)
-- Corrected: unique FK constraint names, complete DROP list,
--            InvoiceBeds FK now references Beds(bed_id).
-- ============================================================
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS InvoiceOperations;
DROP TABLE IF EXISTS InvoicePrescriptions;
DROP TABLE IF EXISTS InvoiceBeds;
DROP TABLE IF EXISTS PatientNurses;
DROP TABLE IF EXISTS DoctorWards;
DROP TABLE IF EXISTS Prescriptions;
DROP TABLE IF EXISTS Invoices;
DROP TABLE IF EXISTS `Operations`;
DROP TABLE IF EXISTS Appointments;
DROP TABLE IF EXISTS Admissions;
DROP TABLE IF EXISTS Nurses;
DROP TABLE IF EXISTS Doctors;
DROP TABLE IF EXISTS Beds;
DROP TABLE IF EXISTS Wards;
DROP TABLE IF EXISTS Patients;

SET FOREIGN_KEY_CHECKS = 1;

-- ------------------------------------------------------------
-- Strong entities
-- ------------------------------------------------------------
CREATE TABLE Patients (
  nric                     CHAR(9)      NOT NULL,
  full_name                VARCHAR(100) NOT NULL,
  dob                      DATE         NOT NULL,
  blood_type               ENUM('A+','A-','B+','B-','AB+','AB-','O+','O-') NULL,
  pre_existing_conditions  TEXT         NULL,
  PRIMARY KEY (nric)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE Wards (
  ward_id       INT AUTO_INCREMENT PRIMARY KEY,
  floor         INT          NOT NULL,
  unit          VARCHAR(20)  NOT NULL,
  ward_class    VARCHAR(30)  NOT NULL,
  bed_capacity  INT          NOT NULL,
  CONSTRAINT chk_ward_capacity CHECK (bed_capacity >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE Doctors (
  doctor_id    INT AUTO_INCREMENT PRIMARY KEY,
  doctor_name  VARCHAR(100) NOT NULL,
  department   VARCHAR(50)  NULL,
  contact      VARCHAR(20)  NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- Entities with 1:N dependencies
-- ------------------------------------------------------------
CREATE TABLE Beds (
  bed_id            INT AUTO_INCREMENT PRIMARY KEY,
  ward_id           INT NOT NULL,
  occupancy_status  ENUM('Available','Occupied','Maintenance')
                    NOT NULL DEFAULT 'Available',
  CONSTRAINT fk_bed_ward FOREIGN KEY (ward_id) REFERENCES Wards(ward_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE Nurses (
  nurse_id    INT AUTO_INCREMENT PRIMARY KEY,
  nurse_name  VARCHAR(100) NOT NULL,
  contact     VARCHAR(20)  NULL,
  ward_id     INT          NULL,
  CONSTRAINT fk_nurse_ward FOREIGN KEY (ward_id) REFERENCES Wards(ward_id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE Admissions (
  admission_id      INT AUTO_INCREMENT PRIMARY KEY,
  nric              CHAR(9)  NOT NULL,
  bed_id            INT      NULL,
  datetime_in       DATETIME NOT NULL,
  datetime_out      DATETIME NULL,
  admission_status  ENUM('Admitted','Discharged','Pending')
                    NOT NULL DEFAULT 'Admitted',
  CONSTRAINT fk_adm_patient FOREIGN KEY (nric) REFERENCES Patients(nric)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_adm_bed FOREIGN KEY (bed_id) REFERENCES Beds(bed_id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE Appointments (
  appointment_id      INT AUTO_INCREMENT PRIMARY KEY,
  nric                CHAR(9)  NOT NULL,
  doctor_id           INT      NOT NULL,
  scheduled_time      DATETIME NOT NULL,
  appointment_status  ENUM('Scheduled','Completed','Cancelled','No-show')
                      NOT NULL DEFAULT 'Scheduled',
  CONSTRAINT fk_appt_patient FOREIGN KEY (nric) REFERENCES Patients(nric)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_appt_doctor FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `Operations` (
  operation_id      INT AUTO_INCREMENT PRIMARY KEY,
  nric              CHAR(9)  NOT NULL,
  doctor_id         INT      NOT NULL,
  procedure_name    VARCHAR(100) NOT NULL,
  operating_room    VARCHAR(20)  NULL,
  operation_status  ENUM('Scheduled','In Progress','Completed','Cancelled')
                    NOT NULL DEFAULT 'Scheduled',
  CONSTRAINT fk_op_patient FOREIGN KEY (nric) REFERENCES Patients(nric)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_op_doctor FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE Invoices (
  invoice_id         INT AUTO_INCREMENT PRIMARY KEY,
  admission_id       INT NULL,
  payment_status     ENUM('Unpaid','Partial','Paid') NOT NULL DEFAULT 'Unpaid',
  CONSTRAINT fk_inv_admission FOREIGN KEY (admission_id)
    REFERENCES Admissions(admission_id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE Prescriptions (
  prescription_id  INT AUTO_INCREMENT PRIMARY KEY,
  nric             CHAR(9)  NOT NULL,
  doctor_id        INT      NOT NULL,
  medication       VARCHAR(100) NOT NULL,
  
  CONSTRAINT fk_rx_patient FOREIGN KEY (nric) REFERENCES Patients(nric)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_rx_doctor FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ------------------------------------------------------------
-- M:N relationship tables
-- ------------------------------------------------------------
CREATE TABLE InvoiceOperations (
  invoice_id    INT NOT NULL,
  operation_id  INT NOT NULL,
  cost          DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (invoice_id, operation_id),
  CONSTRAINT fk_io_invoice FOREIGN KEY (invoice_id)
    REFERENCES Invoices(invoice_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_io_operation FOREIGN KEY (operation_id)
    REFERENCES `Operations`(operation_id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE InvoicePrescriptions (
  invoice_id       INT NOT NULL,
  prescription_id  INT NOT NULL,
  cost          DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (invoice_id, prescription_id),
  CONSTRAINT fk_ip_invoice FOREIGN KEY (invoice_id)
    REFERENCES Invoices(invoice_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_ip_prescription FOREIGN KEY (prescription_id)
    REFERENCES Prescriptions(prescription_id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE InvoiceBeds (
  invoice_id  INT NOT NULL,
  bed_id      INT NOT NULL,
  cost          DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (invoice_id, bed_id),
  CONSTRAINT fk_ib_invoice FOREIGN KEY (invoice_id)
    REFERENCES Invoices(invoice_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_ib_bed FOREIGN KEY (bed_id)
    REFERENCES Beds(bed_id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE PatientNurses (
  nric      CHAR(9) NOT NULL,
  nurse_id  INT     NOT NULL,
  PRIMARY KEY (nric, nurse_id),
  CONSTRAINT fk_pn_patient FOREIGN KEY (nric) REFERENCES Patients(nric)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_pn_nurse FOREIGN KEY (nurse_id) REFERENCES Nurses(nurse_id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE DoctorWards (
  doctor_id  INT NOT NULL,
  ward_id    INT NOT NULL,
  PRIMARY KEY (doctor_id, ward_id),
  CONSTRAINT fk_dw_doctor FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_dw_ward FOREIGN KEY (ward_id) REFERENCES Wards(ward_id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;