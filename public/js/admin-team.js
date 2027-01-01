
const API_TEAM = "/api/admin/team";
const API_USERS = "/api/admin/users";
const API_ROLES = "/api/admin/roles";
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

function isFounder() {
  return currentRole === "founder";
}

function isAdmin() {
  return currentRole === "admin";
}

function canManageTeam() {
  return isFounder() || isAdmin();
}

function getRoleName(roleId) {
  return roleNames[roleId] || roleId || "Usuário";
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

  const data = await response.json();

  if (!response.ok || !data.sucesso) {
    throw new Error(
      data.erro || "Não foi possível concluir a operação."
    );
  }

  return data;
}

async function loadAvailableRoles() {
  if (!isFounder()) {
    availableRoles = [
      { id: "moderator", nome: "Moderador" },
      { id: "support", nome: "Suporte" }
    ];

    roleNames = {
      founder: "Fundador",
      admin: "Administrador",
      moderator: "Moderador",
      support: "Suporte",
      user: "Usuário"
    };

    return;
  }

  const data = await apiRequest(API_ROLES);

  if (!Array.isArray(data.cargos)) {
    throw new Error("A API não retornou a lista de cargos.");
  }

  availableRoles = data.cargos
    .filter(role => role.id && role.id !== "founder")
    .map(role => ({
      id: role.id,
      nome: role.nome || role.id,
      sistema: role.sistema === true
    }));

  roleNames = {
    founder: "Fundador",
    user: "Usuário"
  };

  for (const role of data.cargos) {
    roleNames[role.id] = role.nome || role.id;
  }
}

function canChangeMember(member) {
  if (!canManageTeam()) return false;
  if (!member) return false;
  if (member.id === currentUserId) return false;
  if (member.cargo === "founder") return false;
  if (member.protegido === true) return false;

  return true;
}

function canRemoveMember(member) {
  return (
    canChangeMember(member) &&
    member.cargo !== "user"
  );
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
    "Cargo atual: " + getRoleName(member.cargo || "user");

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
      "Cargo atual: " + getRoleName(member.cargo)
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

  if (member.cargo === "founder" || member.protegido === true) {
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
  } else if (canManageTeam()) {
    const select = createRoleSelector(member);

    const saveButton = createElement(
      "button",
      "team-save",
      "Solicitar alteração"
    );

    saveButton.type = "button";
    saveButton.disabled = true;

    select.addEventListener("change", () => {
      saveButton.disabled = select.value === member.cargo;
    });

    saveButton.addEventListener("click", () => {
      requestRoleChange(member, select, saveButton);
    });

    controls.append(select, saveButton);

    if (canRemoveMember(member)) {
      const removeButton = createElement(
        "button",
        "team-remove",
        "Remover da equipe"
      );

      removeButton.type = "button";

      removeButton.addEventListener("click", () => {
        requestRemoval(member, removeButton);
      });

      controls.appendChild(removeButton);
    }
  }

  item.append(info, controls);

  return item;
}

function renderTeam(members) {
  elements.list.replaceChildren();

  if (!Array.isArray(members) || members.length === 0) {
    elements.list.appendChild(
      createElement(
        "p",
        "team-empty",
        "Nenhum membro administrativo encontrado."
      )
    );

    return;
  }

  for (const member of members) {
    elements.list.appendChild(renderMember(member));
  }
}

async function loadTeam() {
  elements.refresh.disabled = true;
  elements.refresh.textContent = "Carregando...";
  elements.message.textContent = "Consultando equipe...";

  try {
    const data = await apiRequest(API_TEAM);

    renderTeam(data.equipe || []);

    elements.message.textContent =
      (data.equipe || []).length +
      " membro(s) administrativo(s).";

  } catch (error) {
    console.error("Erro ao carregar equipe:", error);

    elements.list.replaceChildren(
      createElement("p", "team-empty", error.message)
    );

    elements.message.textContent =
      "Não foi possível carregar a equipe.";

  } finally {
    elements.refresh.disabled = false;
    elements.refresh.textContent = "Atualizar equipe";
  }
}

async function searchUsers() {
  const term = elements.search.value.trim();

  if (term.length < 2) {
    elements.searchMessage.textContent =
      "Digite pelo menos 2 caracteres.";

    return;
  }

  elements.searchButton.disabled = true;
  elements.searchButton.textContent = "Pesquisando...";
  elements.searchMessage.textContent = "Buscando usuários...";
  elements.searchResults.replaceChildren();

  try {
    const url = new URL(API_USERS, window.location.origin);

    url.searchParams.set("q", term);
    url.searchParams.set("limit", "50");
    url.searchParams.set("page", "1");

    const data = await apiRequest(url.toString());

    const users = Array.isArray(data.usuarios)
      ? data.usuarios
      : [];

    if (users.length === 0) {
      elements.searchMessage.textContent =
        "Nenhum usuário encontrado.";

      return;
    }

    elements.searchMessage.textContent =
      users.length + " usuário(s) encontrado(s).";

    for (const user of users) {
      elements.searchResults.appendChild(
        renderMember(user)
      );
    }

  } catch (error) {
    console.error("Erro ao pesquisar usuários:", error);
    elements.searchMessage.textContent = error.message;

  } finally {
    elements.searchButton.disabled = false;
    elements.searchButton.textContent = "Pesquisar";
  }
}

async function requestRoleChange(member, select, button) {
  if (!canChangeMember(member)) return;

  const newRole = select.value;

  if (!availableRoles.some(role => role.id === newRole)) {
    elements.searchMessage.textContent =
      "O cargo selecionado não é válido.";

    return;
  }

  if (newRole === member.cargo) return;

  if (
    !isFounder() &&
    !["moderator", "support"].includes(newRole)
  ) {
    elements.searchMessage.textContent =
      "Seu cargo não pode atribuir esse tipo de cargo.";

    return;
  }

  button.disabled = true;
  select.disabled = true;
  button.textContent = "Enviando...";

  try {
    await apiRequest(API_APPROVALS, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        tipo: "role_change",
        user_id: member.id,
        role: newRole
      })
    });

    button.textContent = "Aguardando aprovação";
    select.value = member.cargo;

    elements.searchMessage.textContent =
      "Solicitação enviada para aprovação dos Fundadores.";

  } catch (error) {
    console.error("Erro ao solicitar alteração:", error);

    elements.searchMessage.textContent = error.message;

    button.disabled = false;
    select.disabled = false;
    button.textContent = "Solicitar alteração";
  }
}

async function requestRemoval(member, button) {
  if (!canRemoveMember(member)) return;

  const confirmed = window.confirm(
    "Deseja solicitar a remoção de " +
    (member.nome || member.username || "este usuário") +
    " da equipe administrativa?\n\n" +
    "A conta pessoal será mantida. O cargo será alterado para Usuário somente após aprovação de um Fundador."
  );

  if (!confirmed) return;

  button.disabled = true;
  button.textContent = "Enviando...";

  try {
    await apiRequest(API_APPROVALS, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        tipo: "team_removal",
        user_id: member.id
      })
    });

    button.textContent = "Aguardando aprovação";

    elements.searchMessage.textContent =
      "Solicitação de remoção enviada para aprovação.";

  } catch (error) {
    console.error("Erro ao solicitar remoção:", error);

    elements.searchMessage.textContent = error.message;

    button.disabled = false;
    button.textContent = "Remover da equipe";
  }
}

async function initializePage() {
  try {
    for (const [name, element] of Object.entries(elements)) {
      if (!element) {
        throw new Error(
          "Elemento da página não encontrado: " + name
        );
      }
    }

    const auth = await apiRequest("/api/auth/me");

    if (!auth.usuario) {
      window.location.replace("/login.html");
      return;
    }

    currentUserId = auth.usuario.id;
    currentRole =
      auth.usuario.cargo ||
      auth.usuario.role ||
      null;

    if (!["founder", "admin", "moderator", "support"].includes(currentRole)) {
      showLoadingError(
        "Seu cargo não permite acessar o gerenciamento da equipe."
      );

      return;
    }

    await loadAvailableRoles();

    elements.loading.hidden = true;
    elements.page.hidden = false;

    if (isAdmin()) {
      elements.teamSection.hidden = true;

      elements.searchMessage.textContent =
        "Pesquise usuários e solicite cargos de Moderador ou Suporte.";

      await loadTeam();
      return;
    }

    if (!isFounder()) {
      elements.search.closest(".team-section").hidden = true;
    }

    await loadTeam();

  } catch (error) {
    console.error("Erro ao iniciar a página:", error);

    showLoadingError(
      error.message ||
      "Não foi possível verificar seu acesso."
    );
  }
}

elements.refresh.addEventListener("click", loadTeam);
elements.searchButton.addEventListener("click", searchUsers);

elements.search.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    searchUsers();
  }
});

initializePage();
