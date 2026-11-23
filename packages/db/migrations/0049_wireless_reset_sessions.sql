-- Short-lived, encrypted Keycloak continuation state shared by all app workers.
-- A row is atomically consumed before submitting a password. No password is stored.
CREATE TABLE IF NOT EXISTS hrms_wireless_reset_sessions (
  staff_no INT NOT NULL PRIMARY KEY,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  email VARCHAR(254) NOT NULL,
  sealed_state MEDIUMTEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_wireless_reset_token (token_hash),
  KEY idx_wireless_reset_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
