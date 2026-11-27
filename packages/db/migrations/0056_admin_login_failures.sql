-- Failed admin password sign-ins per account and IP. Five in 15 minutes lock
-- that IP out of that account for 15 minutes, so someone who only knows an
-- email can no longer lock its owner out. hrms_users.locked_until is kept for
-- the account-wide lock after many failures from several IPs.
CREATE TABLE IF NOT EXISTS hrms_login_failures (
  user_id INT UNSIGNED NOT NULL,
  ip VARCHAR(64) NOT NULL,
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  first_at DATETIME NOT NULL,
  locked_until DATETIME NULL,
  PRIMARY KEY (user_id, ip),
  KEY idx_login_failures_window (user_id, first_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
