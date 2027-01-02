PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  reported_user_id TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  assigned_to TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,

  FOREIGN KEY (reporter_id)
    REFERENCES users(id)
    ON DELETE CASCADE,

  FOREIGN KEY (reported_user_id)
    REFERENCES users(id)
    ON DELETE CASCADE,

  FOREIGN KEY (assigned_to)
    REFERENCES users(id)
    ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS report_history (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  details TEXT,
  created_at INTEGER NOT NULL,

  FOREIGN KEY (report_id)
    REFERENCES reports(id)
    ON DELETE CASCADE,

  FOREIGN KEY (actor_id)
    REFERENCES users(id)
    ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_reporter
ON reports(reporter_id);

CREATE INDEX IF NOT EXISTS idx_reports_reported_user
ON reports(reported_user_id);

CREATE INDEX IF NOT EXISTS idx_reports_status
ON reports(status);

CREATE INDEX IF NOT EXISTS idx_reports_created
ON reports(created_at);

CREATE INDEX IF NOT EXISTS idx_report_history_report
ON report_history(report_id);