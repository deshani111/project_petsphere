CREATE TYPE "ReviewDirection" AS ENUM ('OWNER_TO_SITTER', 'SITTER_TO_OWNER');
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'PUBLISHED', 'HIDDEN', 'REMOVED');
CREATE TYPE "ReviewResponseStatus" AS ENUM ('PUBLISHED', 'HIDDEN', 'REMOVED');
CREATE TYPE "ReviewCategory" AS ENUM (
  'PET_CARE_QUALITY', 'COMMUNICATION', 'RELIABILITY', 'PROFESSIONALISM',
  'PET_INFO_ACCURACY', 'COOPERATION', 'PUNCTUALITY'
);
CREATE TYPE "ReviewReportStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED');
CREATE TYPE "ReviewReportTarget" AS ENUM ('REVIEW', 'RESPONSE');
CREATE TYPE "ReviewModerationAction" AS ENUM (
  'HIDE', 'RESTORE', 'REMOVE', 'RESOLVE_REPORT', 'INVESTIGATE_REPORT',
  'DISMISS_REPORT', 'WARN_USER', 'RESTRICT_REVIEWS', 'MODERATE_RESPONSE',
  'HIDE_RESPONSE', 'RESTORE_RESPONSE', 'REMOVE_RESPONSE'
);

CREATE TABLE review_entry (
  review_id BIGSERIAL PRIMARY KEY,
  booking_id BIGINT NOT NULL REFERENCES booking(booking_id) ON DELETE RESTRICT,
  reviewer_user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  recipient_user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  sitter_id BIGINT NOT NULL REFERENCES pet_sitter(sitter_id) ON DELETE RESTRICT,
  direction "ReviewDirection" NOT NULL,
  status "ReviewStatus" NOT NULL DEFAULT 'PENDING',
  overall_rating INTEGER NOT NULL,
  would_recommend BOOLEAN,
  comment VARCHAR(2000),
  submitted_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  publish_at TIMESTAMP(6) NOT NULL,
  published_at TIMESTAMP(6),
  hidden_at TIMESTAMP(6),
  removed_at TIMESTAMP(6),
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_review_entry_rating CHECK (overall_rating BETWEEN 1 AND 5),
  CONSTRAINT ck_review_entry_recommendation CHECK (
    (direction = 'OWNER_TO_SITTER' AND would_recommend IS NOT NULL)
    OR (direction = 'SITTER_TO_OWNER' AND would_recommend IS NULL)
  ),
  CONSTRAINT ck_review_entry_comment CHECK (comment IS NULL OR char_length(comment) <= 2000)
);
CREATE UNIQUE INDEX uq_review_entry_booking_reviewer ON review_entry(booking_id, reviewer_user_id);
CREATE INDEX idx_review_entry_publication ON review_entry(direction, status, publish_at, review_id);
CREATE INDEX idx_review_entry_sitter_public ON review_entry(sitter_id, direction, status, published_at, review_id);
CREATE INDEX idx_review_entry_recipient ON review_entry(recipient_user_id, direction, status, submitted_at);
CREATE INDEX idx_review_entry_booking_direction ON review_entry(booking_id, direction);

CREATE TABLE review_rating (
  review_id BIGINT NOT NULL REFERENCES review_entry(review_id) ON DELETE CASCADE,
  category "ReviewCategory" NOT NULL,
  score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
  PRIMARY KEY(review_id, category)
);
CREATE INDEX idx_review_rating_category_score ON review_rating(category, score);

CREATE TABLE review_response (
  response_id BIGSERIAL PRIMARY KEY,
  review_id BIGINT NOT NULL UNIQUE REFERENCES review_entry(review_id) ON DELETE RESTRICT,
  author_user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  content VARCHAR(1000) NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 1000),
  status "ReviewResponseStatus" NOT NULL DEFAULT 'PUBLISHED',
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  editable_until TIMESTAMP(6) NOT NULL
);
CREATE INDEX idx_review_response_author ON review_response(author_user_id, created_at);

CREATE TABLE review_report (
  report_id BIGSERIAL PRIMARY KEY,
  review_id BIGINT NOT NULL REFERENCES review_entry(review_id) ON DELETE RESTRICT,
  response_id BIGINT REFERENCES review_response(response_id) ON DELETE RESTRICT,
  target "ReviewReportTarget" NOT NULL,
  reporter_user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  reason VARCHAR(40) NOT NULL,
  details VARCHAR(1000),
  status "ReviewReportStatus" NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP(6),
  CONSTRAINT ck_review_report_target CHECK (
    (target = 'REVIEW' AND response_id IS NULL)
    OR (target = 'RESPONSE' AND response_id IS NOT NULL)
  )
);
CREATE INDEX idx_review_report_queue ON review_report(status, created_at, report_id);
CREATE INDEX idx_review_report_review ON review_report(review_id, status);
CREATE INDEX idx_review_report_response ON review_report(response_id, status);
CREATE UNIQUE INDEX uq_review_reporter_review ON review_report(review_id, reporter_user_id) WHERE target = 'REVIEW';
CREATE UNIQUE INDEX uq_review_reporter_response ON review_report(response_id, reporter_user_id) WHERE target = 'RESPONSE';

CREATE TABLE review_moderation_log (
  log_id BIGSERIAL PRIMARY KEY,
  review_id BIGINT NOT NULL REFERENCES review_entry(review_id) ON DELETE RESTRICT,
  admin_user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  action "ReviewModerationAction" NOT NULL,
  reason VARCHAR(1000) NOT NULL CHECK (char_length(trim(reason)) BETWEEN 1 AND 1000),
  previous_status "ReviewStatus",
  new_status "ReviewStatus",
  previous_report_status "ReviewReportStatus",
  new_report_status "ReviewReportStatus",
  report_id BIGINT REFERENCES review_report(report_id) ON DELETE RESTRICT,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_review_moderation_review ON review_moderation_log(review_id, created_at);
CREATE INDEX idx_review_moderation_admin ON review_moderation_log(admin_user_id, created_at);

CREATE TABLE review_privilege_restriction (
  restriction_id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  admin_user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  reason VARCHAR(1000) NOT NULL CHECK (char_length(trim(reason)) BETWEEN 1 AND 1000),
  starts_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ends_at TIMESTAMP(6) NOT NULL,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (ends_at > starts_at)
);
CREATE INDEX idx_review_restriction_user_period ON review_privilege_restriction(user_id, starts_at, ends_at);
CREATE INDEX idx_review_restriction_admin ON review_privilege_restriction(admin_user_id, created_at);

ALTER TABLE notification ADD COLUMN dedupe_key VARCHAR(255);
CREATE UNIQUE INDEX notification_dedupe_key_key ON notification(dedupe_key);
