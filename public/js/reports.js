
const authStatus = document.getElementById("auth-status");
const reportsPage = document.getElementById("reports-page");

const reportForm = document.getElementById("report-form");
const reportMessage = document.getElementById("report-message");
const reportsList = document.getElementById("reports-list");

const submitButton = document.getElementById("submit-report");
const usernameInput = document.getElementById("reported-username");
const descriptionInput = document.getElementById("report-description");
const descriptionCounter = document.getElementById("description-counter");

const categoryNames = {
  harassment: "Assédio ou comportamento abusivo",
  spam: "Spam ou divulgação indevida",
  inappropriate: "Conteúdo ou comportamento inadequado",
  impersonation: "Falsidade ideológica ou impersonação",
  other: "Outro motivo"
};

const statusNames = {
  pending: "Pendente",
  reviewing: "Em análise",
  resolved: "Resolvida",
  rejected: "Rejeitada"
};

function showMessage(message, type = "success") {
  reportMessage.textContent = message;
  reportMessage.className = `report-message ${type}`;
  reportMessage.hidden = false;
}

function hideMessage() {
  reportMessage.hidden = true;
  reportMessage.textContent = "";
}

function formatDate(timestamp) {
  if (!timestamp) return "Data indisponível";

  const date = new Date(Number(timestamp) * 1000);

  if (Number.isNaN(date.getTime())) {
    return "Data indisponível";
  }

  return date.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.headers || {})
    }
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (response.status === 401) {
    window.location.href = "/login.html";
    throw new Error("Sua sessão expirou. Entre novamente.");
  }

  if (!response.ok || data.sucesso === false) {
    throw new Error(
      data.erro || "Não foi possível concluir a operação."
    );
  }

  return data;
}

function createReportCard(report) {
  const card = document.createElement("article");
  card.className = "report-card";

  const title = document.createElement("h3");
  title.textContent =
    categoryNames[report.categoria] || "Denúncia";

  const meta = document.createElement("div");
  meta.className = "report-meta";

  const status = document.createElement("span");
  status.className = `report-status ${report.status}`;
  status.textContent =
    statusNames[report.status] || "Status desconhecido";

  const date = document.createElement("span");
  date.className = "report-date";
  date.textContent = `Enviada em ${formatDate(report.criada_em)}`;

  meta.append(status, date);

  const target = document.createElement("p");
  const username = report.denunciado?.username;

  target.textContent = username
    ? `Usuário denunciado: @${username}`
    : `Usuário denunciado: ${report.denunciado?.nome || "Indisponível"}`;

  const description = document.createElement("p");
  description.textContent = report.descricao;

  card.append(title, meta, target, description);

  return card;
}

async function loadReports() {
  reportsList.replaceChildren();

  const loading = document.createElement("article");
  loading.className = "report-empty-state";

  const loadingTitle = document.createElement("h3");
  loadingTitle.textContent = "Carregando denúncias...";

  loading.appendChild(loadingTitle);
  reportsList.appendChild(loading);

  try {
    const data = await apiRequest("/api/reports");

    reportsList.replaceChildren();

    const reports = Array.isArray(data.denuncias)
      ? data.denuncias
      : [];

    if (reports.length === 0) {
      const empty = document.createElement("article");
      empty.className = "report-empty-state";

      const title = document.createElement("h3");
      title.textContent = "Nenhuma denúncia enviada";

      const description = document.createElement("p");
      description.textContent =
        "Quando você enviar uma denúncia, ela aparecerá aqui.";

      empty.append(title, description);
      reportsList.appendChild(empty);

      return;
    }

    reports.forEach(report => {
      reportsList.appendChild(createReportCard(report));
    });

  } catch (error) {
    reportsList.replaceChildren();

    const empty = document.createElement("article");
    empty.className = "report-empty-state";

    const title = document.createElement("h3");
    title.textContent = "Não foi possível carregar";

    const description = document.createElement("p");
    description.textContent = error.message;

    empty.append(title, description);
    reportsList.appendChild(empty);
  }
}

async function checkSession() {
  try {
    const response = await fetch("/api/auth/me", {
      credentials: "same-origin",
      cache: "no-store"
    });

    if (!response.ok) {
      window.location.href = "/login.html";
      return;
    }

    const data = await response.json();

    if (data.sucesso === false) {
      window.location.href = "/login.html";
      return;
    }

    authStatus.hidden = true;
    reportsPage.hidden = false;

    await loadReports();

  } catch {
    authStatus.textContent =
      "Não foi possível verificar sua sessão. Tente novamente.";
  }
}

descriptionInput.addEventListener("input", () => {
  descriptionCounter.textContent =
    descriptionInput.value.length;
});

reportForm.addEventListener("submit", async event => {
  event.preventDefault();

  hideMessage();

  const reportedUsername = usernameInput.value
    .trim()
    .replace(/^@+/, "");

  const category =
    document.getElementById("report-category").value;

  const description =
    descriptionInput.value.trim();

  if (!reportedUsername) {
    showMessage("Informe o nome de usuário denunciado.", "error");
    return;
  }

  if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(reportedUsername)) {
    showMessage(
      "Digite um nome de usuário válido.",
      "error"
    );
    return;
  }

  if (!category) {
    showMessage("Selecione o motivo da denúncia.", "error");
    return;
  }

  if (description.length < 20 || description.length > 2000) {
    showMessage(
      "A descrição deve ter entre 20 e 2000 caracteres.",
      "error"
    );
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Enviando...";

  try {
    const data = await apiRequest("/api/reports", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        reported_username: reportedUsername,
        category,
        description
      })
    });

    showMessage(
      data.mensagem || "Denúncia enviada com sucesso.",
      "success"
    );

    reportForm.reset();
    descriptionCounter.textContent = "0";

    await loadReports();

  } catch (error) {
    showMessage(error.message, "error");

  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Enviar denúncia";
  }
});

checkSession();
