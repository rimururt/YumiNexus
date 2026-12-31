
const loading = document.getElementById("team-loading");
const page = document.getElementById("team-page");
const list = document.getElementById("team-list");
const message = document.getElementById("team-message");
const refreshButton = document.getElementById("refresh-team");

const searchInput = document.getElementById("team-user-search");
const searchButton = document.getElementById("search-team-users");
const searchMessage = document.getElementById("team-search-message");
const searchResults = document.getElementById("team-search-results");
const teamSection = document.getElementById("team-members-section");
const searchSection = searchInput?.closest(".team-section");

let currentUserId = null;
let currentRole = null;

const CARGOS = {
  founder: "Fundador",
  admin: "Administrador",
  moderator: "Moderador",
  support: "Suporte",
  user: "Usuário"
};

function criarElemento(tag, classe, texto) {
  const element = document.createElement(tag);
  if (classe) element.className = classe;
  if (texto !== undefined) element.textContent = texto;
  return element;
}

function mostrarErro(texto) {
  loading.hidden = false;
  loading.textContent = texto;
  page.hidden = true;
}

function ehFundador() {
  return currentRole === "founder";
}

function ehAdministrador() {
  return currentRole === "admin";
}

function podeSolicitarAlteracao() {
  return ehFundador() || ehAdministrador();
}

function podeSolicitarRemocao(membro) {
  if (!podeSolicitarAlteracao()) return false;
  if (!membro || membro.cargo === "founder") return false;
  if (membro.protegido === true) return false;
  if (membro.id === currentUserId) return false;

  if (ehFundador()) {
    return ["admin", "moderator", "support"].includes(membro.cargo);
  }

  return ["moderator", "support"].includes(membro.cargo);
}

function criarSeletorCargo(membro) {
  const select = criarElemento("select", "team-role");

  select.setAttribute(
    "aria-label",
    "Cargo de " + (membro.nome || membro.username || "usuário")
  );

  const cargosPermitidos = ehFundador()
    ? ["admin", "moderator", "support"]
    : ["moderator", "support"];

  for (const valor of cargosPermitidos) {
    const option = document.createElement("option");
    option.value = valor;
    option.textContent = CARGOS[valor];
    select.appendChild(option);
  }

  select.value = cargosPermitidos.includes(membro.cargo)
    ? membro.cargo
    : cargosPermitidos[0];

  return select;
}

function renderizarMembro(membro) {
  const item = criarElemento("article", "team-member");
  const info = criarElemento("div", "team-member-info");

  info.appendChild(
    criarElemento(
      "strong",
      "team-member-name",
      membro.nome || "Membro sem nome"
    )
  );

  info.appendChild(
    criarElemento(
      "span",
      "team-member-username",
      membro.username ? "@" + membro.username : "Sem username"
    )
  );

  info.appendChild(
    criarElemento(
      "span",
      "team-member-email",
      membro.email || "E-mail não informado"
    )
  );

  info.appendChild(
    criarElemento(
      "span",
      "team-member-role",
      "Cargo atual: " + (CARGOS[membro.cargo] || membro.cargo || "Usuário")
    )
  );

  const controls = criarElemento("div", "team-member-controls");

  const protegido =
    membro.cargo === "founder" ||
    membro.protegido === true ||
    membro.id === currentUserId;

  if (!podeSolicitarAlteracao()) {
    controls.hidden = true;
  } else if (protegido) {
    controls.appendChild(
      criarElemento(
        "span",
        "team-protected",
        membro.cargo === "founder"
          ? "Fundador protegido"
          : "Sua própria conta"
      )
    );
  } else {
    if (["admin", "moderator", "support"].includes(membro.cargo)) {
      const select = criarSeletorCargo(membro);

      const saveButton = criarElemento(
        "button",
        "team-save",
        "Solicitar alteração"
      );

      saveButton.type = "button";
      saveButton.disabled = select.value === membro.cargo;

      select.addEventListener("change", () => {
        saveButton.disabled = select.value === membro.cargo;
        saveButton.textContent = "Solicitar alteração";
      });

      saveButton.addEventListener("click", () => {
        solicitarAlteracao(membro, select, saveButton);
      });

      controls.append(select, saveButton);
    }

    if (podeSolicitarRemocao(membro)) {
      const removeButton = criarElemento(
        "button",
        "team-remove",
        "Remover da equipe"
      );

      removeButton.type = "button";

      removeButton.addEventListener("click", () => {
        solicitarRemocao(membro, removeButton);
      });

      controls.appendChild(removeButton);
    }
  }

  item.append(info, controls);
  return item;
}

function renderizarEquipe(equipe) {
  list.replaceChildren();

  if (!Array.isArray(equipe) || equipe.length === 0) {
    list.appendChild(
      criarElemento(
        "p",
        "team-empty",
        "Nenhum membro administrativo encontrado."
      )
    );
    return;
  }

  for (const membro of equipe) {
    list.appendChild(renderizarMembro(membro));
  }
}

async function carregarEquipe() {
  refreshButton.disabled = true;
  refreshButton.textContent = "Carregando...";
  message.textContent = "Consultando membros da equipe...";

  try {
    const response = await fetch("/api/admin/team", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(
        data.erro || "Não foi possível carregar a equipe."
      );
    }

    renderizarEquipe(data.equipe);

    message.textContent =
      (data.equipe || []).length +
      " membro(s) administrativo(s).";

  } catch (error) {
    console.error("Erro ao carregar equipe:", error);

    list.replaceChildren(
      criarElemento("p", "team-empty", error.message)
    );

    message.textContent = "Falha ao consultar a equipe.";

  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = "Atualizar equipe";
  }
}

async function pesquisarUsuarios() {
  if (!ehAdministrador() && !ehFundador()) return;
  if (!searchInput) return;

  const busca = searchInput.value.trim();

  if (busca.length < 2) {
    searchMessage.textContent =
      "Digite pelo menos 2 caracteres para pesquisar.";
    return;
  }

  searchButton.disabled = true;
  searchButton.textContent = "Pesquisando...";
  searchMessage.textContent = "Buscando usuários...";
  searchResults.replaceChildren();

  try {
    const url = new URL(
      "/api/admin/users",
      window.location.origin
    );

    url.searchParams.set("q", busca);
    url.searchParams.set("limit", "50");
    url.searchParams.set("page", "1");

    const response = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(
        data.erro || "Não foi possível pesquisar usuários."
      );
    }

    const usuarios = Array.isArray(data.usuarios)
      ? data.usuarios
      : [];

    if (usuarios.length === 0) {
      searchMessage.textContent = "Nenhum usuário encontrado.";
      return;
    }

    searchMessage.textContent =
      usuarios.length + " usuário(s) encontrado(s).";

    for (const usuario of usuarios) {
      searchResults.appendChild(renderizarMembro(usuario));
    }

  } catch (error) {
    console.error("Erro ao pesquisar usuários:", error);
    searchMessage.textContent = error.message;

  } finally {
    searchButton.disabled = false;
    searchButton.textContent = "Pesquisar";
  }
}

async function solicitarAlteracao(membro, select, button) {
  if (!podeSolicitarAlteracao()) return;

  const novoCargo = select.value;

  const cargosPermitidos = ehFundador()
    ? ["admin", "moderator", "support"]
    : ["moderator", "support"];

  if (!cargosPermitidos.includes(novoCargo)) {
    searchMessage.textContent = "Cargo selecionado inválido.";
    return;
  }

  if (
    membro.id === currentUserId ||
    membro.cargo === "founder" ||
    membro.protegido === true
  ) {
    searchMessage.textContent =
      "Não é permitido alterar este membro.";
    return;
  }

  if (novoCargo === membro.cargo) {
    searchMessage.textContent =
      "O usuário já possui esse cargo.";
    return;
  }

  button.disabled = true;
  select.disabled = true;
  button.textContent = "Enviando...";

  try {
    const response = await fetch("/api/admin/approvals", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        tipo: "role_change",
        user_id: membro.id,
        role: novoCargo
      })
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(
        data.erro || "Não foi possível enviar a solicitação."
      );
    }

    searchMessage.textContent =
      "Solicitação enviada para aprovação dos Fundadores.";

    button.textContent = "Aguardando aprovação";
    select.value = membro.cargo;

  } catch (error) {
    console.error("Erro ao solicitar alteração:", error);

    searchMessage.textContent = error.message;
    select.disabled = false;
    button.disabled = false;
    button.textContent = "Solicitar alteração";
  }
}

async function solicitarRemocao(membro, button) {
  if (!podeSolicitarRemocao(membro)) return;

  const confirmar = window.confirm(
    "Solicitar a remoção de " +
    (membro.nome || membro.username || "este usuário") +
    " da equipe administrativa?\n\n" +
    "A conta pessoal será mantida. O cargo será alterado para Usuário somente após aprovação de um fundador."
  );

  if (!confirmar) return;

  button.disabled = true;
  button.textContent = "Enviando...";

  try {
    const response = await fetch("/api/admin/approvals", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        tipo: "team_removal",
        user_id: membro.id
      })
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(
        data.erro || "Não foi possível solicitar a remoção."
      );
    }

    searchMessage.textContent =
      "Solicitação de remoção enviada para aprovação dos Fundadores.";

    message.textContent =
      "Solicitação de remoção enviada para aprovação.";

    button.textContent = "Remoção aguardando aprovação";

  } catch (error) {
    console.error("Erro ao solicitar remoção:", error);

    searchMessage.textContent = error.message;
    button.disabled = false;
    button.textContent = "Remover da equipe";
  }
}

async function iniciarPagina() {
  try {
    if (
      !loading ||
      !page ||
      !list ||
      !message ||
      !refreshButton
    ) {
      throw new Error(
        "A estrutura da página da equipe está incompleta."
      );
    }

    const authResponse = await fetch("/api/auth/me", {
      credentials: "same-origin",
      cache: "no-store"
    });

    const authData = await authResponse.json();

    if (
      !authResponse.ok ||
      !authData.sucesso ||
      !authData.usuario
    ) {
      window.location.replace("/login.html");
      return;
    }

    currentUserId = authData.usuario.id;

    currentRole =
      authData.usuario.cargo || authData.usuario.role || null;

    const cargosPermitidos = [
      "founder",
      "admin",
      "moderator",
      "support"
    ];

    if (!cargosPermitidos.includes(currentRole)) {
      mostrarErro(
        "Seu cargo não permite acessar o gerenciamento da equipe."
      );
      return;
    }

    loading.hidden = true;
    page.hidden = false;

    if (ehAdministrador()) {
      teamSection.hidden = true;
      searchSection.hidden = false;

      searchMessage.textContent =
        "Pesquise usuários e solicite cargos de Moderador ou Suporte. Você também pode solicitar a remoção de membros da equipe.";

      return;
    }

    if (ehFundador()) {
      searchSection.hidden = false;
      teamSection.hidden = false;

      await carregarEquipe();
      return;
    }

    searchSection.hidden = true;
    teamSection.hidden = false;

    message.textContent =
      "Você tem permissão para visualizar os membros da equipe.";

    await carregarEquipe();

  } catch (error) {
    console.error("Erro ao iniciar gerenciamento:", error);

    mostrarErro(
      error.message ||
      "Não foi possível verificar seu acesso. Atualize a página."
    );
  }
}

refreshButton.addEventListener("click", carregarEquipe);

searchButton.addEventListener("click", pesquisarUsuarios);

searchInput.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    pesquisarUsuarios();
  }
});

iniciarPagina();
