
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  assigned_to TEXT,
  report_id TEXT UNIQUE,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER,

  FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE,

  FOREIGN KEY (assigned_to)
    REFERENCES users(id)
    ON DELETE SET NULL,

  FOREIGN KEY (report_id)
    REFERENCES reports(id)
    ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  sender_id TEXT,
  message TEXT NOT NULL,
  sender_type TEXT NOT NULL DEFAULT 'user',
  created_at INTEGER NOT NULL,

  FOREIGN KEY (ticket_id)
    REFERENCES tickets(id)
    ON DELETE CASCADE,

  FOREIGN KEY (sender_id)
    REFERENCES users(id)
    ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tickets_user
ON tickets(user_id);

CREATE INDEX IF NOT EXISTS idx_tickets_assigned
ON tickets(assigned_to);

CREATE INDEX IF NOT EXISTS idx_tickets_status
ON tickets(status);

CREATE INDEX IF NOT EXISTS idx_tickets_category
ON tickets(category);

CREATE INDEX IF NOT EXISTS idx_tickets_updated
ON tickets(updated_at);

CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket
ON ticket_messages(ticket_id);

CREATE INDEX IF NOT EXISTS idx_ticket_messages_sender
ON ticket_messages(sender_id);

CREATE INDEX IF NOT EXISTS idx_ticket_messages_created
ON ticket_messages(created_at);

-- Preservar as denúncias que já existem,
-- criando um atendimento associado a cada uma.
INSERT OR IGNORE INTO tickets (
  id,
  user_id,
  assigned_to,
  report_id,
  category,
  subject,
  status,
  created_at,
  updated_at
)
SELECT
  'report-' || id,
  reporter_id,
  assigned_to,
  id,
  'report',
  'Denúncia — ' || category,
  CASE
    WHEN status = 'pending' THEN 'open'
    WHEN status = 'reviewing' THEN 'in_progress'
    WHEN status = 'resolved' THEN 'resolved'
    WHEN status = 'rejected' THEN 'closed'
    ELSE 'open'
  END,
  created_at,
  updated_at
FROM reports;

-- Preservar a descrição original como primeira mensagem.
INSERT INTO ticket_messages (
  id,
  ticket_id,
  sender_id,
  message,
  sender_type,
  created_at
)
SELECT
  'report-message-' || r.id,
  'report-' || r.id,
  r.reporter_id,
  r.description,
  'user',
  r.created_at
FROM reports r
WHERE NOT EXISTS (
  SELECT 1
  FROM ticket_messages m
  WHERE m.id = 'report-message-' || r.id
);
