-- Read on every portal sign-in: the units a person deputises for
-- (unit_head already has an index) and those they raise procurement for.
ALTER TABLE unit
  ADD INDEX idx_hrms_unit_subhead (unit_subhead),
  ADD INDEX idx_hrms_unit_apply_procure (apply_procure);
