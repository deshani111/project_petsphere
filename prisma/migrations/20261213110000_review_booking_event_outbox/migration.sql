CREATE TABLE review_booking_event (
  event_id BIGSERIAL PRIMARY KEY,
  booking_id BIGINT NOT NULL UNIQUE REFERENCES booking(booking_id) ON DELETE RESTRICT,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error VARCHAR(500),
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TIMESTAMP(6),
  CONSTRAINT review_booking_event_status_check CHECK (status IN ('PENDING', 'PROCESSED')),
  CONSTRAINT review_booking_event_attempts_check CHECK (attempts >= 0)
);

CREATE INDEX idx_review_booking_event_queue
  ON review_booking_event(status, created_at, event_id);
