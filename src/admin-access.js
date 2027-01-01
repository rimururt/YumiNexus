
const FOUNDERS = [
  "f85e1c0c-a875-4a86-8452-169e8d535117",
  "9dca08fc-f00b-4125-b94e-46e2f6f4db28"
];

const ROLE_LABELS = {
  founder: "Fundador",
  admin: "Administrador",
  moderator: "Moderador",
  support: "Suporte"
};

// Compatibilidade temporária com os endpoints antigos.
const ROLE_PERMISSIONS = {
  founder: [
    "panel.access",
    "users.view",
    "users.manage",
    "stats.view",
    "permissions.manage",
    "system.view",
    "team.view",
    "team.manage"
  ],

  admin: [
    "panel.access",
    "users.view",
    "users.manage",
    "stats.view",
    "system.view",
    "team.view"
  ],

  moderator: [
    "panel.access",
    "moderation.view",
    "moderation.manage",
    "tickets.view",
    "tickets.manage"
  ],

  support: [
    "panel.access",
    "tickets.view",
    "tickets.manage"
  ]
};

export function isFounderUser(user) {
  return Boolean(
    user &&
    user.role === "founder" &&
    FOUNDERS.includes(user.id)
  );
}

// Sistema antigo: compatibilidade com endpoints não migrados.
export function getAdminAccess(user) {
  if (!user) {
    return {
      authorized: false,
      role: null,
      label: null,
      permissions: []
    };
  }

  // O identificador founder é reservado às contas oficiais.
  if (user.role === "founder" && !isFounderUser(user)) {
    return {
      authorized: false,
      role: null,
      label: null,
      permissions: []
    };
  }

  const isFounder = isFounderUser(user);
  const role = isFounder ? "founder" : user.role;
  const permissions = ROLE_PERMISSIONS[role] || [];

  return {
    authorized: permissions.includes("panel.access"),
    role,
    label: ROLE_LABELS[role] || "Sem cargo administrativo",
    permissions
  };
}

export function hasAdminPermission(user, permission) {
  const access = getAdminAccess(user);

  return access.authorized &&
    access.permissions.includes(permission);
}

// Novo sistema: consulta cargos e permissões no D1.
export async function getAdminAccessFromDB(user, env) {
  const denied = {
    authorized: false,
    role: null,
    label: null,
    permissions: []
  };

  if (!user || !user.id || !env?.DB) {
    return denied;
  }

  // Fundadores legítimos possuem acesso total.
  if (isFounderUser(user)) {
    try {
      const result = await env.DB.prepare(`
        SELECT permission_key
        FROM permission_catalog
      `).all();

      const permissions = (result.results || [])
        .map(item => item.permission_key);

      return {
        authorized: true,
        role: "founder",
        label: "Fundador",
        permissions
      };
    } catch (error) {
      console.error(
        "Erro ao consultar permissões do fundador:",
        error
      );

      return {
        authorized: true,
        role: "founder",
        label: "Fundador",
        permissions: ROLE_PERMISSIONS.founder
      };
    }
  }

  // Nunca permitir que outra conta use o cargo reservado.
  if (user.role === "founder") {
    return denied;
  }

  try {
    const role = await env.DB.prepare(`
      SELECT id, name
      FROM admin_roles
      WHERE id = ?
      LIMIT 1
    `)
      .bind(user.role)
      .first();

    if (!role || role.id === "founder") {
      return denied;
    }

    const result = await env.DB.prepare(`
      SELECT permission_key
      FROM role_permissions
      WHERE role_id = ?
    `)
      .bind(role.id)
      .all();

    const permissions = (result.results || [])
      .map(item => item.permission_key);

    return {
      authorized: permissions.includes("panel.access"),
      role: role.id,
      label: role.name,
      permissions
    };
  } catch (error) {
    console.error(
      "Erro ao consultar permissões administrativas:",
      error
    );

    return denied;
  }
}

// Verificação assíncrona para os novos endpoints.
export async function hasAdminPermissionFromDB(
  user,
  permission,
  env
) {
  const access = await getAdminAccessFromDB(user, env);

  return access.authorized &&
    access.permissions.includes(permission);
}
