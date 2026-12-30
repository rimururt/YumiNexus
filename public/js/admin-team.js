
const loading = document.getElementById("team-loading");
const page = document.getElementById("team-page");
const list = document.getElementById("team-list");
const message = document.getElementById("team-message");
const refreshButton = document.getElementById("refresh-team");

let currentUserId = null;

const CARGOS = {
  founder: "Fundador",
  admin: "Administrador",
  moderator: "Moderador",
  support: "Suporte"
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

function criarSeletorCargo(membro) {
  const select = criarElemento("select", "team-role");
  select.setAttribute("aria-label", "Cargo de " + membro.nome);

  for (const [valor, nome] of Object.entries(CARGOS)) {
    if (valor === "founder") continue;

    const option = document.createElement("option");
    option.value = valor;
    option.textContent = nome;
    select.appendChild(option);
  }

  select.value = membro.cargo;
  select.dataset.originalRole = membro.cargo;

  return select;
}

function renderizarMembro(membro) {
  const item = criarElemento("article", "team-member");
  const info = criarElemento("div", "team-member-info");

  info.appendChild(
    criarElemento("strong", "team-member-name",
      membro.nome || "Membro sem nome")
  );

  info.appendChild(
    criarElemento("span", "team-member-username",
      membro.username ? "@" + membro.username : "Sem username")
  );

  info.appendChild(
    criarElemento("span", "team-member-email",
      membro.email || "E-mail não informado")
  );

  const controls = criarElemento("div", "team-member-controls");

  const protegido =
    membro.protegido === true ||
    membro.id === currentUserId;

  if (protegido) {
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
    const select = criarSeletorCargo(membro);
    const saveButton = criarElemento(
      "button",
      "team-save",
      "Solicitar alteração"
    );

    saveButton.type = "button";
    saveButton.disabled = true;

    select.addEventListener("change", () => {
      saveButton.disabled =
        select.value === select.dataset.originalRole;
    });

    saveButton.addEventListener("click", () => {
      atualizarCargo(membro, select, saveButton);
    });

    controls.append(select, saveButton);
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
      if (response.status === 401) {
        window.location.replace("/login.html");
        return;
      }

      if (response.status === 403) {
        mostrarErro(
          data.erro || "Apenas os Fundadores podem acessar esta página."
        );
        return;
      }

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

async function atualizarCargo(membro, select, button) {
  const novoCargo = select.value;

  if (!CARGOS[novoCargo] || novoCargo === "founder") {
    message.textContent = "Cargo selecionado inválido.";
    return;
  }

  if (membro.id === currentUserId || membro.protegido) {
    message.textContent = "Este membro está protegido.";
    return;
  }

  button.disabled = true;
  select.disabled = true;
  button.textContent = "Enviando...";

  try {
    const response = await fetch("/api/admin/team", {
      method: "PATCH",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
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

    message.textContent =
      data.mensagem ||
      "Solicitação enviada. Aguarde a aprovação de um fundador.";

    select.value = select.dataset.originalRole;
    select.disabled = false;
    button.textContent = "Solicitação enviada";

  } catch (error) {
    console.error("Erro ao solicitar alteração:", error);

    message.textContent = error.message;
    select.disabled = false;
    button.disabled = false;
    button.textContent = "Solicitar alteração";
  }
}

async function iniciarPagina() {
  try {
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

    loading.hidden = true;
    page.hidden = false;

    await carregarEquipe();

  } catch (error) {
    console.error("Erro ao iniciar gerenciamento da equipe:", error);

    mostrarErro(
      "Não foi possível verificar seu acesso. Atualize a página."
    );
  }
}

refreshButton.addEventListener("click", carregarEquipe);

iniciarPagina();
