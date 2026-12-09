-- AppVerse AI relational schema (MySQL 8.0+)
-- Run this file against an empty database named appverse_ai.

CREATE DATABASE IF NOT EXISTS appverse_ai CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE appverse_ai;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NULL,
  avatar_url VARCHAR(500) NULL,
  role ENUM('user','developer','admin') NOT NULL DEFAULT 'user',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS developers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  display_name VARCHAR(120) NOT NULL,
  website_url VARCHAR(500) NULL,
  support_email VARCHAR(190) NULL,
  verified_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_developers_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_developers_name (display_name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  slug VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id VARCHAR(80) NOT NULL UNIQUE,
  developer_id BIGINT UNSIGNED NOT NULL,
  category_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NOT NULL,
  tagline VARCHAR(180) NULL,
  price_type ENUM('Free','Freemium','Paid','Subscription') NOT NULL DEFAULT 'Free',
  price_amount DECIMAL(10,2) NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  status ENUM('draft','in_review','published','rejected','archived') NOT NULL DEFAULT 'draft',
  badge VARCHAR(80) NULL,
  icon_text VARCHAR(20) NOT NULL DEFAULT '✦',
  icon_color VARCHAR(30) NOT NULL DEFAULT 'lavender',
  tags VARCHAR(500) NULL,
  platforms VARCHAR(180) NOT NULL DEFAULT 'Web',
  website_url VARCHAR(500) NULL,
  privacy_policy_url VARCHAR(500) NULL,
  support_url VARCHAR(500) NULL,
  package_url VARCHAR(1000) NULL,
  download_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  rating DECIMAL(3,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_app_developer FOREIGN KEY (developer_id) REFERENCES developers(id),
  CONSTRAINT fk_app_category FOREIGN KEY (category_id) REFERENCES categories(id),
  INDEX idx_app_status_created (status, created_at),
  INDEX idx_app_category (category_id),
  FULLTEXT INDEX ft_app_search (name, description, tags)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS app_versions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id BIGINT UNSIGNED NOT NULL,
  version_name VARCHAR(40) NOT NULL,
  version_code BIGINT UNSIGNED NOT NULL,
  release_notes TEXT NULL,
  package_url VARCHAR(1000) NULL,
  checksum_sha256 CHAR(64) NULL,
  status ENUM('draft','in_review','approved','rejected') NOT NULL DEFAULT 'draft',
  released_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_versions_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  UNIQUE KEY uq_app_version (application_id, version_code)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  reviewer_name VARCHAR(120) NOT NULL DEFAULT 'AppVerse user',
  rating TINYINT UNSIGNED NOT NULL,
  comment TEXT NOT NULL,
  status ENUM('pending','published','hidden') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reviews_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5),
  INDEX idx_reviews_app_status (application_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS favorites (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  application_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_favorites_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_favorites_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  UNIQUE KEY uq_user_favorite (user_id, application_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS downloads (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  application_id BIGINT UNSIGNED NOT NULL,
  version_id BIGINT UNSIGNED NULL,
  source VARCHAR(40) NOT NULL DEFAULT 'marketplace',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_download_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_download_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  CONSTRAINT fk_download_version FOREIGN KEY (version_id) REFERENCES app_versions(id) ON DELETE SET NULL,
  INDEX idx_download_app_date (application_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_conversations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  user_id BIGINT UNSIGNED NULL,
  title VARCHAR(180) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ai_conversation_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  conversation_id BIGINT UNSIGNED NOT NULL,
  role ENUM('system','user','assistant','tool') NOT NULL,
  content MEDIUMTEXT NOT NULL,
  model_name VARCHAR(100) NULL,
  retrieval_metadata JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ai_message_conversation FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE,
  INDEX idx_ai_messages_conversation (conversation_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rag_documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id BIGINT UNSIGNED NULL,
  source_type VARCHAR(40) NOT NULL,
  source_ref VARCHAR(255) NULL,
  chunk_text TEXT NOT NULL,
  embedding JSON NULL,
  metadata JSON NULL,
  indexed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rag_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FULLTEXT INDEX ft_rag_chunk (chunk_text)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  message VARCHAR(600) NOT NULL,
  read_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notifications_user_read (user_id, read_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(100) NULL,
  metadata JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_audit_entity (entity_type, entity_id),
  INDEX idx_audit_created (created_at)
) ENGINE=InnoDB;

-- Demo catalog seed data. The seed makes the marketplace immediately useful after DB setup.
INSERT IGNORE INTO categories (name, slug) VALUES
('Productivity','productivity'),('Design','design'),('Music','music'),('Finance','finance'),
('Travel','travel'),('Education','education'),('Developer tools','developer-tools'),('Games','games'),
('Health & Fitness','health-fitness'),('Utilities','utilities'),('Social','social');

INSERT INTO developers (display_name) SELECT 'Northstar Labs' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Northstar Labs');
INSERT INTO developers (display_name) SELECT 'Daylight Studio' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Daylight Studio');
INSERT INTO developers (display_name) SELECT 'Mono Creative' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Mono Creative');
INSERT INTO developers (display_name) SELECT 'Sonic Works' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Sonic Works');
INSERT INTO developers (display_name) SELECT 'Goodledger' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Goodledger');
INSERT INTO developers (display_name) SELECT 'Open Path' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Open Path');
INSERT INTO developers (display_name) SELECT 'Brightside Learning' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Brightside Learning');
INSERT INTO developers (display_name) SELECT 'Stackwise' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Stackwise');
INSERT INTO developers (display_name) SELECT 'Nova Arcade' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Nova Arcade');
INSERT INTO developers (display_name) SELECT 'Playforge Studio' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Playforge Studio');
INSERT INTO developers (display_name) SELECT 'Quiet Knight' WHERE NOT EXISTS (SELECT 1 FROM developers WHERE display_name='Quiet Knight');

INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'orbit-notes', d.id, c.id, 'Orbit Notes', 'A beautifully structured workspace for notes, ideas, meeting takeaways and everything you want to remember.', 'Free', 'published', 'Editor’s pick', '◉', 'lavender', 'Notes,Workspace,Sync', 'Web · iOS · Android', 128000, 4.90 FROM developers d, categories c WHERE d.display_name='Northstar Labs' AND c.name='Productivity' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='orbit-notes');
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'focus-flow', d.id, c.id, 'FocusFlow', 'Build a better rhythm with focus sessions, thoughtful planning and clear progress insights.', 'Free', 'published', 'Trending', '◒', 'mint', 'Focus,Planner,Habits', 'Web · Android', 86000, 4.80 FROM developers d, categories c WHERE d.display_name='Daylight Studio' AND c.name='Productivity' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='focus-flow');
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'pixelcraft', d.id, c.id, 'Pixelcraft', 'A flexible creative canvas for social graphics, moodboards and visual experiments.', 'Freemium', 'published', 'Popular', '✳', 'peach', 'Design,Canvas,Creative', 'Web · iOS', 64000, 4.70 FROM developers d, categories c WHERE d.display_name='Mono Creative' AND c.name='Design' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='pixelcraft');
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'soundscape', d.id, c.id, 'Soundscape', 'Find a better rhythm with ambient mixes, playlists and adaptive listening sessions.', 'Freemium', 'published', 'Top rated', '♫', 'blue', 'Audio,Ambient,Music', 'iOS · Android', 211000, 4.80 FROM developers d, categories c WHERE d.display_name='Sonic Works' AND c.name='Music' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='soundscape');
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'pocket-budget', d.id, c.id, 'Pocket Budget', 'Understand your spending with a clear daily budget and practical money insights.', 'Free', 'published', '', '₹', 'lime', 'Budget,Money,Insights', 'Web · Android', 42000, 4.60 FROM developers d, categories c WHERE d.display_name='Goodledger' AND c.name='Finance' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='pocket-budget');
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'trail-maps', d.id, c.id, 'Trail Maps', 'Plan your next outdoor escape with saved routes, trip notes and useful maps.', 'Free', 'published', 'Community favorite', '⌁', 'coral', 'Maps,Outdoors,Travel', 'iOS · Android', 95000, 4.90 FROM developers d, categories c WHERE d.display_name='Open Path' AND c.name='Travel' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='trail-maps');
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'learnloop', d.id, c.id, 'Learnloop', 'Turn short pockets of time into real learning with focused lessons and visible progress.', 'Freemium', 'published', '', '⌘', 'pink', 'Learning,Courses,Skills', 'Web · iOS · Android', 174000, 4.70 FROM developers d, categories c WHERE d.display_name='Brightside Learning' AND c.name='Education' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='learnloop');
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'code-buddy', d.id, c.id, 'Code Buddy', 'Keep code snippets, API examples and technical notes close to your development workflow.', 'Free', 'published', 'For builders', '</>', 'ink', 'Code,Developer,Tools', 'Web · Desktop', 58000, 4.80 FROM developers d, categories c WHERE d.display_name='Stackwise' AND c.name='Developer tools' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='code-buddy');


-- Games category demo records for intent-aware AI search.
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'orbit-quest', d.id, c.id, 'Orbit Quest', 'Explore colorful worlds, solve clever puzzles and complete short space adventures at your own pace.', 'Free', 'published', 'Featured game', '✦', 'aqua', 'Adventure,Puzzle,Offline', 'Android · iOS', 92000, 4.80 FROM developers d, categories c WHERE d.display_name='Nova Arcade' AND c.name='Games' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='orbit-quest');
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'pixel-rivals', d.id, c.id, 'Pixel Rivals', 'Play quick competitive arcade rounds, unlock characters and challenge friends in casual matches.', 'Freemium', 'published', 'Popular', '◈', 'peach', 'Arcade,Multiplayer,Casual', 'Android · iOS', 76000, 4.70 FROM developers d, categories c WHERE d.display_name='Playforge Studio' AND c.name='Games' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='pixel-rivals');
INSERT INTO applications (public_id, developer_id, category_id, name, description, price_type, status, badge, icon_text, icon_color, tags, platforms, download_count, rating)
SELECT 'chess-garden', d.id, c.id, 'Chess Garden', 'Practice chess tactics, solve daily puzzles and improve your strategy with guided challenges.', 'Free', 'published', 'Top rated', '♞', 'mint', 'Strategy,Puzzle,Brain training', 'Web · Android · iOS', 44000, 4.90 FROM developers d, categories c WHERE d.display_name='Quiet Knight' AND c.name='Games' AND NOT EXISTS (SELECT 1 FROM applications WHERE public_id='chess-garden');
