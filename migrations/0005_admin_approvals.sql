
PRAGMA foreign_keys = ON;

-- Solicitações de alterações administrativas
CREATE TABLE IF NOT EXISTS admin_approval_requests (
  id TEXT PRIMARY KEY,

  request_type TEXT NOT NULL,
  target_user_id TEXT,

  payload_json TEXT NOT NULL,

  requested_by TEXT,
  requested_at INTEGER NOT NULL,

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),

  reviewed_by TEXT,
  reviewed_at INTEGER,

  review_note TEXT,

  FOREIGN KEY (target_user_id)
    REFERENCES users(id) ON DELETE SET NULL,

  FOREIGN KEY (requested_by)
    REFERENCES users(id) ON DELETE SET NULL,

  FOREIGN KEY (reviewed_by)
    REFERENCES users(id) ON DELETE SET NULL
);

-- Histórico permanente das decisões e alterações
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,

  request_id TEXT,

  action TEXT NOT NULL,

  actor_id TEXT,
  target_user_id TEXT,

  before_json TEXT,
  after_json TEXT,
  details_json TEXT,

  created_at INTEGER NOT NULL,

  FOREIGN KEY (request_id)
    REFERENCES admin_approval_requests(id) ON DELETE SET NULL,

  FOREIGN KEY (actor_id)
    REFERENCES users(id) ON DELETE SET NULL,

  FOREIGN KEY (target_user_id)
    REFERENCES users(id) ON DELETE SET NULL
);

-- Índices para consultas rápidas
CREATE INDEX IF NOT EXISTS idx_approval_status
ON admin_approval_requests(status, requested_at);

CREATE INDEX IF NOT EXISTS idx_approval_requester
ON admin_approval_requests(requested_by);

CREATE INDEX IF NOT EXISTS idx_approval_reviewer
ON admin_approval_requests(reviewed_by);

CREATE INDEX IF NOT EXISTS idx_audit_created
ON admin_audit_logs(created_at);

CREATE INDEX IF NOT EXISTS idx_audit_actor
ON admin_audit_logs(actor_id);

CREATE INDEX IF NOT EXISTS idx_audit_target
ON admin_audit_logs(target_user_id);
