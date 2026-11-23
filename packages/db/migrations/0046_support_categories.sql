-- Helpdesk & Support: more request categories (the column becomes text so the
-- list can grow), data-correction requests (what to correct, from and to,
-- with proof in the attachment), and the people each category goes to.
ALTER TABLE staff_request
  MODIFY category VARCHAR(40) NOT NULL DEFAULT 'HR',
  ADD COLUMN data_field VARCHAR(120) NULL AFTER description,
  ADD COLUMN current_value VARCHAR(600) NULL AFTER data_field,
  ADD COLUMN correct_value VARCHAR(600) NULL AFTER current_value;

CREATE TABLE IF NOT EXISTS hrms_support_assignees (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category VARCHAR(40) NOT NULL,
  staff_no INT NOT NULL,
  notify_email TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_support_assignee (category, staff_no),
  KEY ix_support_assignee_staff (staff_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
