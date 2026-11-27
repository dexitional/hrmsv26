-- The head/supervisor's Parts II and III of the senior and junior staff
-- promotion form: a general assessment of the applicant and the
-- recommendation. Confidential: the form is forwarded to the Director of HR
-- and never given back to the applicant, so the staff portal does not show it
-- to them (only to the head who wrote it, and to HR in the admin).
CREATE TABLE IF NOT EXISTS hrms_promotion_assessments (
  promotion_id INT NOT NULL,
  assessor_staff_no INT NOT NULL,
  assessor_name VARCHAR(200) NULL,
  strengths TEXT NOT NULL,
  weaknesses TEXT NOT NULL,
  job_knowledge TEXT NOT NULL,
  interpersonal TEXT NOT NULL,
  punctuality TEXT NOT NULL,
  recommend TINYINT NOT NULL,
  document VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (promotion_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
