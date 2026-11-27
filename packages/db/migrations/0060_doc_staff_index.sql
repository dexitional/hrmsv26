-- A staff member's documents (profile, uploads, replacing a document).
ALTER TABLE doc ADD INDEX idx_hrms_doc_staff (staff_no, category);
