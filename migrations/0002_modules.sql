PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS modules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_module_access (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  module_id TEXT NOT NULL,
  granted_by TEXT,
  expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,

  FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE,

  FOREIGN KEY (module_id)
    REFERENCES modules(id) ON DELETE CASCADE,

  FOREIGN KEY (granted_by)
    REFERENCES users(id) ON DELETE SET NULL,

  UNIQUE (user_id, module_id)
);

CREATE INDEX IF NOT EXISTS idx_module_access_user
ON user_module_access(user_id);

CREATE INDEX IF NOT EXISTS idx_module_access_module
ON user_module_access(module_id);

INSERT OR IGNORE INTO modules
(id, name, description, active, created_at)
VALUES
(
  'bot',
  'Yumi Bot',
  'Gerenciamento de bots e integrações para Discord.',
  1,
  unixepoch()
),
(
  'automations',
  'Yumi Automations',
  'Criação e gerenciamento de automações.',
  1,
  unixepoch()
),
(
  'projects',
  'Yumi Projects',
  'Organização e gerenciamento de projetos.',
  1,
  unixepoch()
);