ALTER TABLE hrms_audit_logs
  ADD COLUMN staff_no INT NULL,
  ADD COLUMN audience VARCHAR(10) NULL,
  ADD COLUMN method VARCHAR(20) NULL,
  ADD COLUMN outcome VARCHAR(10) NULL,
  ADD COLUMN details JSON NULL,
  ADD COLUMN staff_login_id INT UNSIGNED NULL,
  ADD UNIQUE KEY uq_audit_staff_login (staff_login_id),
  ADD KEY idx_audit_created (created_at, id),
  ADD KEY idx_audit_staff_date (staff_no, created_at),
  ADD KEY idx_audit_login_date (entity, created_at);
