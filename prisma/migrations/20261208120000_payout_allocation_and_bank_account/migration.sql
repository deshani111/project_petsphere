CREATE TABLE IF NOT EXISTS sitter_bank_account (
  bank_account_id BIGSERIAL PRIMARY KEY,
  sitter_id BIGINT NOT NULL UNIQUE REFERENCES pet_sitter(sitter_id) ON DELETE RESTRICT,
  account_holder_name VARCHAR(120) NOT NULL,
  bank_name VARCHAR(120) NOT NULL,
  branch_name VARCHAR(120) NOT NULL,
  account_number_ciphertext TEXT NOT NULL,
  account_last4 VARCHAR(4) NOT NULL,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT sitter_bank_account_last4_check CHECK (account_last4 ~ '^[0-9]{4}$')
);

ALTER TABLE sitter_payout
  ADD COLUMN IF NOT EXISTS idempotency_key UUID,
  ADD COLUMN IF NOT EXISTS bank_account_id BIGINT,
  ADD COLUMN IF NOT EXISTS account_holder_snapshot VARCHAR(120),
  ADD COLUMN IF NOT EXISTS bank_name_snapshot VARCHAR(120),
  ADD COLUMN IF NOT EXISTS branch_name_snapshot VARCHAR(120),
  ADD COLUMN IF NOT EXISTS account_number_ciphertext TEXT,
  ADD COLUMN IF NOT EXISTS account_last4_snapshot VARCHAR(4),
  ADD COLUMN IF NOT EXISTS review_required BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS review_reason VARCHAR(1000);

CREATE UNIQUE INDEX IF NOT EXISTS sitter_payout_idempotency_key_key
  ON sitter_payout(idempotency_key);
DROP INDEX IF EXISTS sitter_payout_one_active_per_earning;

CREATE TABLE IF NOT EXISTS sitter_payout_allocation (
  payout_id BIGINT NOT NULL REFERENCES sitter_payout(payout_id) ON DELETE RESTRICT,
  earning_id BIGINT NOT NULL REFERENCES sitter_earning(earning_id) ON DELETE RESTRICT,
  amount DECIMAL(10,2) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (payout_id, earning_id)
);
CREATE INDEX IF NOT EXISTS sitter_payout_allocation_earning_id_idx
  ON sitter_payout_allocation(earning_id);

INSERT INTO sitter_payout_allocation(payout_id, earning_id, amount)
SELECT payout_id, earning_id, amount FROM sitter_payout
ON CONFLICT (payout_id, earning_id) DO NOTHING;

ALTER TABLE sitter_payout DROP CONSTRAINT IF EXISTS sitter_payout_status_check;
ALTER TABLE sitter_payout ADD CONSTRAINT sitter_payout_status_check
  CHECK (status IN ('REQUESTED','PROCESSING','COMPLETED','FAILED','CANCELLED','REJECTED'));
