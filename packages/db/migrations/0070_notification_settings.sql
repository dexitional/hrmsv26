-- Admin switches for the automatic SMS and email messages (System › Notifications).
-- One row per message kind; a channel switched off is not sent (nor logged).
-- Kinds without a row are on. Sign-in codes, recovery alerts, circulars and
-- test sends are not governed here.
CREATE TABLE IF NOT EXISTS hrms_notification_settings (
  kind VARCHAR(40) NOT NULL,
  sms TINYINT(1) NOT NULL DEFAULT 1,
  email TINYINT(1) NOT NULL DEFAULT 1,
  updated_by INT NULL COMMENT 'hrms_users.id',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
