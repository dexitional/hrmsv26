-- Designations: the rank a holder moves to after serving rank_years (optional).
ALTER TABLE job ADD COLUMN next_job_id INT NULL AFTER rank_years;
