
(() => {
  "use strict";

  const API = "/api/admin/reports";

  const elements = {
    loading: document.getElementById("admin-reports-loading"),
    page: document.getElementById("admin-reports-page"),
    message: document.getElementById("admin-reports-message"),
    list: document.getElementById("admin-reports-list"),
    filter: document.getElementById("report-status-filter"),
    refresh: document.getElementById("refresh-reports"),

    total: document.getElementById("total-reports"),
    pending: document.getElementById("pending-reports"),
    reviewing: document.getElementById("reviewing-reports"),
    finished: document.getElementById("finished-reports"),

    detailsSection: document.getElementById("report-details-section"),
    detailsContent: document.getElementById("report-details-content"),
    closeDetails: document.getElementById("close-report-details"),

    management: document.getElementById("report-management"),
    managementStatus: document.getElementById("report-management-status"),
    managementDetails: document.getElementById("report-management-details"),
    saveStatus: document.getElementById("save-report-status"),
    managementMessage: document.getElementById("report-management-message"),

    history: document.getElementById("report-history-list")
  };

  let reports = [];
  let selectedReport = null;
  let canManage = false;

  const statusLabels = {
    pending: "Pendente",
    reviewing: "Em análise",
    resolved: "Resolvida",
    rejected: "Rejeitada"
  };

  const categoryLabels = {
    harassment: "Assédio ou perseguição",
    spam: "Spam",
    inappropriate: "Conteúdo inadequado",
    impersonation: "Falsidade de identidade",
    other: "Outro"
  };

  function createElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) {
      element.className = className;
    }

    if (text !== undefined && text !== null) {
      element.textContent = String(text);
    }

    return element;
  }

  function formatDate(timestamp) {
    if (!timestamp) return "Data não disponível";

    const numeric = Number(timestamp);

    const date = new Date(
      numeric < 100000000000
        ? numeric * 1000
        : numeric
    );

    if (Number.isNaN(date.getTime())) {
      return "Data não disponível";
    }

    return date.toLocaleString("pt-BR");
  }

  function getUserName(user) {
    if (!user) return "Não informado";

    const name = user.nome || "Usuário";
    const username = user.username
      ? ` (@${user.username})`
      : "";

    return `${name}${username}`;
  }

  function setMessage(message, isError = false) {
    elements.message.textContent = message;
    elements.message.style.color = isError
      ? "#ff929c"
      : "#aaa7ba";
  }

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      credentials: "same-origin",
      cache: "no-store",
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

    if (!response.ok || !data.sucesso) {
      throw new Error(
        data.erro || "Não foi possível completar a operação."
      );
    }

    return data;
  }

  function updateStatistics() {
    const pending = reports.filter(
      report => report.status === "pending"
    ).length;

    const reviewing = reports.filter(
      report => report.status === "reviewing"
    ).length;

    const finished = reports.filter(
      report =>
        report.status === "resolved" ||
        report.status === "rejected"
    ).length;

    elements.total.textContent = reports.length;
    elements.pending.textContent = pending;
    elements.reviewing.textContent = reviewing;
    elements.finished.textContent = finished;
  }

  function createReportCard(report) {
    const card = createElement("article", "admin-report-card");

    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute(
      "aria-label",
      `Abrir denúncia de ${getUserName(report.denunciante)}`
    );

    const title = createElement(
      "h3",
      "",
      `Denúncia #${report.id}`
    );

    const meta = createElement("div", "admin-report-meta");

    const status = createElement(
      "span",
      `report-status ${report.status}`,
      statusLabels[report.status] || report.status
    );

    const date = createElement(
      "span",
      "admin-report-date",
      formatDate(report.criada_em)
    );

    meta.append(status, date);

    const reporter = createElement(
      "p",
      "",
      `Denunciante: ${getUserName(report.denunciante)}`
    );

    const target = createElement(
      "p",
      "",
      `Denunciado: ${getUserName(report.denunciado)}`
    );

    const category = createElement(
      "p",
      "",
      `Categoria: ${
        categoryLabels[report.categoria] || report.categoria
      }`
    );

    card.append(title, meta, reporter, target, category);

    card.addEventListener("click", () => {
      openReport(report);
    });

    card.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openReport(report);
      }
    });

    return card;
  }

  function renderReports() {
    elements.list.replaceChildren();

    const filter = elements.filter.value;

    const filtered = filter === "all"
      ? reports
      : reports.filter(report => report.status === filter);

    if (filtered.length === 0) {
      const empty = createElement(
        "article",
        "admin-report-empty"
      );

      empty.append(
        createElement("h3", "", "Nenhuma denúncia encontrada."),
        createElement(
          "p",
          "",
          "Não existem denúncias para este filtro."
        )
      );

      elements.list.appendChild(empty);
      return;
    }

    filtered.forEach(report => {
      elements.list.appendChild(
        createReportCard(report)
      );
    });
  }

  async function loadReports() {
    elements.refresh.disabled = true;
    setMessage("Carregando denúncias...");

    try {
      const data = await apiRequest(API);

      reports = Array.isArray(data.denuncias)
        ? data.denuncias
        : [];

      canManage = Boolean(
        data.permissoes &&
        data.permissoes.gerenciar
      );

      elements.management.hidden = !canManage;

      updateStatistics();
      renderReports();

      setMessage(
        reports.length === 1
          ? "1 denúncia encontrada."
          : `${reports.length} denúncias encontradas.`
      );

      if (selectedReport) {
        const updated = reports.find(
          report => report.id === selectedReport.id
        );

        if (updated) {
          selectedReport = updated;
          renderReportDetails(updated);
        } else {
          closeReport();
        }
      }

      elements.loading.hidden = true;
      elements.page.hidden = false;

    } catch (error) {
      console.error("Erro ao carregar denúncias:", error);

      setMessage(error.message, true);

      if (
        error.message.includes("conectado") ||
        error.message.includes("acesso administrativo") ||
        error.message.includes("permissão")
      ) {
        elements.loading.textContent = error.message;
      } else {
        elements.loading.textContent =
          "Não foi possível carregar a Central de Denúncias.";
      }

    } finally {
      elements.refresh.disabled = false;
    }
  }

  function addDetail(label, value) {
    const item = createElement("div", "report-detail-item");

    item.append(
      createElement("strong", "", label),
      createElement("p", "", value || "Não informado")
    );

    elements.detailsContent.appendChild(item);
  }

  function renderReportDetails(report) {
    elements.detailsContent.replaceChildren();

    addDetail("ID da denúncia", report.id);

    addDetail(
      "Status",
      statusLabels[report.status] || report.status
    );

    addDetail(
      "Denunciante",
      getUserName(report.denunciante)
    );

    addDetail(
      "Usuário denunciado",
      getUserName(report.denunciado)
    );

    addDetail(
      "Categoria",
      categoryLabels[report.categoria] || report.categoria
    );

    addDetail("Descrição", report.descricao);

    addDetail(
      "Responsável pela análise",
      getUserName(report.responsavel)
    );

    addDetail(
      "Data de criação",
      formatDate(report.criada_em)
    );

    addDetail(
      "Última atualização",
      formatDate(report.atualizada_em)
    );

    elements.management.hidden = !canManage;

    if (canManage) {
      elements.managementStatus.value =
        report.status === "pending"
          ? "reviewing"
          : report.status;

      elements.managementDetails.value = "";
      elements.managementMessage.textContent = "";
    }
  }

  async function loadHistory(reportId) {
    elements.history.replaceChildren();

    elements.history.appendChild(
      createElement("p", "", "Carregando histórico...")
    );

    try {
      const data = await apiRequest(
        `${API}?history=${encodeURIComponent(reportId)}`
      );

      elements.history.replaceChildren();

      const history = Array.isArray(data.historico)
        ? data.historico
        : [];

      if (history.length === 0) {
        elements.history.appendChild(
          createElement("p", "", "Nenhum registro no histórico.")
        );
        return;
      }

      history.forEach(item => {
        const entry = createElement(
          "article",
          "report-history-item"
        );

        const action = createElement(
          "strong",
          "",
          item.acao || "Alteração"
        );

        const details = createElement(
          "p",
          "",
          item.detalhes || "Sem observações."
        );

        const responsible = createElement(
          "p",
          "",
          `Responsável: ${
            item.responsavel
              ? getUserName(item.responsavel)
              : "Sistema"
          }`
        );

        const date = createElement(
          "small",
          "",
          formatDate(item.criada_em)
        );

        entry.append(action, details, responsible, date);
        elements.history.appendChild(entry);
      });

    } catch (error) {
      console.error("Erro ao carregar histórico:", error);

      elements.history.replaceChildren(
        createElement(
          "p",
          "",
          "Não foi possível carregar o histórico."
        )
      );
    }
  }

  function openReport(report) {
    selectedReport = report;

    renderReportDetails(report);

    elements.detailsSection.hidden = false;

    loadHistory(report.id);

    elements.detailsSection.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  function closeReport() {
    selectedReport = null;

    elements.detailsSection.hidden = true;
    elements.detailsContent.replaceChildren();
    elements.history.replaceChildren();
    elements.managementDetails.value = "";
    elements.managementMessage.textContent = "";
  }

  async function saveReportStatus() {
    if (!selectedReport || !canManage) return;

    const newStatus = elements.managementStatus.value;
    const details = elements.managementDetails.value.trim();

    if (newStatus === selectedReport.status) {
      elements.managementMessage.textContent =
        "Selecione um status diferente do atual.";
      return;
    }

    if (details.length > 1000) {
      elements.managementMessage.textContent =
        "As observações devem ter no máximo 1000 caracteres.";
      return;
    }

    elements.saveStatus.disabled = true;
    elements.saveStatus.textContent = "Salvando...";
    elements.managementMessage.textContent = "";

    try {
      const data = await apiRequest(API, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          report_id: selectedReport.id,
          status: newStatus,
          details
        })
      });

      elements.managementMessage.textContent =
        data.mensagem || "Denúncia atualizada com sucesso.";

      await loadReports();

      const updated = reports.find(
        report => report.id === selectedReport?.id
      );

      if (updated) {
        selectedReport = updated;
        renderReportDetails(updated);
        await loadHistory(updated.id);
      }

    } catch (error) {
      console.error("Erro ao atualizar denúncia:", error);

      elements.managementMessage.textContent =
        error.message;

    } finally {
      elements.saveStatus.disabled = false;
      elements.saveStatus.textContent = "Salvar alteração";
    }
  }

  elements.filter.addEventListener("change", renderReports);

  elements.refresh.addEventListener("click", loadReports);

  elements.closeDetails.addEventListener(
    "click",
    closeReport
  );

  elements.saveStatus.addEventListener(
    "click",
    saveReportStatus
  );

  loadReports();
})();
