
(() => {
  "use strict";

  const API = "/api/tickets";

  const el = {
    loading: document.getElementById("tickets-loading"),
    page: document.getElementById("tickets-page"),

    createForm: document.getElementById("ticket-create-form"),
    category: document.getElementById("ticket-category"),
    subject: document.getElementById("ticket-subject"),
    firstMessage: document.getElementById("ticket-first-message"),
    createButton: document.getElementById("ticket-create-button"),
    createMessage: document.getElementById("ticket-create-message"),

    ticketsMessage: document.getElementById("my-tickets-message"),
    ticketsList: document.getElementById("my-tickets-list"),
    refresh: document.getElementById("refresh-my-tickets"),

    conversation: document.getElementById("user-ticket-conversation"),
    conversationTitle: document.getElementById("user-ticket-title"),
    conversationStatus: document.getElementById("user-ticket-status"),
    conversationInfo: document.getElementById("user-ticket-info"),
    messages: document.getElementById("user-ticket-messages"),

    replyForm: document.getElementById("user-ticket-reply-form"),
    reply: document.getElementById("user-ticket-reply"),
    sendButton: document.getElementById("user-ticket-send"),
    closeConversation: document.getElementById("close-user-ticket")
  };

  let tickets = [];
  let selectedTicket = null;
  let sendingMessage = false;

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

  function showCreateMessage(message, type = "success") {
    el.createMessage.textContent = message;
    el.createMessage.className = `ticket-feedback ${type}`;
    el.createMessage.hidden = false;
  }

  function renderTicketCard(ticket) {
    const card = createElement(
      "article",
      "user-ticket-card"
    );

    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute(
      "aria-label",
      `Abrir atendimento ${ticket.assunto}`
    );

    const title = createElement(
      "h3",
      "",
      ticket.assunto || "Atendimento sem assunto"
    );

    const meta = createElement("div", "user-ticket-meta");

    meta.append(
      createElement(
        "span",
        `user-ticket-status-badge ${ticket.status}`,
        statusLabels[ticket.status] || ticket.status
      ),
      createElement(
        "span",
        "user-ticket-category",
        categoryLabels[ticket.categoria] || ticket.categoria
      ),
      createElement(
        "span",
        "user-ticket-date",
        formatDate(ticket.atualizado_em)
      )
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

    card.append(title, meta, lastMessage, count);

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
    el.ticketsList.replaceChildren();

    if (tickets.length === 0) {
      const empty = createElement("article", "ticket-empty-state");

      empty.append(
        createElement("h3", "", "Você ainda não abriu atendimentos."),
        createElement(
          "p",
          "",
          "Quando abrir uma solicitação, ela aparecerá aqui."
        )
      );

      el.ticketsList.appendChild(empty);
      return;
    }

    tickets.forEach(ticket => {
      el.ticketsList.appendChild(renderTicketCard(ticket));
    });
  }

  async function loadTickets() {
    el.refresh.disabled = true;
    el.ticketsMessage.textContent = "Carregando atendimentos...";

    try {
      const data = await apiRequest(API);

      tickets = Array.isArray(data.atendimentos)
        ? data.atendimentos
        : [];

      renderTickets();

      el.ticketsMessage.textContent =
        tickets.length === 1
          ? "Você possui 1 atendimento."
          : `Você possui ${tickets.length} atendimentos.`;

      if (selectedTicket) {
        const updated = tickets.find(
          ticket => ticket.id === selectedTicket.id
        );

        if (updated) {
          selectedTicket = updated;
          renderTicketInfo(updated);
        } else {
          closeTicket();
        }
      }

      el.loading.hidden = true;
      el.page.hidden = false;

    } catch (error) {
      console.error("Erro ao carregar atendimentos:", error);

      el.ticketsMessage.textContent = error.message;
      el.loading.textContent = error.message;

    } finally {
      el.refresh.disabled = false;
    }
  }

  async function createTicket(event) {
    event.preventDefault();

    const category = el.category.value;
    const subject = el.subject.value.trim();
    const message = el.firstMessage.value.trim();

    if (!category || !subject || !message) {
      showCreateMessage(
        "Preencha todos os campos.",
        "error"
      );
      return;
    }

    if (subject.length < 3 || subject.length > 120) {
      showCreateMessage(
        "O assunto deve ter entre 3 e 120 caracteres.",
        "error"
      );
      return;
    }

    if (message.length < 10 || message.length > 4000) {
      showCreateMessage(
        "A descrição deve ter entre 10 e 4000 caracteres.",
        "error"
      );
      return;
    }

    el.createButton.disabled = true;
    el.createButton.textContent = "Abrindo atendimento...";

    try {
      const data = await apiRequest(API, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          category,
          subject,
          message
        })
      });

      el.createForm.reset();

      showCreateMessage(
        data.mensagem || "Atendimento aberto com sucesso.",
        "success"
      );

      await loadTickets();

      if (data.atendimento) {
        const created = tickets.find(
          ticket => ticket.id === data.atendimento.id
        );

        if (created) {
          openTicket(created);
        }
      }

    } catch (error) {
      console.error("Erro ao abrir atendimento:", error);

      showCreateMessage(error.message, "error");

    } finally {
      el.createButton.disabled = false;
      el.createButton.textContent = "Abrir atendimento";
    }
  }

  function addInfo(label, value) {
    const item = createElement(
      "div",
      "user-ticket-info-item"
    );

    item.append(
      createElement("strong", "", `${label}: `),
      createElement("span", "", value || "Não informado")
    );

    el.conversationInfo.appendChild(item);
  }

  function renderTicketInfo(ticket) {
    el.conversationTitle.textContent =
      ticket.assunto || "Atendimento";

    el.conversationStatus.textContent =
      statusLabels[ticket.status] || ticket.status;

    el.conversationInfo.replaceChildren();

    addInfo("Categoria", categoryLabels[ticket.categoria] || ticket.categoria);
    addInfo("Status", statusLabels[ticket.status] || ticket.status);
    addInfo("Criado em", formatDate(ticket.criado_em));

    const finished =
      ticket.status === "resolved" ||
      ticket.status === "closed";

    el.replyForm.hidden = finished;

    if (finished) {
      el.reply.value = "";
    }
  }

  function renderMessages(messages) {
    el.messages.replaceChildren();

    if (messages.length === 0) {
      el.messages.appendChild(
        createElement("p", "", "Nenhuma mensagem encontrada.")
      );
      return;
    }

    messages.forEach(message => {
      const isStaff = message.tipo === "staff";

      const item = createElement(
        "article",
        `user-ticket-message ${isStaff ? "staff" : "user"}`
      );

      const header = createElement(
        "div",
        "user-ticket-message-header"
      );

      const sender = isStaff
        ? "Equipe Yumi Nexus"
        : message.remetente?.nome || "Você";

      header.append(
        createElement("strong", "", sender),
        createElement(
          "small",
          "",
          formatDate(message.criada_em)
        )
      );

      item.append(
        header,
        createElement("p", "", message.mensagem)
      );

      el.messages.appendChild(item);
    });

    el.messages.scrollTop = el.messages.scrollHeight;
  }

  async function loadMessages(ticketId) {
    el.messages.replaceChildren(
      createElement("p", "", "Carregando conversa...")
    );

    try {
      const data = await apiRequest(
        `${API}/${encodeURIComponent(ticketId)}/messages`
      );

      if (!selectedTicket || selectedTicket.id !== ticketId) {
        return;
      }

      renderMessages(
        Array.isArray(data.mensagens)
          ? data.mensagens
          : []
      );

    } catch (error) {
      console.error("Erro ao carregar conversa:", error);

      el.messages.replaceChildren(
        createElement("p", "", error.message)
      );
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
  }

  async function sendMessage(event) {
    event.preventDefault();

    if (!selectedTicket || sendingMessage) return;

    const message = el.reply.value.trim();

    if (!message) {
      return;
    }

    if (message.length > 4000) {
      alert("A mensagem deve ter no máximo 4000 caracteres.");
      return;
    }

    if (
      selectedTicket.status === "resolved" ||
      selectedTicket.status === "closed"
    ) {
      return;
    }

    sendingMessage = true;
    el.sendButton.disabled = true;
    el.sendButton.textContent = "Enviando...";

    const ticketId = selectedTicket.id;

    try {
      await apiRequest(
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
      console.error("Erro ao enviar mensagem:", error);
      alert(error.message);

    } finally {
      sendingMessage = false;
      el.sendButton.disabled = false;
      el.sendButton.textContent = "Enviar mensagem";
    }
  }

  el.createForm.addEventListener("submit", createTicket);
  el.refresh.addEventListener("click", loadTickets);
  el.replyForm.addEventListener("submit", sendMessage);
  el.closeConversation.addEventListener("click", closeTicket);

  loadTickets();
})();
