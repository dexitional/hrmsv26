-- CV Writer (staff portal → Tools & Other services): one CV per staff member,
-- written in the University's approved standard CV format for their category.
--   format  TEACHING | NON_TEACHING | STAFF (senior and junior staff)
--   data    the CV's sections as JSON (see apps/web/src/lib/cv.ts)
CREATE TABLE IF NOT EXISTS hrms_staff_cvs (
  staff_no INT NOT NULL,
  format VARCHAR(12) NOT NULL,
  data MEDIUMTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (staff_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
