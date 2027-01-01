
const API = "/api/admin/modules/access";

const userSelect = document.getElementById("user-select");
const moduleSelect = document.getElementById("module-select");
const expiration = document.getElementById("expiration");
const message = document.getElementById("message");
const accessList = document.getElementById("access-list");
const userSearch = document.getElementById("user-search");
const accessSearch = document.getElementById("access-search");
const searchCount = document.getElementById("search-count");

let dados = {
  usuarios: [],
  modulos: [],
  acessos: []
};

function mostrarMensagem(texto) {
  if (message) message.textContent = texto;
}

function formatarData(timestamp) {
  if (!timestamp) return "Sem expiração";
  return new Date(timestamp * 1000).toLocaleString("pt-BR");
}

function normalizar(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function mostrarAvatar(dataUrl) {
  const image = document.getElementById("admin-avatar-image");
  const placeholder = document.getElementById("admin-avatar-placeholder");

  if (!image || !placeholder) return;

  if (dataUrl) {
    image.src = dataUrl;
    image.hidden = false;
    placeholder.hidden = true;

    image.onerror = () => {
      image.hidden = true;
      placeholder.hidden = false;
    };
  } else {
    image.removeAttribute("src");
    image.hidden = true;
    placeholder.hidden = false;
  }
}

async function carregarPerfil() {
  const response = await fetch("/api/auth/me", {
    credentials: "same-origin",
    cache: "no-store"
  });

  const data = await response.json();

  if (!response.ok || !data.sucesso || !data.usuario) {
    window.location.replace("/login.html");
    return false;
  }

  const profileName = document.getElementById("admin-profile-name");

  if (profileName) {
    profileName.textContent = data.usuario.nome || "Usuário";
  }

  try {
    const avatarResponse = await fetch("/api/account/avatar", {
      credentials: "same-origin",
      cache: "no-store"
    });

    if (avatarResponse.ok) {
      const avatarData = await avatarResponse.json();

      if (avatarData.sucesso) {
        mostrarAvatar(avatarData.avatar || null);
      }
    }
  } catch (error) {
    console.error("Erro ao carregar foto:", error);
  }

  return true;
}

async function carregarDados() {
  try {
    const response = await fetch(API, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store"
    });

    const result = await response.json();

    if (response.status === 401) {
      window.location.replace("/login.html");
      return;
    }

    if (response.status === 403) {
      mostrarMensagem("Acesso restrito aos fundadores.");
      return;
    }

    if (!response.ok || !result.sucesso) {
      throw new Error(result.erro || "Erro ao carregar dados.");
    }

    dados = result;

    preencherUsuarios();
    preencherModulos();
    renderizarAcessos();

    mostrarMensagem("Dados carregados. Selecione um usuário e um módulo.");
  } catch (error) {
    mostrarMensagem(error.message);
    console.error("Erro ao carregar permissões:", error);
  }
}

function preencherUsuarios() {
  const pesquisa = normalizar(userSearch.value);
  const selecaoAnterior = userSelect.value;

  userSelect.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Selecione um usuário";
  userSelect.appendChild(placeholder);

  const usuariosFiltrados = dados.usuarios.filter(usuario => {
    const nome = normalizar(usuario.nome);
    const email = normalizar(usuario.email);

    return nome.includes(pesquisa) || email.includes(pesquisa);
  });

  usuariosFiltrados.forEach(usuario => {
    const option = document.createElement("option");
    option.value = usuario.id;
    option.textContent = usuario.nome + " — " + usuario.email;
    userSelect.appendChild(option);
  });

  if (usuariosFiltrados.some(usuario => usuario.id === selecaoAnterior)) {
    userSelect.value = selecaoAnterior;
  }

  if (usuariosFiltrados.length === 0) {
    placeholder.textContent = "Nenhum usuário encontrado";
  }
}

function preencherModulos() {
  moduleSelect.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Selecione um módulo";
  moduleSelect.appendChild(placeholder);

  dados.modulos.forEach(modulo => {
    const option = document.createElement("option");
    option.value = modulo.id;
    option.textContent = modulo.nome;
    moduleSelect.appendChild(option);
  });
}

function renderizarAcessos() {
  accessList.replaceChildren();

  const pesquisa = normalizar(accessSearch.value);
  let quantidade = 0;

  dados.usuarios.forEach(usuario => {
    dados.modulos.forEach(modulo => {
      const textoPesquisa = normalizar(
        usuario.nome + " " +
        usuario.email + " " +
        modulo.nome + " " +
        modulo.id
      );

      if (!textoPesquisa.includes(pesquisa)) return;

      const acesso = dados.acessos.find(item =>
        item.usuario_id === usuario.id &&
        item.modulo_id === modulo.id
      );

      const ativo = acesso?.ativo === true;

      const item = document.createElement("article");
      item.className = "access-item";

      const info = document.createElement("div");

      const titulo = document.createElement("h3");
      titulo.textContent = usuario.nome + " · " + modulo.nome;

      const detalhe = document.createElement("p");
      detalhe.textContent =
        usuario.email + " · " +
        (ativo
          ? "Expira: " + formatarData(acesso.expira_em)
          : "Sem acesso ativo");

      info.append(titulo, detalhe);

      const estado = document.createElement("span");
      estado.className =
        "access-state " +
        (ativo ? "state-active" : "state-inactive");

      estado.textContent = ativo ? "ACESSO LIBERADO" : "SEM ACESSO";

      item.append(info, estado);
      accessList.appendChild(item);
      quantidade++;
    });
  });

  searchCount.textContent =
    quantidade + (quantidade === 1
      ? " resultado encontrado"
      : " resultados encontrados");

  if (quantidade === 0) {
    const vazio = document.createElement("div");
    vazio.className = "empty-result";
    vazio.textContent = "Nenhum resultado encontrado.";
    accessList.appendChild(vazio);
  }
}

async function alterarAcesso(ativo) {
  const userId = userSelect.value;
  const moduleId = moduleSelect.value;

  if (!userId || !moduleId) {
    mostrarMensagem("Selecione um usuário e um módulo.");
    return;
  }

  let expiresAt = null;

  if (ativo && expiration.value) {
    const date = new Date(expiration.value);

    if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
      mostrarMensagem("Escolha uma data futura válida.");
      return;
    }

    expiresAt = Math.floor(date.getTime() / 1000);
  }

  const grantButton = document.getElementById("grant-button");
  const revokeButton = document.getElementById("revoke-button");

  grantButton.disabled = true;
  revokeButton.disabled = true;

  mostrarMensagem("Salvando alteração...");

  try {
    const response = await fetch(API, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        user_id: userId,
        module_id: moduleId,
        active: ativo,
        expires_at: expiresAt
      })
    });

    const result = await response.json();

    if (response.status === 401) {
      window.location.replace("/login.html");
      return;
    }

    if (response.status === 403) {
      throw new Error("Acesso restrito aos fundadores.");
    }

    if (!response.ok || !result.sucesso) {
      throw new Error(result.erro || "Não foi possível salvar.");
    }

    mostrarMensagem(result.mensagem || "Permissão atualizada.");
    await carregarDados();

  } catch (error) {
    mostrarMensagem(error.message);
  } finally {
    grantButton.disabled = false;
    revokeButton.disabled = false;
  }
}

userSearch.addEventListener("input", preencherUsuarios);
accessSearch.addEventListener("input", renderizarAcessos);

document.getElementById("grant-button")
  .addEventListener("click", () => alterarAcesso(true));

document.getElementById("revoke-button")
  .addEventListener("click", () => alterarAcesso(false));

async function iniciarCentral() {
  try {
    const autenticado = await carregarPerfil();

    if (!autenticado) return;

    await carregarDados();
  } catch (error) {
    mostrarMensagem("Não foi possível carregar sua conta.");
    console.error("Erro ao iniciar Central de Permissões:", error);
  }
}

iniciarCentral();
