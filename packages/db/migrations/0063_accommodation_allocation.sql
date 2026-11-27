-- The apartment allocated to an accommodation applicant (Admin → Accommodation),
-- shown to the staff member in the portal and on the printed form.
--   allocated_house      the bungalow/flat number (kept from 0062)
--   allocated_type       BUNGALOW | FLAT | SEMI_DETACHED | APARTMENT | CHAMBER_HALL | OTHER
--   allocated_on         the date of allocation; occupy_by the date to take it up
--   allocated_rent       monthly rent or deduction, if any (GH₵)
ALTER TABLE hrms_accommodation_applications
  ADD COLUMN allocated_type VARCHAR(20) NULL AFTER allocated_house,
  ADD COLUMN allocated_block VARCHAR(80) NULL AFTER allocated_type,
  ADD COLUMN allocated_location VARCHAR(150) NULL AFTER allocated_block,
  ADD COLUMN allocated_bedrooms TINYINT UNSIGNED NULL AFTER allocated_location,
  ADD COLUMN allocated_on DATE NULL AFTER allocated_bedrooms,
  ADD COLUMN occupy_by DATE NULL AFTER allocated_on,
  ADD COLUMN allocated_rent DECIMAL(10, 2) NULL AFTER occupy_by,
  ADD COLUMN allocation_notes TEXT NULL AFTER allocated_rent;
