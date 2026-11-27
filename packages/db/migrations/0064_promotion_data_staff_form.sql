-- Senior and junior staff apply for promotion/upgrading on the Directorate of
-- HR's own form (files/forms, "Application Form for Promotion/Upgrading
-- (Junior & Senior Staff)"), Part I. Its particulars are kept as at the
-- application, beside the senior members' columns:
--   staff_category         JS | SS
--   dob, salary_scale      date of birth; current salary scale and step
--   highest_qualification  highest academic/professional qualification possessed
--   last_department        last department served
--   duties_performed       duties performed in current designation/rank (rich text)
--   justification          justification for promotion (rich text)
-- (present_rank and pr_edate hold the current designation and the date promoted to it.)
ALTER TABLE promotion_data
  ADD COLUMN staff_category VARCHAR(2) NULL,
  ADD COLUMN dob VARCHAR(20) NULL,
  ADD COLUMN salary_scale VARCHAR(80) NULL,
  ADD COLUMN highest_qualification TEXT NULL,
  ADD COLUMN last_department VARCHAR(150) NULL,
  ADD COLUMN duties_performed MEDIUMTEXT NULL,
  ADD COLUMN justification MEDIUMTEXT NULL;
