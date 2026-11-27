-- Who added each staff record (hrms_users.id). The record's created_at already
-- says when. NULL for records added in the legacy HRMS.
ALTER TABLE staff ADD COLUMN created_by INT UNSIGNED NULL;

-- Records added in this HRMS before the column existed: take the account from
-- the first "create" entry in the audit trail.
UPDATE staff s
  JOIN (
    SELECT a.entity_id AS staff_no, a.user_id
      FROM hrms_audit_logs a
      JOIN (SELECT entity_id, MIN(id) AS id FROM hrms_audit_logs
             WHERE entity = 'staff' AND action = 'create' AND user_id IS NOT NULL GROUP BY entity_id) f ON f.id = a.id
  ) c ON c.staff_no = s.staff_no
   SET s.created_by = c.user_id
 WHERE s.created_by IS NULL;
