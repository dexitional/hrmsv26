-- Senior and junior staff confirm their promotion/upgrading form with a
-- declaration checkbox instead of uploading a signature: who consented, and when
-- (set when the form is submitted).
ALTER TABLE promotion_data
  ADD COLUMN consent_name VARCHAR(150) NULL,
  ADD COLUMN consent_at DATETIME NULL;
