
-- AppVerse AI v4 Phase 1: Firebase identity mapping and role-based access control.
-- Apply once, AFTER server/db/schema.sql, against the appverse_ai database.
-- Firebase Authentication remains the password provider; do not copy passwords into MySQL.

USE appverse_ai;

ALTER TABLE users
  ADD COLUMN firebase_uid VARCHAR(128) NULL AFTER public_id,
  ADD COLUMN auth_provider ENUM('google','password','custom','other','unknown') NOT NULL DEFAULT 'unknown' AFTER avatar_url,
  ADD COLUMN account_status ENUM('active','suspended') NOT NULL DEFAULT 'active' AFTER auth_provider;

CREATE UNIQUE INDEX uq_users_firebase_uid ON users (firebase_uid);
CREATE UNIQUE INDEX uq_developers_user_id ON developers (user_id);

CREATE TABLE roles (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  role_key VARCHAR(30) NOT NULL UNIQUE,
  display_name VARCHAR(60) NOT NULL,
  description VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE user_roles (
  user_id BIGINT UNSIGNED NOT NULL,
  role_id SMALLINT UNSIGNED NOT NULL,
  assigned_by BIGINT UNSIGNED NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_user_roles_assigner FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_user_roles_role (role_id)
) ENGINE=InnoDB;

CREATE TABLE developer_access_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(1200) NOT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at TIMESTAMP NULL,
  review_note VARCHAR(600) NULL,
  pending_user_id BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status = 'pending' THEN user_id ELSE NULL END) STORED,
  CONSTRAINT fk_dev_request_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_dev_request_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_one_pending_dev_request (pending_user_id),
  INDEX idx_dev_request_status_date (status, requested_at)
) ENGINE=InnoDB;

INSERT INTO roles (role_key, display_name, description) VALUES
  ('user', 'User', 'Browse applications, save apps, download, rate and review.'),
  ('developer', 'Developer', 'Publish and manage applications, versions and developer analytics.'),
  ('admin', 'Administrator', 'Moderate marketplace content and manage users and platform operations.')
ON DUPLICATE KEY UPDATE
  display_name = VALUES(display_name),
  description = VALUES(description);

-- Backfill the existing single-role column into the normalized RBAC join table.
INSERT IGNORE INTO user_roles (user_id, role_id, assigned_by)
SELECT u.id, r.id, NULL
FROM users u
JOIN roles r ON r.role_key = u.role;
