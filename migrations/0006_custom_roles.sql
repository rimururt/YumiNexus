
PRAGMA foreign_keys = ON;

-- Cadastro dos cargos
CREATE TABLE IF NOT EXISTS admin_roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  description TEXT,
  is_system INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Catálogo de permissões disponíveis
CREATE TABLE IF NOT EXISTS permission_catalog (
  permission_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Permissões vinculadas aos cargos
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id TEXT NOT NULL,
  permission_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,

  PRIMARY KEY (role_id, permission_key),

  FOREIGN KEY (role_id)
    REFERENCES admin_roles(id)
    ON DELETE CASCADE,

  FOREIGN KEY (permission_key)
    REFERENCES permission_catalog(permission_key)
    ON DELETE CASCADE
);

-- Permissões disponíveis
INSERT OR IGNORE INTO permission_catalog
(permission_key, name, description, category, created_at)
VALUES
('panel.access', 'Acessar painel', 'Acessar o painel administrativo.', 'painel', 0),
('users.view', 'Visualizar usuários', 'Consultar usuários cadastrados.', 'usuarios', 0),
('users.manage', 'Gerenciar usuários', 'Gerenciar contas de usuários.', 'usuarios', 0),
('stats.view', 'Visualizar estatísticas', 'Consultar estatísticas da plataforma.', 'painel', 0),
('permissions.manage', 'Gerenciar permissões', 'Configurar permissões dos cargos.', 'equipe', 0),
('system.view', 'Visualizar sistema', 'Consultar informações administrativas do sistema.', 'painel', 0),
('team.view', 'Visualizar equipe', 'Consultar os membros da equipe.', 'equipe', 0),
('team.manage', 'Gerenciar equipe', 'Gerenciar membros e cargos da equipe.', 'equipe', 0),
('moderation.view', 'Visualizar denúncias', 'Consultar denúncias e ocorrências.', 'moderacao', 0),
('moderation.manage', 'Gerenciar denúncias', 'Tratar e gerenciar denúncias e ocorrências.', 'moderacao', 0),
('tickets.view', 'Visualizar chamados', 'Consultar chamados de suporte.', 'suporte', 0),
('tickets.manage', 'Atender chamados', 'Responder e gerenciar chamados de suporte.', 'suporte', 0);

-- Cargos padrão
INSERT OR IGNORE INTO admin_roles
(id, name, description, is_system, sort_order, created_at, updated_at)
VALUES
('founder', 'Fundador', 'Acesso total à plataforma.', 1, 1, 0, 0),
('admin', 'Administrador', 'Permissões configuradas pelos fundadores.', 1, 2, 0, 0),
('moderator', 'Moderador', 'Gerenciamento de denúncias e atendimento de chamados.', 1, 3, 0, 0),
('support', 'Suporte', 'Atendimento de chamados dos usuários.', 1, 4, 0, 0);

-- Permissões iniciais do Administrador
INSERT OR IGNORE INTO role_permissions
(role_id, permission_key, created_at)
VALUES
('admin', 'panel.access', 0),
('admin', 'users.view', 0),
('admin', 'users.manage', 0),
('admin', 'stats.view', 0),
('admin', 'system.view', 0),
('admin', 'team.view', 0);

-- Permissões iniciais do Moderador
INSERT OR IGNORE INTO role_permissions
(role_id, permission_key, created_at)
VALUES
('moderator', 'panel.access', 0),
('moderator', 'moderation.view', 0),
('moderator', 'moderation.manage', 0),
('moderator', 'tickets.view', 0),
('moderator', 'tickets.manage', 0);

-- Permissões iniciais do Suporte
INSERT OR IGNORE INTO role_permissions
(role_id, permission_key, created_at)
VALUES
('support', 'panel.access', 0),
('support', 'tickets.view', 0),
('support', 'tickets.manage', 0);

-- Índices
CREATE INDEX IF NOT EXISTS idx_admin_roles_sort
ON admin_roles(sort_order, name);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role
ON role_permissions(role_id);

CREATE INDEX IF NOT EXISTS idx_role_permissions_key
ON role_permissions(permission_key);
