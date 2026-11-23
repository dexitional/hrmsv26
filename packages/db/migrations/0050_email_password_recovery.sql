-- Institutional email recovery only; separate from staff portal sign-in codes.
-- Raw codes, reset grants, browser secrets and passwords are never stored.
CREATE TABLE IF NOT EXISTS hrms_email_recovery (
  challenge_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  staff_no INT NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  browser_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  grant_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  stage ENUM('pending','sent','verified','consumed','failed') NOT NULL DEFAULT 'pending',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at_ms BIGINT NOT NULL,
  expires_at_ms BIGINT NOT NULL,
  UNIQUE KEY uq_email_recovery_grant (grant_hash),
  KEY idx_email_recovery_staff (staff_no, created_at_ms),
  KEY idx_email_recovery_expiry (expires_at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
