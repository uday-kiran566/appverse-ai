-- AppVerse AI v4: marketplace releases, review intelligence and installed-app tracking.
-- Apply once AFTER schema.sql and migrations/001_identity_rbac.sql.
USE appverse_ai;

ALTER TABLE reviews
  ADD COLUMN sentiment_label ENUM('positive','neutral','negative') NOT NULL DEFAULT 'neutral',
  ADD COLUMN sentiment_score DECIMAL(5,4) NOT NULL DEFAULT 0.5000,
  ADD COLUMN is_flagged TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN moderation_reason VARCHAR(500) NULL;

ALTER TABLE app_versions
  ADD COLUMN release_channel ENUM('stable','beta') NOT NULL DEFAULT 'stable',
  ADD COLUMN mandatory_update TINYINT(1) NOT NULL DEFAULT 0;

-- One review per user per application. Users can edit by submitting again.
ALTER TABLE reviews
  ADD UNIQUE KEY uq_review_user_application (user_id, application_id);

CREATE TABLE user_installed_apps (
  user_id BIGINT UNSIGNED NOT NULL,
  application_id BIGINT UNSIGNED NOT NULL,
  installed_version_id BIGINT UNSIGNED NOT NULL,
  installed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, application_id),
  CONSTRAINT fk_installed_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_installed_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  CONSTRAINT fk_installed_version FOREIGN KEY (installed_version_id) REFERENCES app_versions(id) ON DELETE RESTRICT,
  INDEX idx_installed_app (application_id)
) ENGINE=InnoDB;

CREATE TABLE app_forecasts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id BIGINT UNSIGNED NOT NULL,
  forecast_month DATE NOT NULL,
  predicted_downloads BIGINT UNSIGNED NOT NULL DEFAULT 0,
  method VARCHAR(80) NOT NULL DEFAULT 'linear-trend-baseline',
  generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_forecast_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  UNIQUE KEY uq_app_forecast_month (application_id, forecast_month)
) ENGINE=InnoDB;

CREATE TABLE app_assets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id BIGINT UNSIGNED NOT NULL,
  asset_type ENUM('icon','screenshot','banner','package') NOT NULL,
  asset_url VARCHAR(1200) NOT NULL,
  alt_text VARCHAR(255) NULL,
  sort_order INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_asset_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  INDEX idx_app_assets (application_id, asset_type, sort_order)
) ENGINE=InnoDB;

CREATE TABLE developer_follows (
  user_id BIGINT UNSIGNED NOT NULL,
  developer_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, developer_id),
  CONSTRAINT fk_follow_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_follow_developer FOREIGN KEY (developer_id) REFERENCES developers(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Seeded data has no user_id; it remains available as illustrative marketplace data.
