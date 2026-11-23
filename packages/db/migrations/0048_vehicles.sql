-- Staff vehicles & maintenance (Admin → Vehicles, portal → Vehicles).
-- Registrations (by staff in the portal or by HR), inspections (scheduled one
-- at a time, or staged for every active vehicle in a mass inspection
-- exercise: staff upload road-worthiness and insurance proof, an inspector
-- verifies them and gives the verdict) and campus vehicle passes (personal,
-- for staff; commercial, sold to buyers).
CREATE TABLE IF NOT EXISTS hrms_vehicles (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  vehicle_type VARCHAR(20) NOT NULL,
  make VARCHAR(80) NOT NULL,
  model VARCHAR(80) NULL,
  plate_no VARCHAR(30) NOT NULL,
  engine_capacity VARCHAR(30) NULL,
  chassis_no VARCHAR(60) NULL,
  color VARCHAR(40) NULL,
  registration_date DATE NULL,
  description TEXT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'INACTIVE',
  owner_name VARCHAR(160) NULL,
  owner_staff_no INT NULL,
  application_date DATE NULL,
  source VARCHAR(10) NOT NULL DEFAULT 'ADMIN',
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vehicle_plate (plate_no),
  KEY ix_vehicle_owner (owner_staff_no),
  KEY ix_vehicle_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hrms_inspection_exercises (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(160) NOT NULL,
  docs_due DATE NULL,
  inspection_date DATE NULL,
  notes TEXT NULL,
  staged INT NOT NULL DEFAULT 0,
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hrms_vehicle_inspections (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  vehicle_id INT UNSIGNED NOT NULL,
  exercise_id INT UNSIGNED NULL,
  scheduled_date DATE NULL,
  docs_due DATE NULL,
  roadworthy_doc VARCHAR(600) NULL,
  insurance_doc VARCHAR(600) NULL,
  docs_submitted_at DATETIME NULL,
  docs_status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
  pass_no VARCHAR(40) NULL,
  inspected_at DATETIME NULL,
  inspected_by VARCHAR(160) NULL,
  inspector_user_id INT NULL,
  remarks TEXT NULL,
  verdict VARCHAR(10) NOT NULL DEFAULT 'PENDING',
  status VARCHAR(16) NOT NULL DEFAULT 'STAGED',
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_inspection_vehicle (vehicle_id),
  KEY ix_inspection_exercise (exercise_id),
  KEY ix_inspection_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hrms_vehicle_passes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  pass_no VARCHAR(40) NOT NULL,
  category VARCHAR(12) NOT NULL,
  vehicle_id INT UNSIGNED NULL,
  staff_no INT NULL,
  buyer_name VARCHAR(160) NULL,
  buyer_phone VARCHAR(30) NULL,
  buyer_org VARCHAR(160) NULL,
  plate_no VARCHAR(30) NULL,
  amount DECIMAL(10, 2) NULL,
  issued_at DATE NOT NULL,
  valid_until DATE NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
  remarks TEXT NULL,
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vehicle_pass (pass_no),
  KEY ix_pass_vehicle (vehicle_id),
  KEY ix_pass_staff (staff_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
