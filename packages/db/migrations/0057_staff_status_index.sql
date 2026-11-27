-- Almost every staff list, the portal sign-in and the scheduled jobs filter
-- on staff_status.
ALTER TABLE staff ADD INDEX idx_hrms_staff_status (staff_status);
