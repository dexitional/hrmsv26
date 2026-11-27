-- Read on every portal sign-in: whether the person is a special leave approver.
ALTER TABLE leave_approver ADD INDEX idx_hrms_leave_approver (approver);
