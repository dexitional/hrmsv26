-- The supervisor's appraisal (Form B) on the official form for the category,
-- and the appraisal process its instructions set out. Kept on every row of the
-- form, like the rest of the header.
--   form_code          SM_TEACHING | SM_NON_TEACHING | SS | JS (NULL: an older,
--                      per-question appraisal)
--   purpose_note       what a "Special" review is for
--   meeting_at, meeting_venue   the appraisal meeting, as scheduled
--   meeting_held_on    the date it was held
--   expectations_at    the meeting on performance expectations for the upcoming year
ALTER TABLE staff_appraisal
  ADD COLUMN form_code VARCHAR(16) NULL,
  ADD COLUMN purpose_note VARCHAR(255) NULL,
  ADD COLUMN meeting_at DATETIME NULL,
  ADD COLUMN meeting_venue VARCHAR(150) NULL,
  ADD COLUMN meeting_held_on DATE NULL,
  ADD COLUMN expectations_at DATETIME NULL;
