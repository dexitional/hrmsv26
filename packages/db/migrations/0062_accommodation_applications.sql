-- Applications for University accommodation (bungalows and flats) on the
-- University's forms for Senior Members (SM) and Senior Staff (SS). Staff apply
-- in the portal (Forms → Accommodation); HR assesses and decides in the admin.
--   status          SUBMITTED → UNDER_REVIEW → ALLOCATED | NOT_ALLOCATED; or WITHDRAWN
--   present_type    OFF_CAMPUS | ON_CAMPUS | TEMPORARY (SM), UNIVERSITY | JUNIOR_STAFF (SS), NONE
--   preferences     the bungalows/flats in order of preference, as a JSON array
--   claimed_points  the points the form's rules gave when the staff member applied (JSON)
--   assessed_points HR's checked points (JSON); the total ranks the applications
-- The particulars (name, designation, unit, appointment date) are a copy as at
-- the application, as on the paper form.
CREATE TABLE IF NOT EXISTS hrms_accommodation_applications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_no INT NOT NULL,
  category VARCHAR(2) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'SUBMITTED',
  full_name VARCHAR(200) NOT NULL,
  designation VARCHAR(200) NULL,
  unit_name VARCHAR(255) NULL,
  phone VARCHAR(60) NULL,
  appoint_date DATE NULL,
  status_rank VARCHAR(80) NULL,
  present_type VARCHAR(16) NOT NULL DEFAULT 'NONE',
  present_house VARCHAR(120) NULL,
  occupied_since DATE NULL,
  study_from DATE NULL,
  study_to DATE NULL,
  married TINYINT NOT NULL DEFAULT 0,
  spouse_staff_no INT NULL,
  spouse_name VARCHAR(200) NULL,
  children TINYINT UNSIGNED NOT NULL DEFAULT 0,
  duty_post VARCHAR(10) NULL,
  duty_since DATE NULL,
  preferences TEXT NOT NULL,
  claimed_points TEXT NOT NULL,
  claimed_total INT NOT NULL DEFAULT 0,
  assessed_points TEXT NULL,
  assessed_total INT NULL,
  allocated_house VARCHAR(120) NULL,
  hr_remark TEXT NULL,
  assessed_by INT NULL COMMENT 'hrms_users.id',
  assessed_at DATETIME NULL,
  signed_name VARCHAR(200) NOT NULL,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  withdrawn_at DATETIME NULL,
  updated_at TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_accommodation_staff (staff_no, status),
  KEY ix_accommodation_list (category, status, applied_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
