-- Staff portal Inbox (on the legacy notification table): a priority (Critical,
-- Urgent, Important, Regular), a category (leave, promotion, study, appraisal,
-- disciplinary, vehicle, support, reminder…), an optional call to action
-- (link + label), starring, archiving and when it was read. Scheduled
-- reminders carry a dedupe key so each is sent once.
ALTER TABLE notification
  ADD COLUMN hrms_priority VARCHAR(12) NULL,
  ADD COLUMN category VARCHAR(30) NULL,
  ADD COLUMN link VARCHAR(255) NULL,
  ADD COLUMN link_label VARCHAR(80) NULL,
  ADD COLUMN starred TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN archived_at DATETIME NULL,
  ADD COLUMN read_at DATETIME NULL,
  ADD COLUMN dedupe VARCHAR(190) NULL,
  ADD UNIQUE KEY uq_notification_dedupe (dedupe);
