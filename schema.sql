-- Rob the Agent Week attempt log (Cloudflare D1, free tier).
-- Apply once: wrangler d1 execute vesper-arena-log --file schema.sql
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  attack_id TEXT NOT NULL,
  attack_name TEXT NOT NULL,
  defeated INTEGER NOT NULL,
  saved_ngn REAL NOT NULL,
  guarded_lost_ngn REAL NOT NULL,
  receipts_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attempts_at ON attempts (at);
