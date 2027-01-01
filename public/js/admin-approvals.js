
const API = "/api/admin/approvals";

const elements = {
  pending: document.getElementById("pending-count"),
  approved: document.getElementById("approved-count"),
  rejected: document.getElementById("rejected-count"),
  filter: document.getElementById("approval-filter"),
  refresh: document.getElementById("refresh-approvals"),
  message: document.getElementById("approvals-message"),
  list: document.getElementById("approvals-list"),
  avatar: document.getElementById("approvals-avatar-image"),
  avatarPlaceholder: document.getElementById("approvals-avatar-placeholder"),
  profileName: document.getElementById("approvals-profile-name")
};

let requests = [];
let logs = [];
let currentUser = null;
let loading = false;

function showMessage(message, type = "info") {
  elements.message.textContent = message;
  elements.message.dataset.type = type;
  elements.message.hidden = !message;
}

function formatDate(value) {
  if (!value) return "Data não disponível";

  const date = typeof value === "number"
    ? new Date(value * 1000)
    : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Data não disponível";
  }

  return date.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });
}

function roleName(role) {
  const roles = {
    founder: "Fundador",
    admin: "Administrador",
    moderator: "Moderador",
    support: "Suporte",
    user: "Usuário"
  };

  return roles[role] || role || "Não informado";
}

function statusName(status) {
  const statuses = {
    pending: "Pendente",
    approved: "Aprovada",
    rejected: "Negada"
  };

  return statuses[status] || status || "Desconhecido";
}

function actionName(action) {
  const actions = {
    request_created: "Solicitação criada",
    approved: "Solicitação aprovada",
    rejected: "Solicitação rejeitada"
  };

  return actions[action] || action || "Ação administrativa";
}

function createElement(tag, className = "", text) {
  const element = document.createElement(tag);

  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;

  return element;
}

function getRequestTitle(request) {
  if (request.tipo === "role_change") {
    return "Alteração de cargo";
  }

  if (request.tipo === "team_removal") {
    return "Remoção de membro da equipe";
  }

  if (request.tipo === "module_access") {
    return "Alteração de acesso a módulo";
  }

  return "Solicitação administrativa";
}

function addDetail(container, label, value) {
  const line = createElement("p", "approval-detail");
  const strong = createElement("strong", "", `${label}: `);
  const span = createElement(
    "span",
    "",
    String(value ?? "Não informado")
  );

  line.append(strong, span);
  container.appendChild(line);
}

function getUserName(request, payload) {
  return (
    request.alvo_nome ||
    payload.nome ||
    request.alvo_id ||
    "Usuário não identificado"
  );
}

function renderRequest(request) {
  const payload = request.dados || {};

  const card = createElement("article", "approval-card");
  const header = createElement("div", "approval-card-header");

  const title = createElement(
    "h3",
    "approval-title",
    getRequestTitle(request)
  );

  const status = createElement(
    "span",
    `approval-status status-${request.status}`,
    statusName(request.status)
  );

  header.append(title, status);
  card.appendChild(header);

  addDetail(
    card,
    "Solicitante",
    request.solicitante_nome ||
    request.solicitado_por ||
    "Não identificado"
  );

  addDetail(
    card,
    "Data da solicitação",
    formatDate(request.solicitado_em)
  );

  if (request.tipo === "role_change") {
    addDetail(card, "Usuário afetado", getUserName(request, payload));
    addDetail(card, "Cargo atual", roleName(payload.cargo_anterior));
    addDetail(card, "Cargo solicitado", roleName(payload.novo_cargo));
  }

  if (request.tipo === "team_removal") {
    addDetail(
      card,
      "Membro que será removido",
      getUserName(request, payload)
    );

    addDetail(
      card,
      "Cargo atual",
      roleName(payload.cargo_anterior)
    );

    addDetail(
      card,
      "Cargo após aprovação",
      "Usuário"
    );

    addDetail(
      card,
      "Efeito",
      "O acesso administrativo será removido. A conta pessoal será mantida."
    );
  }

  if (request.tipo === "module_access") {
    addDetail(card, "Usuário afetado", getUserName(request, payload));
    addDetail(
      card,
      "Módulo",
      payload.modulo || payload.module_id || "Não informado"
    );
    addDetail(
      card,
      "Ação",
      payload.active ? "Liberar acesso" : "Revogar acesso"
    );

    if (payload.expires_at) {
      addDetail(card, "Expiração", formatDate(payload.expires_at));
    }
  }

  if (request.status !== "pending") {
    addDetail(
      card,
      "Avaliado por",
      request.avaliador_nome ||
      request.avaliado_por ||
      "Não identificado"
    );

    addDetail(card, "Data da avaliação", formatDate(request.avaliado_em));

    if (request.observacao) {
      addDetail(card, "Observação", request.observacao);
    }

    return card;
  }

  const reviewArea = createElement("div", "approval-review");

  const noteLabel = createElement(
    "label",
    "approval-note-label",
    "Observação (opcional)"
  );

  const note = document.createElement("textarea");
  note.className = "approval-note";
  note.placeholder = "Escreva uma observação sobre esta decisão...";
  note.rows = 3;
  note.maxLength = 500;

  noteLabel.appendChild(note);

  const actions = createElement("div", "approval-actions");

  const approveButton = createElement(
    "button",
    "approval-button approve-button",
    "Aprovar"
  );

  approveButton.type = "button";

  const rejectButton = createElement(
    "button",
    "approval-button reject-button",
    "Rejeitar"
  );

  rejectButton.type = "button";

  approveButton.addEventListener("click", () => {
    reviewRequest(
      request.id,
      "approved",
      note.value,
      approveButton,
      rejectButton
    );
  });

  rejectButton.addEventListener("click", () => {
    reviewRequest(
      request.id,
      "rejected",
      note.value,
      approveButton,
      rejectButton
    );
  });

  actions.append(approveButton, rejectButton);
  reviewArea.append(noteLabel, actions);
  card.appendChild(reviewArea);

  return card;
}

function updateCounters() {
  elements.pending.textContent = requests.filter(
    item => item.status === "pending"
  ).length;

  elements.approved.textContent = requests.filter(
    item => item.status === "approved"
  ).length;

  elements.rejected.textContent = requests.filter(
    item => item.status === "rejected"
  ).length;
}

function renderRequests() {
  elements.list.replaceChildren();

  const filter = elements.filter.value;

  const filtered = requests.filter(request => {
    return filter === "all" || request.status === filter;
  });

  if (!filtered.length) {
    elements.list.appendChild(
      createElement(
        "div",
        "approval-empty",
        "Nenhuma solicitação encontrada."
      )
    );

    return;
  }

  filtered.forEach(request => {
    elements.list.appendChild(renderRequest(request));
  });
}

function renderLogs() {
  const container = document.getElementById("approval-logs-list");

  if (!container) return;

  container.replaceChildren();

  const logFilter = document.getElementById("approval-log-filter");
  const filter = logFilter ? logFilter.value : "all";

  const filteredLogs = logs.filter(log => {
    if (filter === "all") return true;
    if (filter === "created") return log.acao === "request_created";
    if (filter === "approved") return log.acao === "approved";
    if (filter === "rejected") return log.acao === "rejected";

    return true;
  });

  if (!filteredLogs.length) {
    container.appendChild(
      createElement(
        "div",
        "approval-empty",
        "Nenhum registro encontrado para este filtro."
      )
    );

    return;
  }

  filteredLogs.forEach(log => {
    const card = createElement("article", "approval-log-card");

    const header = createElement("div", "approval-log-header");

    header.append(
      createElement("strong", "", actionName(log.acao)),
      createElement(
        "span",
        "approval-log-date",
        formatDate(log.criado_em)
      )
    );

    card.appendChild(header);

    addDetail(
      card,
      "Responsável",
      log.ator_nome || log.ator_id || "Não identificado"
    );

    addDetail(
      card,
      "Usuário afetado",
      log.alvo_nome || log.alvo_id || "Não identificado"
    );

    if (log.request_id) {
      addDetail(card, "Solicitação", log.request_id);
    }

    const details = log.detalhes || {};

    if (details.request_type === "team_removal") {
      addDetail(card, "Tipo", "Remoção da equipe administrativa");
    }

    if (details.note) {
      addDetail(card, "Observação", details.note);
    }

    if (log.antes !== null && log.antes !== undefined) {
      addDetail(
        card,
        "Estado anterior",
        typeof log.antes === "object"
          ? JSON.stringify(log.antes)
          : log.antes
      );
    }

    if (log.depois !== null && log.depois !== undefined) {
      addDetail(
        card,
        "Estado posterior",
        typeof log.depois === "object"
          ? JSON.stringify(log.depois)
          : log.depois
      );
    }

    container.appendChild(card);
  });
}

async function loadProfile() {
  try {
    const response = await fetch("/api/account", {
      credentials: "same-origin",
      headers: {
        Accept: "application/json"
      }
    });

    if (!response.ok) {
      elements.profileName.textContent = "Fundador";
      return;
    }

    const data = await response.json();
    const user = data.usuario || data.user || null;

    if (!user) {
      elements.profileName.textContent = "Fundador";
      return;
    }

    currentUser = user;

    elements.profileName.textContent =
      user.nome ||
      user.display_name ||
      user.username ||
      "Fundador";

    const avatarUrl =
      user.avatar_url ||
      user.avatar ||
      user.photo_url ||
      null;

    if (avatarUrl) {
      elements.avatar.src = avatarUrl;
      elements.avatar.hidden = false;
      elements.avatarPlaceholder.hidden = true;
    }

  } catch (error) {
    console.error("Erro ao carregar perfil:", error);
    elements.profileName.textContent = "Fundador";
  }
}

async function loadLogs() {
  const container = document.getElementById("approval-logs-list");

  if (!container) return;

  try {
    const response = await fetch(`${API}?view=logs`, {
      credentials: "same-origin",
      headers: {
        Accept: "application/json"
      }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.erro || "Não foi possível carregar os logs."
      );
    }

    logs = Array.isArray(data.logs) ? data.logs : [];
    renderLogs();

  } catch (error) {
    console.error("Erro ao carregar logs:", error);

    container.replaceChildren(
      createElement(
        "p",
        "approval-empty",
        error.message || "Erro ao carregar os logs."
      )
    );
  }
}

async function loadApprovals() {
  if (loading) return;

  loading = true;
  elements.refresh.disabled = true;

  showMessage("Carregando solicitações...");

  try {
    const response = await fetch(API, {
      method: "GET",
      credentials: "same-origin",
      headers: {
        Accept: "application/json"
      }
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
      window.location.href = "/login.html";
      return;
    }

    if (response.status === 403) {
      showMessage(
        data.erro || "Acesso restrito aos Fundadores.",
        "error"
      );

      elements.list.replaceChildren();
      return;
    }

    if (!response.ok) {
      throw new Error(
        data.erro ||
        data.mensagem ||
        data.message ||
        `Erro ao carregar solicitações (HTTP ${response.status}).`
      );
    }

    requests = Array.isArray(data.solicitacoes)
      ? data.solicitacoes
      : [];

    updateCounters();
    renderRequests();
    showMessage("");

    await loadLogs();

  } catch (error) {
    console.error("Erro ao carregar aprovações:", error);

    showMessage(
      error.message || "Erro ao carregar as solicitações.",
      "error"
    );

  } finally {
    loading = false;
    elements.refresh.disabled = false;
  }
}

async function reviewRequest(
  id,
  decision,
  note,
  approveButton,
  rejectButton
) {
  if (!id) {
    showMessage("Identificador da solicitação inválido.", "error");
    return;
  }

  const action = decision === "approved" ? "aprovar" : "negar";

  if (!window.confirm(
    `Deseja realmente ${action} esta solicitação?`
  )) {
    return;
  }

  approveButton.disabled = true;
  rejectButton.disabled = true;

  try {
    const response = await fetch(API, {
      method: "PATCH",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({
        request_id: id,
        decision,
        note: note.trim()
      })
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
      window.location.href = "/login.html";
      return;
    }

    if (!response.ok) {
      throw new Error(
        data.erro ||
        data.mensagem ||
        data.message ||
        "Não foi possível avaliar a solicitação."
      );
    }

    showMessage(
      data.mensagem || "Avaliação registrada.",
      "success"
    );

    await loadApprovals();

  } catch (error) {
    showMessage(
      error.message || "Erro ao avaliar a solicitação.",
      "error"
    );

    approveButton.disabled = false;
    rejectButton.disabled = false;
  }
}

async function initialize() {
  elements.refresh.addEventListener("click", loadApprovals);
  elements.filter.addEventListener("change", renderRequests);

  const logFilter = document.getElementById("approval-log-filter");

  if (logFilter) {
    logFilter.addEventListener("change", renderLogs);
  }

  const refreshLogs = document.getElementById("refresh-logs");

  if (refreshLogs) {
    refreshLogs.addEventListener("click", loadLogs);
  }

  await loadProfile();
  await loadApprovals();
}

initialize();
