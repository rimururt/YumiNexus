
const API_TEAM = "/api/admin/team";
const API_USERS = "/api/admin/users";
const API_ROLES = "/api/admin/roles";
const API_ACCESS = "/api/admin/access";
const API_APPROVALS = "/api/admin/approvals";

const elements = {
  loading: document.getElementById("team-loading"),
  page: document.getElementById("team-page"),
  list: document.getElementById("team-list"),
  message: document.getElementById("team-message"),
  refresh: document.getElementById("refresh-team"),
  search: document.getElementById("team-user-search"),
  searchButton: document.getElementById("search-team-users"),
  searchMessage: document.getElementById("team-search-message"),
  searchResults: document.getElementById("team-search-results"),
  teamSection: document.getElementById("team-members-section")
};

let currentUserId = null;
let currentRole = null;
let permissions = [];
let availableRoles = [];
let roleNames = {};

function createElement(tag, className, content) {
  const element = document.createElement(tag);

  if (className) element.className = className;
  if (content !== undefined) element.textContent = content;

  return element;
}

function showLoadingError(message) {
  elements.loading.hidden = false;
  elements.loading.textContent = message;
  elements.page.hidden = true;
}

function hasPermission(permission) {
  return permissions.includes(permission);
}

function isFounder() {
  return currentRole === "founder";
}

function canViewTeam() {
  return (
    hasPermission("team.view") ||
    hasPermission("team.manage") ||
    hasPermission("users.manage")
  );
}

function canManageTeam() {
  return (
    hasPermission("team.manage") ||
    hasPermission("users.manage")
  );
}

function canSearchUsers() {
  return hasPermission("users.view");
}

function getRoleName(roleId, member = null) {
  return (
    member?.cargo_nome ||
    roleNames[roleId] ||
    roleId ||
    "Usuário"
  );
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.headers || {})
    }
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      "O servidor retornou uma resposta inválida."
    );
  }

  if (!response.ok || !data.sucesso) {
    throw new Error(
      data.erro || "Não foi possível concluir a operação."
    );
  }

  return data;
}

async function loadAvailableRoles() {
  roleNames = {
    founder: "Fundador",
    admin: "Administrador",
    moderator: "Moderador",
    support: "Suporte",
    user: "Usuário"
  };

  // Administradores só podem solicitar Moderador ou Suporte.
  availableRoles = isFounder()
    ? []
    : [
        { id: "moderator", nome: "Moderador" },
        { id: "support", nome: "Suporte" }
      ];

  if (isFounder()) {
    const data = await apiRequest(API_ROLES);

    if (!Array.isArray(data.cargos)) {
      throw new Error("Não foi possível carregar os cargos.");
    }

    availableRoles = data.cargos
      .filter(role => role.id && role.id !== "founder")
      .map(role => ({
        id: role.id,
        nome: role.nome || role.id
      }));

    for (const role of data.cargos) {
      roleNames[role.id] = role.nome || role.id;
    }
  }
}

function canChangeMember(member) {
  if (!canManageTeam()) return false;
  if (!member) return false;
  if (!member.id) return false;
  if (member.id === currentUserId) return false;
  if (member.cargo === "founder") return false;
  if (member.protegido === true) return false;

  return true;
}

// Administradores só podem alterar o cargo de usuários comuns.
function canRequestRoleChange(member) {
  if (!canChangeMember(member)) return false;

  if (!isFounder() && member.cargo !== "user") {
    return false;
  }

  return true;
}

function canRemoveMember(member) {
  if (!canChangeMember(member)) return false;
  if (member.cargo === "user") return false;

  if (
    !isFounder() &&
    !["moderator", "support"].includes(member.cargo)
  ) {
    return false;
  }

  return true;
}

function createRoleSelector(member) {
  const select = createElement("select", "team-role");

  select.setAttribute(
    "aria-label",
    "Cargo de " + (member.nome || member.username || "usuário")
  );

  const currentOption = document.createElement("option");

  currentOption.value = member.cargo || "user";
  currentOption.textContent =
    "Cargo atual: " + getRoleName(member.cargo, member);

  select.appendChild(currentOption);

  for (const role of availableRoles) {
    if (role.id === member.cargo) continue;

    const option = document.createElement("option");

    option.value = role.id;
    option.textContent = role.nome;

    select.appendChild(option);
  }

  select.value = member.cargo || "user";

  return select;
}

function renderMember(member) {
  const item = createElement("article", "team-member");
  const info = createElement("div", "team-member-info");
  const controls = createElement("div", "team-member-controls");

  info.appendChild(
    createElement(
      "strong",
      "team-member-name",
      member.nome || "Membro sem nome"
    )
  );

  info.appendChild(
    createElement(
      "span",
      "team-member-username",
      member.username ? "@" + member.username : "Sem username"
    )
  );

  info.appendChild(
    createElement(
      "span",
      "team-member-email",
      member.email || "E-mail não informado"
    )
  );

  info.appendChild(
    createElement(
      "span",
      "team-member-role",
      "Cargo atual: " + getRoleName(member.cargo, member)
    )
  );

  if (member.status) {
    info.appendChild(
      createElement(
        "span",
        "team-member-status",
        "Status: " + member.status
      )
    );
  }

  if (
    member.cargo === "founder" ||
    member.protegido === true
  ) {
    controls.appendChild(
      createElement(
        "span",
        "team-protected",
        "Fundador protegido"
      )
    );
  } else if (member.id === currentUserId) {
    controls.appendChild(
      createElement(
        "span",
        "team-protected",
        "Sua própria conta"
      )
    );
  } else if (
    canRequestRoleChange(member) ||
    canRemoveMember(member)
  ) {
    if (canRequestRoleChange(member)) {
      const select = createRoleSelector(member);

      const saveButton = createElement(
        "button",
        "team-save",
        "Solicitar alteração"
      );

      saveButton.type = "button";
      saveButton.disabled = true;

      select.addEventListener("change", () => {
        saveButton.disabled =
          select.value === (member.cargo || "user");
      });

      saveButton.addEventListener("click", () => {
        requestRoleChange(member, select, saveButton);
      });

      controls.append(select, saveButton);
    }
