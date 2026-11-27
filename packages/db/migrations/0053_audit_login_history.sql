-- Preserve the original timestamps and link each historical row exactly once.
INSERT INTO hrms_audit_logs
  (action, entity, entity_id, summary, ip, created_at, staff_no, audience, method, outcome, staff_login_id)
SELECT IF(l.method IN ('admin', 'switch'), 'switch', 'login'), 'staff_login', l.staff_no,
  CONCAT('Staff portal access via ', l.method, ' for staff ', l.staff_no),
  l.ip, l.created_at, l.staff_no, 'staff', l.method, 'success', l.id
FROM hrms_staff_logins l
WHERE NOT EXISTS (SELECT 1 FROM hrms_audit_logs a WHERE a.staff_login_id = l.id);

-- Make previously recorded end-of-service changes discoverable by their own action.
UPDATE hrms_audit_logs SET action = 'end_service', staff_no = entity_id, outcome = 'success'
WHERE entity = 'staff' AND summary LIKE 'End of service for staff %';
