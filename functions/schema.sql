-- Demo and free trial requests. Run once on a new D1 database; safe to run again.
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  enquiry TEXT NOT NULL,
  source TEXT NOT NULL,
  name TEXT NOT NULL,
  firm TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  phone_digits TEXT NOT NULL,
  firm_type TEXT NOT NULL,
  team_size TEXT NOT NULL,
  plan TEXT NOT NULL,
  note TEXT NOT NULL,
  whatsapp_consent INTEGER,
  consent_version TEXT,
  slack_sent_at TEXT,
  slack_tried_at TEXT,
  slack_attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS leads_by_phone ON leads (phone_digits, created_at);
CREATE INDEX IF NOT EXISTS leads_by_slack ON leads (slack_sent_at, slack_tried_at);
