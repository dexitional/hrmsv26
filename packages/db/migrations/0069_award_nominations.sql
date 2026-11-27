-- Staff Reward and Recognition nominations, on the Directorate of HR's form
-- (files/forms, "Staff Reward and Recognition Nomination Form"). The nominee's
-- and nominator's particulars are a copy as at the nomination, as on paper.
--   status  SUBMITTED → SHORTLISTED → AWARDED | NOT_SELECTED; or WITHDRAWN (by the nominator)
-- One nomination per nominator, nominee, area and year.
CREATE TABLE IF NOT EXISTS hrms_award_nominations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  year SMALLINT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'SUBMITTED',
  nominee_staff_no INT NOT NULL,
  nominee_name VARCHAR(200) NOT NULL,
  nominee_rank VARCHAR(200) NULL,
  nominee_unit VARCHAR(255) NULL,
  nominee_phone VARCHAR(60) NULL,
  nominee_email VARCHAR(150) NULL,
  nominator_staff_no INT NOT NULL,
  nominator_name VARCHAR(200) NOT NULL,
  nominator_rank VARCHAR(200) NULL,
  nominator_unit VARCHAR(255) NULL,
  nominator_phone VARCHAR(60) NULL,
  nominator_email VARCHAR(150) NULL,
  area_id INT UNSIGNED NULL,
  area_title VARCHAR(150) NOT NULL,
  justification MEDIUMTEXT NOT NULL,
  attachments TEXT NULL COMMENT 'JSON [{title, file}]',
  consent_at DATETIME NOT NULL,
  hr_remark TEXT NULL,
  award_title VARCHAR(200) NULL,
  awarded_on DATE NULL,
  decided_by INT NULL COMMENT 'hrms_users.id',
  decided_at DATETIME NULL,
  withdrawn_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_nomination (year, nominator_staff_no, nominee_staff_no, area_title),
  KEY ix_nomination_nominee (nominee_staff_no, year),
  KEY ix_nomination_nominator (nominator_staff_no),
  KEY ix_nomination_list (year, status, area_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
