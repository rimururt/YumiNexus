
(() => {
  "use strict";

  const API = "/api/admin/tickets";

  const el = {
    loading: document.getElementById("admin-tickets-loading"),
    page: document.getElementById("admin-tickets-page"),
    message: document.getElementById("admin-tickets-message"),
    list: document.getElementById("admin-tickets-list"),

    statusFilter: document.getElementById("ticket-status-filter"),
    categoryFilter: document.getElementById("ticket-category-filter"),
    refresh: document.getElementById("refresh-tickets"),

    total: document.getElementById("total-tickets"),
    open: document.getElementById("open-tickets"),
    progress: document.getElementById("progress-tickets"),
    waiting: document.getElementById("waiting-tickets"),

    conversation: document.getElementById("ticket-conversation-section"),
    conversationTitle: document.getElementById("ticket-conversation-title"),
    conversationInfo: document.getElementById("ticket-conversation-info"),
    closeConversation: document.getElementById("close-ticket-conversation"),

    management: document.querySelector(".ticket-management"),
    managementStatus: document.getElementById("ticket-management-status"),
    managementMessage: document.getElementById("ticket-management-message"),
    assume: document.getElementById("assume-ticket"),
    saveStatus: document.getElementById("save-ticket-status"),

    messages: document.getElementById("ticket-messages"),
    replyForm: document.getElementById("ticket-reply-form"),
    reply: document.getElementById("ticket-reply"),
    sendReply: document.getElementById("send-ticket-reply")
  };

  let tickets = [];
  let selectedTicket = null;
  let canManage = false;
  let loadingMessages = false;

  const statusLabels = {
    open: "Aberto",
    in_progress: "Em atendimento",
    waiting_user: "Aguardando usuário",
    resolved: "Resolvido",
    closed: "Encerrado"
  };

  const categoryLabels = {
    report: "Denúncia",
    question: "Dúvida",
    suggestion: "Sugestão",
    feedback: "Feedback",
    support: "Suporte técnico"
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
    el.message.textContent = message;
    el.message.style.color = isError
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
      throw new Error(
        "O servidor retornou uma resposta inválida."
      );
    }

    if (response.status === 401) {
      window.location.replace("/login.html");
      throw new Error("Sua sessão expirou.");
    }

    if (!response.ok || !data.sucesso) {
      throw new Error(
        data.erro || "Não foi possível completar a operação."
      );
    }

    return data;
  }

  function updateStatistics() {
    el.total.textContent = tickets.length;

    el.open.textContent = tickets.filter(
      ticket => ticket.status === "open"
    ).length;

    el.progress.textContent = tickets.filter(
      ticket => ticket.status === "in_progress"
    ).length;

    el.waiting.textContent = tickets.filter(
      ticket => ticket.status === "waiting_user"
    ).length;
  }

  function createTicketCard(ticket) {
    const card = createElement(
      "article",
      "admin-ticket-card"
    );

    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute(
      "aria-label",
      `Abrir atendimento: ${ticket.assunto}`
    );

    const title = createElement(
      "h3",
      "",
      ticket.assunto || "Atendimento sem assunto"
    );

    const meta = createElement(
      "div",
      "admin-ticket-meta"
    );

    const status = createElement(
      "span",
      `ticket-status ${ticket.status}`,
      statusLabels[ticket.status] || ticket.status
    );

    const category = createElement(
      "span",
      "ticket-category",
      categoryLabels[ticket.categoria] ||
        ticket.categoria
    );

    const date = createElement(
      "span",
      "ticket-date",
      formatDate(ticket.atualizado_em)
    );

    meta.append(status, category, date);

    const requester = createElement(
      "p",
      "",
      `Solicitante: ${getUserName(ticket.usuario)}`
    );

    const assigned = createElement(
      "p",
      "",
      `Responsável: ${getUserName(ticket.responsavel)}`
    );

    const lastMessage = createElement(
      "p",
      "",
      `Última mensagem: ${
        ticket.ultima_mensagem || "Nenhuma mensagem"
      }`
    );

    const count = createElement(
      "p",
      "",
      `${Number(ticket.total_mensagens || 0)} mensagem(ns)`
    );

    card.append(
      title,
      meta,
      requester,
      assigned,
      lastMessage,
      count
    );

    card.addEventListener("click", () => {
      openTicket(ticket);
    });

    card.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openTicket(ticket);
      }
    });

    return card;
  }

  function renderTickets() {
    el.list.replaceChildren();

    const status = el.statusFilter.value;
    const category = el.categoryFilter.value;

    const filtered = tickets.filter(ticket => {
      const statusMatches =
        status === "all" || ticket.status === status;

      const categoryMatches =
        category === "all" ||
        ticket.categoria === category;

      return statusMatches && categoryMatches;
    });

    if (filtered.length === 0) {
      const empty = createElement(
        "article",
        "admin-ticket-empty"
      );

      empty.append(
        createElement(
          "h3",
          "",
          "Nenhum atendimento encontrado."
        ),
        createElement(
          "p",
          "",
          "Não existem atendimentos para os filtros selecionados."
        )
      );

      el.list.appendChild(empty);
      return;
    }

    filtered.forEach(ticket => {
      el.list.appendChild(createTicketCard(ticket));
    });
  }

  async function loadTickets() {
    el.refresh.disabled = true;
    setMessage("Carregando atendimentos...");

    try {
      const params = new URLSearchParams();

      if (el.statusFilter.value !== "all") {
        params.set("status", el.statusFilter.value);
      }

      if (el.categoryFilter.value !== "all") {
        params.set("category", el.categoryFilter.value);
      }

      const query = params.toString();

      const data = await apiRequest(
        query ? `${API}?${query}` : API
      );

      tickets = Array.isArray(data.atendimentos)
        ? data.atendimentos
        : [];

      canManage = Boolean(
        data.permissoes &&
        data.permissoes.gerenciar
      );

      el.management.hidden = !canManage;
      el.replyForm.hidden = !canManage;

      updateStatistics();
      renderTickets();

      setMessage(
        tickets.length === 1
          ? "1 atendimento encontrado."
          : `${tickets.length} atendimentos encontrados.`
      );

      if (selectedTicket) {
        const updated = tickets.find(
          ticket => ticket.id === selectedTicket.id
        );

        if (updated) {
          selectedTicket = updated;
          renderTicketInfo(updated);

          if (
            updated.status === "resolved" ||
            updated.status === "closed"
          ) {
            el.replyForm.hidden = true;
          } else {
            el.replyForm.hidden = !canManage;
          }
        } else {
          closeTicket();
        }
      }

      el.loading.hidden = true;
      el.page.hidden = false;

    } catch (error) {
      console.error(
        "Erro ao carregar atendimentos:",
        error
      );

      setMessage(error.message, true);

      el.loading.textContent = error.message;

    } finally {
      el.refresh.disabled = false;
    }
  }

  function addInfo(label, value) {
    const item = createElement(
      "div",
      "ticket-info-item"
    );

    item.append(
      createElement("strong", "", label),
      createElement("p", "", value || "Não informado")
    );

    el.conversationInfo.appendChild(item);
  }

  function renderTicketInfo(ticket) {
    el.conversationTitle.textContent =
      ticket.assunto || "Atendimento";

    el.conversationInfo.replaceChildren();

    addInfo("ID do atendimento", ticket.id);

    addInfo(
      "Solicitante",
      getUserName(ticket.usuario)
    );

    addInfo(
      "Categoria",
      categoryLabels[ticket.categoria] ||
        ticket.categoria
    );

    addInfo(
      "Status",
      statusLabels[ticket.status] || ticket.status
    );

    addInfo(
      "Responsável",
      getUserName(ticket.responsavel)
    );

    addInfo(
      "Criado em",
      formatDate(ticket.criado_em)
    );

    el.managementStatus.value = ticket.status;
    el.managementMessage.textContent = "";

    const finished =
      ticket.status === "resolved" ||
      ticket.status === "closed";

    el.management.hidden = !canManage;
    el.replyForm.hidden = !canManage || finished;
  }

  function renderMessages(messages) {
    el.messages.replaceChildren();

    if (!messages.length) {
      el.messages.appendChild(
        createElement(
          "p",
          "",
          "Nenhuma mensagem encontrada."
        )
      );

      return;
    }

    messages.forEach(message => {
      const isStaff = message.tipo === "staff";

      const item = createElement(
        "article",
        `ticket-message ${isStaff ? "staff" : "user"}`
      );

      const header = createElement(
        "div",
        "ticket-message-header"
      );

      const senderName = isStaff
        ? "Equipe Yumi Nexus"
        : getUserName(message.remetente);

      header.append(
        createElement("strong", "", senderName),
        createElement(
          "small",
          "",
          formatDate(message.criada_em)
        )
      );

      const content = createElement(
        "p",
        "",
        message.mensagem
      );

      item.append(header, content);
      el.messages.appendChild(item);
    });

    el.messages.scrollTop = el.messages.scrollHeight;
  }

  async function loadMessages(ticketId) {
    if (loadingMessages) return;

    loadingMessages = true;

    el.messages.replaceChildren(
      createElement("p", "", "Carregando conversa...")
    );

    try {
      const data = await apiRequest(
        `${API}/${encodeURIComponent(ticketId)}/messages`
      );

      renderMessages(
        Array.isArray(data.mensagens)
          ? data.mensagens
          : []
      );

    } catch (error) {
      console.error(
        "Erro ao carregar conversa:",
        error
      );

      el.messages.replaceChildren(
        createElement("p", "", error.message)
      );

    } finally {
      loadingMessages = false;
    }
  }

  function openTicket(ticket) {
    selectedTicket = ticket;

    renderTicketInfo(ticket);

    el.conversation.hidden = false;

    loadMessages(ticket.id);

    el.conversation.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  function closeTicket() {
    selectedTicket = null;

    el.conversation.hidden = true;
    el.conversationInfo.replaceChildren();
    el.messages.replaceChildren();
    el.reply.value = "";
    el.managementMessage.textContent = "";
  }

  async function saveTicketChanges(changes) {
    if (!selectedTicket || !canManage) return;

    const ticketId = selectedTicket.id;

    el.saveStatus.disabled = true;
    el.assume.disabled = true;
    el.managementMessage.textContent = "";

    try {
      const data = await apiRequest(
        `${API}/${encodeURIComponent(ticketId)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(changes)
        }
      );

      el.managementMessage.textContent =
        data.mensagem || "Atendimento atualizado.";

      await loadTickets();

      const updated = tickets.find(
        ticket => ticket.id === ticketId
      );

      if (updated) {
        selectedTicket = updated;
        renderTicketInfo(updated);
      }

    } catch (error) {
      console.error(
        "Erro ao atualizar atendimento:",
        error
      );

      el.managementMessage.textContent =
        error.message;

    } finally {
      el.saveStatus.disabled = false;
      el.assume.disabled = false;
    }
  }

  async function assumeTicket() {
    if (!selectedTicket || !canManage) return;

    await saveTicketChanges({
      assumir: true
    });
  }

  async function changeTicketStatus() {
    if (!selectedTicket || !canManage) return;

    const status = el.managementStatus.value;

    if (status === selectedTicket.status) {
      el.managementMessage.textContent =
        "Selecione um status diferente do atual.";
      return;
    }

    await saveTicketChanges({
      status
    });
  }

  async function sendReply(event) {
    event.preventDefault();

    if (!selectedTicket || !canManage) return;

    const message = el.reply.value.trim();

    if (!message) {
      el.managementMessage.textContent =
        "Digite uma mensagem antes de enviar.";
      return;
    }

    if (message.length > 4000) {
      el.managementMessage.textContent =
        "A mensagem deve ter no máximo 4000 caracteres.";
      return;
    }

    if (
      selectedTicket.status === "resolved" ||
      selectedTicket.status === "closed"
    ) {
      el.managementMessage.textContent =
        "Este atendimento está encerrado.";
      return;
    }

    const ticketId = selectedTicket.id;

    el.sendReply.disabled = true;
    el.sendReply.textContent = "Enviando...";

    try {
      const data = await apiRequest(
        `${API}/${encodeURIComponent(ticketId)}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ message })
        }
      );

      el.reply.value = "";

      el.managementMessage.textContent =
        data.mensagem || "Resposta enviada.";

      await loadTickets();

      const updated = tickets.find(
        ticket => ticket.id === ticketId
      );

      if (updated) {
        selectedTicket = updated;
        renderTicketInfo(updated);
      }

      await loadMessages(ticketId);

    } catch (error) {
      console.error(
        "Erro ao enviar resposta:",
        error
      );

      el.managementMessage.textContent =
        error.message;

    } finally {
      el.sendReply.disabled = false;
      el.sendReply.textContent = "Enviar resposta";
    }
  }

  el.statusFilter.addEventListener(
    "change",
    renderTickets
  );

  el.categoryFilter.addEventListener(
    "change",
    renderTickets
  );

  el.refresh.addEventListener(
    "click",
    loadTickets
  );

  el.closeConversation.addEventListener(
    "click",
    closeTicket
  );

  el.assume.addEventListener(
    "click",
    assumeTicket
  );

  el.saveStatus.addEventListener(
    "click",
    changeTicketStatus
  );

  el.replyForm.addEventListener(
    "submit",
    sendReply
  );

  loadTickets();
})();
