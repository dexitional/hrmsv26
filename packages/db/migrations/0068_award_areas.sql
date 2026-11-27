-- Staff Reward and Recognition (Admin → Awards; portal → Forms → Award
-- nomination): the areas of award staff are nominated in, with the criteria
-- nominators are asked to follow ("Kindly follow the criteria").
CREATE TABLE IF NOT EXISTS hrms_award_areas (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(150) NOT NULL,
  criteria TEXT NULL,
  -- Who may be nominated in it: ALL, or a staff group (SM, SS, JS).
  eligible VARCHAR(10) NOT NULL DEFAULT 'ALL',
  active TINYINT NOT NULL DEFAULT 1,
  sort INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_award_area_title (title)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
