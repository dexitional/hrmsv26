-- "Rank of post" on positions becomes a list admins can extend (Admin →
-- Positions → Rank of post). The ten legacy values are kept as they were.
CREATE TABLE IF NOT EXISTS hrms_position_posts (
  code VARCHAR(40) NOT NULL,
  label VARCHAR(120) NOT NULL,
  sort INT NOT NULL DEFAULT 100,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO hrms_position_posts (code, label, sort) VALUES
  ('VC', 'Vice-Chancellor', 1),
  ('PRO-VC', 'Pro Vice-Chancellor', 2),
  ('REGISTRAR', 'Registrar', 3),
  ('PROVOST', 'Provost', 4),
  ('DIRECTOR', 'Director', 5),
  ('DEPUTY-DIRECTOR', 'Deputy Director', 6),
  ('DEAN', 'Dean', 7),
  ('VICE-DEAN', 'Vice-Dean', 8),
  ('COORDINATOR', 'Coordinator', 9),
  ('HEAD', 'Head', 10);

ALTER TABLE position MODIFY post VARCHAR(40) NULL;
