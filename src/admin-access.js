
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
    "system.view",
    "team.view"
  ],

  support: [
    "panel.access",
    "tickets.view",
    "tickets.manage",
    "system.view",
    "team.view"
  ]
};

export function getAdminAccess(user) {
  if (!user) {
    return {
      authorized: false,
      role: null,
      label: null,
      permissions: []
    };
  }

  const isFounder =
    user.role === "founder" &&
    FOUNDERS.includes(user.id);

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
