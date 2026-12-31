
const API = "/api/admin/approvals";

const elements = {
  pending: document.getElementById("pending-count"),
  approved: document.getElementById("approved-count"),
  rejected: document.getElementById("rejected-count"),
  filter: document.getElementById("approval-filter"),
  refresh: document.getElementById("refresh-approvals"),
  message: document.getElementById("approvals-message"),
  list: document.getElementById("approvals-list"),
  avatar: document.getElementById("profile-avatar")
};

let requests = [];
let currentUser = null;
let loading = false;

function showMessage(message, type = "info") {
  elements.message.textContent = message;
  elements.message.dataset.type = type;
  elements.message.hidden = !message;
}

function formatDate(value) {
  if (!value) return "Data não disponível";

  const date = new Date(
    typeof value === "number"
      ? (value < 1000000000000 ? value * 1000 : value)
      : value
  );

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
    rejected: "Rejeitada"
  };

  return statuses[status] || "Desconhecido";
}

function createElement(tag, className = "", content = "") {
  const element = document.createElement(tag);

  if (className) element.className = className;
  element.textContent = content;

  return element;
}

function addDetail(container, label, value) {
  const line = createElement("p", "approval-detail");
  const strong = createElement("strong", "", `${label}: `);
  const span = createElement("span", "", String(value ?? "Não informado"));

  line.append(strong, span);
  container.appendChild(line);
}

function requestTitle(request) {
  if (request.tipo === "role_change") {
    return "Alteração de cargo";
  }

  if (request.tipo === "module_access") {
    return "Alteração de acesso a módulo";
  }

  return "Solicitação administrativa";
}

function renderRequest(request) {
  const data = request.dados || {};
  const card = createElement("article", "approval-card");

  const header = createElement("div", "approval-card-header");
  const title = createElement("h3", "approval-title", requestTitle(request));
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
    request.solicitante_nome || request.solicitado_por
  );

  addDetail(card, "Data da solicitação", formatDate(request.solicitado_em));

  if (request.tipo === "role_change") {
    addDetail(
      card,
      "Usuário afetado",
      request.alvo_nome || data.nome || data.user_id
    );

    addDetail(card, "Cargo atual", roleName(data.cargo_anterior));
    addDetail(card, "Cargo solicitado", roleName(data.novo_cargo));
  }

  if (request.tipo === "module_access") {
    addDetail(
      card,
      "Usuário afetado",
      request.alvo_nome || data.nome || data.user_id
    );

    addDetail(card, "Módulo", data.modulo || data.module_id);
    addDetail(
      card,
      "Ação",
      data.active ? "Liberar acesso" : "Revogar acesso"
    );

    if (data.expires_at) {
      addDetail(card, "Expiração", formatDate(data.expires_at));
    } else if (data.active) {
      addDetail(card, "Expiração", "Sem prazo definido");
    }
  }

  if (request.status !== "pending") {
    addDetail(
      card,
      "Avaliado por",
      request.avaliador_nome || request.avaliado_por
    );

    addDetail(card, "Data da avaliação", formatDate(request.avaliado_em));

    if (request.observacao) {
      addDetail(card, "Observação", request.observacao);
    }

    return card;
  }

  if (
    currentUser &&
    request.solicitado_por === currentUser.id
  ) {
    card.appendChild(
      createElement(
        "p",
        "approval-warning",
        "Você não pode avaliar sua própria solicitação."
      )
    );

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

async function loadAccount() {
  const response = await fetch("/api/account", {
    credentials: "same-origin",
    headers: { Accept: "application/json" }
  });

  if (response.status === 401) {
    window.location.href = "/login.html";
    return false;
  }

  if (!response.ok) {
    throw new Error("Não foi possível verificar sua conta.");
  }

  const data = await response.json();
  currentUser = data.usuario || null;

  return Boolean(currentUser);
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
      headers: { Accept: "application/json" }
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
      window.location.href = "/login.html";
      return;
    }

    if (response.status === 403) {
      showMessage("Acesso restrito aos fundadores.", "error");
      elements.list.replaceChildren();
      return;
    }

    if (!response.ok) {
      throw new Error(
        data.erro || "Não foi possível carregar as solicitações."
      );
    }

    requests = Array.isArray(data.solicitacoes)
      ? data.solicitacoes
      : [];

    updateCounters();
    renderRequests();
    showMessage("");
  } catch (error) {
    showMessage(error.message, "error");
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

  const action = decision === "approved" ? "aprovar" : "rejeitar";

  if (!window.confirm(`Deseja realmente ${action} esta solicitação?`)) {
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
        data.erro || "Não foi possível avaliar a solicitação."
      );
    }

    showMessage(
      data.mensagem || "Avaliação registrada.",
      "success"
    );

    await loadApprovals();
  } catch (error) {
    showMessage(error.message, "error");
    approveButton.disabled = false;
    rejectButton.disabled = false;
  }
}

async function loadAvatar() {
  if (!elements.avatar) return;

  try {
    const response = await fetch("/api/account/avatar", {
      credentials: "same-origin"
    });

    if (!response.ok) return;

    const data = await response.json();
    const avatarUrl = data.avatar_url || data.avatar || data.url;

    if (avatarUrl) {
      elements.avatar.src = avatarUrl;
    }
  } catch {
    // O avatar é opcional.
  }
}

async function initialize() {
  elements.refresh.addEventListener("click", loadApprovals);
  elements.filter.addEventListener("change", renderRequests);

  try {
    const authenticated = await loadAccount();

    if (!authenticated) return;

    await loadAvatar();
    await loadApprovals();
  } catch (error) {
    showMessage(error.message, "error");
  }
}

initialize();
