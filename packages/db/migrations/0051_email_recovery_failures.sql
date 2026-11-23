CREATE TABLE IF NOT EXISTS hrms_email_recovery_failures (
  staff_no INT NOT NULL,
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  window_start_ms BIGINT NOT NULL,
  PRIMARY KEY (staff_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
