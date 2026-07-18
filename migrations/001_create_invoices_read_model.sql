CREATE TABLE IF NOT EXISTS invoices_read_model (
  id           TEXT        PRIMARY KEY,
  amount_cents INTEGER     NOT NULL,
  paid         BOOLEAN     NOT NULL DEFAULT false,
  paid_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS invoices_read_model_paid_idx
  ON invoices_read_model (paid);
