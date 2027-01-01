
const loading = document.getElementById("admin-loading");
const dashboard = document.getElementById("admin-dashboard");

let paginaUsuarios = 1;
let totalPaginasUsuarios = 1;
let buscaUsuarios = "";
let temporizadorBusca = null;
let permissoesAdmin = [];

const CARGOS = {
  founder: "Fundador",
  admin: "Administrador",
  moderator: "Moderador",
  support: "Suporte",
  user: "Usuário"
};

function temPermissao(permissao) {
  return permissoesAdmin.includes(permissao);
}

function mostrarErro(mensagem) {
  loading.hidden = false;
  loading.textContent = mensagem;
}

function ocultarElemento(elemento) {
  if (elemento) elemento.hidden = true;
}

function configurarInterface() {
  const usuariosSection = document.getElementById("admin-users");

  const statsSection = document
    .getElementById("refresh-stats")
    ?.closest(".admin-section");

  const permissionsLinks = document.querySelectorAll(
    'a[href="/admin-permissions.html"]'
  );

  const teamLinks = document.querySelectorAll(
    "#team-nav-link, #team-option"
  );

  if (!temPermissao("users.view")) {
    ocultarElemento(usuariosSection);

    document
      .querySelectorAll('a[href="#admin-users"]')
      .forEach(ocultarElemento);
  }

  if (!temPermissao("stats.view")) {
    ocultarElemento(statsSection);
  }

  if (!temPermissao("permissions.manage")) {
    permissionsLinks.forEach(ocultarElemento);
  }

  // Gerenciamento da equipe.
  // users.manage também permite visualizar essa área.
  const podeGerenciarEquipe =
    temPermissao("team.manage") ||
    temPermissao("users.manage");

  if (podeGerenciarEquipe) {
    teamLinks.forEach(elemento => {
      elemento.hidden = false;
    });
  } else {
    teamLinks.forEach(ocultarElemento);
  }

  const roleElement = document.getElementById("account-role");
  const userRoleElement = document.querySelector(
    ".admin-user-details span"
  );

  if (roleElement) {
    roleElement.textContent = window.adminCargoNome;
  }

  if (userRoleElement) {
    userRoleElement.textContent = window.adminCargoNome;
  }

  const quickPermissions = document.querySelector(
    '.admin-option[href="/admin-permissions.html"]'
  );

  if (quickPermissions && !temPermissao("permissions.manage")) {
    ocultarElemento(quickPermissions);
  }

  const quickUsers = document.querySelector(
    '.admin-option[href="#admin-users"]'
  );

  if (quickUsers && !temPermissao("users.view")) {
    ocultarElemento(quickUsers);
  }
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

async function carregarAvatar() {
  try {
    const response = await fetch("/api/account/avatar", {
      credentials: "same-origin",
      cache: "no-store"
    });

    if (!response.ok) return;

    const data = await response.json();

    if (data.sucesso) {
      mostrarAvatar(data.avatar || null);
    }
  } catch (error) {
    console.error("Erro ao carregar avatar:", error);
  }
}

async function carregarStatus() {
  const statusElement = document.getElementById("system-status");
  const versionElement = document.getElementById("system-version");

  try {
    const response = await fetch("/api/status", {
      cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error("Falha ao consultar sistema.");
    }

    statusElement.textContent =
      data.status === "online" ? "Online" : "Indisponível";

    versionElement.textContent =
      "Yumi Nexus · versão " + (data.versao || "indefinida");

  } catch {
    statusElement.textContent = "Não verificado";
    versionElement.textContent = "Falha ao consultar o servidor.";
  }
}

function formatarNumero(valor) {
  return Number(valor || 0).toLocaleString("pt-BR");
}

async function carregarEstatisticas() {
  const message = document.getElementById("stats-message");
  const button = document.getElementById("refresh-stats");

  if (!temPermissao("stats.view")) return;

  const campos = {
    usuarios: document.getElementById("stat-users"),
    ativos: document.getElementById("stat-active-users"),
    modulos: document.getElementById("stat-modules"),
    sessoes: document.getElementById("stat-sessions")
  };

  button.disabled = true;
  button.textContent = "Atualizando...";
  message.textContent = "Consultando banco de dados...";

  try {
    const response = await fetch("/api/admin/stats", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso || !data.estatisticas) {
      throw new Error(
        data.erro || "Não foi possível carregar as estatísticas."
      );
    }

    const stats = data.estatisticas;

    campos.usuarios.textContent = formatarNumero(stats.usuarios);
    campos.ativos.textContent = formatarNumero(stats.usuarios_ativos);
    campos.modulos.textContent = formatarNumero(stats.modulos_ativos);
    campos.sessoes.textContent = formatarNumero(stats.sessoes_ativas);

    if (data.atualizado_em) {
      const date = new Date(data.atualizado_em * 1000);

      message.textContent =
        "Última atualização: " + date.toLocaleString("pt-BR");
    } else {
      message.textContent = "Estatísticas atualizadas.";
    }

  } catch (error) {
    console.error("Erro ao carregar estatísticas:", error);

    Object.values(campos).forEach(element => {
      element.textContent = "—";
    });

    message.textContent =
      error.message || "Falha ao consultar estatísticas.";

  } finally {
    button.disabled = false;
    button.textContent = "Atualizar";
  }
}

function criarTexto(tag, classe, valor) {
  const elemento = document.createElement(tag);
  elemento.className = classe;
  elemento.textContent = valor || "";
  return elemento;
}

// Aceita timestamps em segundos ou milissegundos.
function formatarData(valor) {
  if (!valor) return "Data não informada";

  let data;

  if (
    typeof valor === "number" ||
    /^\d+$/.test(String(valor))
  ) {
    let timestamp = Number(valor);

    if (timestamp < 100000000000) {
      timestamp *= 1000;
    }

    data = new Date(timestamp);
  } else {
    data = new Date(valor);
  }

  if (Number.isNaN(data.getTime())) {
    return "Data não informada";
  }

  return data.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });
}

function renderizarUsuarios(usuarios) {
  const lista = document.getElementById("admin-users-list");
  lista.replaceChildren();

  if (!Array.isArray(usuarios) || usuarios.length === 0) {
    lista.appendChild(
      criarTexto("p", "admin-empty", "Nenhum usuário encontrado.")
    );
    return;
  }

  for (const usuario of usuarios) {
    const item = document.createElement("article");
    item.className = "admin-user-item";

    const main = document.createElement("div");
    main.className = "admin-user-main";

    main.appendChild(
      criarTexto(
        "strong",
        "admin-user-name",
        usuario.nome || "Usuário sem nome"
      )
    );

    main.appendChild(
      criarTexto(
        "span",
        "admin-user-username",
        usuario.username ? "@" + usuario.username : "Sem username"
      )
    );

    main.appendChild(
      criarTexto(
        "span",
        "admin-user-email",
        usuario.email || "E-mail não informado"
      )
    );

    main.appendChild(
      criarTexto(
        "span",
        "admin-user-date",
        "Cadastro: " + formatarData(usuario.criado_em)
      )
    );

    const meta = document.createElement("div");
    meta.className = "admin-user-meta";

    const cargo = String(usuario.cargo || "user").toLowerCase();

    meta.appendChild(
      criarTexto(
        "span",
        "admin-user-badge role-" + cargo,
        CARGOS[cargo] || "Usuário"
      )
    );

    const ativo =
      String(usuario.status || "").toLowerCase() === "active";

    meta.appendChild(
      criarTexto(
        "span",
        "admin-user-badge " + (ativo ? "active" : "inactive"),
        ativo ? "Ativo" : (usuario.status || "Status desconhecido")
      )
    );

    item.append(main, meta);
    lista.appendChild(item);
  }
}

async function carregarUsuarios() {
  if (!temPermissao("users.view")) return;

  const message = document.getElementById("users-message");
  const button = document.getElementById("refresh-users");
  const previous = document.getElementById("users-prev");
  const next = document.getElementById("users-next");
  const pageInfo = document.getElementById("users-page-info");

  button.disabled = true;
  button.textContent = "Carregando...";
  message.textContent = "Consultando usuários...";

  try {
    const params = new URLSearchParams({
      q: buscaUsuarios,
      page: String(paginaUsuarios),
      limit: "20"
    });

    const response = await fetch(
      "/api/admin/users?" + params.toString(),
      {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store"
      }
    );

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(
        data.erro || "Não foi possível carregar os usuários."
      );
    }

    renderizarUsuarios(data.usuarios);

    const paginacao = data.paginacao || {};

    totalPaginasUsuarios = Math.max(
      1,
      Number(paginacao.total_paginas) || 1
    );

    paginaUsuarios = Number(paginacao.pagina) || 1;

    pageInfo.textContent =
      "Página " + paginaUsuarios + " de " + totalPaginasUsuarios;

    previous.disabled = paginaUsuarios <= 1;
    next.disabled = paginaUsuarios >= totalPaginasUsuarios;

    message.textContent =
      formatarNumero(paginacao.total) + " usuário(s) encontrado(s).";

  } catch (error) {
    console.error("Erro ao carregar usuários:", error);

    document.getElementById("admin-users-list").replaceChildren(
      criarTexto("p", "admin-empty", error.message)
    );

    message.textContent = "Falha ao consultar usuários.";

  } finally {
    button.disabled = false;
    button.textContent = "Atualizar lista";
  }
}

async function iniciarPainel() {
  try {
    const authResponse = await fetch("/api/auth/me", {
      credentials: "same-origin",
      cache: "no-store"
    });

    const authData = await authResponse.json();

    if (!authResponse.ok || !authData.sucesso || !authData.usuario) {
      window.location.replace("/login.html");
      return;
    }

    const usuario = authData.usuario;

    const accessResponse = await fetch("/api/admin/access", {
      credentials: "same-origin",
      cache: "no-store"
    });

    const accessData = await accessResponse.json();

    if (!accessResponse.ok || !accessData.sucesso) {
      window.location.replace("/dashboard.html");
      return;
    }

    permissoesAdmin = Array.isArray(accessData.permissoes)
      ? accessData.permissoes
      : [];

    window.adminCargoNome =
      accessData.cargo_nome || "Equipe administrativa";

    document.getElementById("admin-user-name").textContent =
      usuario.nome || usuario.username || "Equipe";

    document.getElementById("admin-avatar-placeholder").textContent =
      (usuario.nome || usuario.username || "YN")
        .trim()
        .slice(0, 2)
        .toUpperCase();

    configurarInterface();

    loading.hidden = true;
    dashboard.hidden = false;

    const tarefas = [
      carregarAvatar(),
      carregarStatus()
    ];

    if (temPermissao("stats.view")) {
      tarefas.push(carregarEstatisticas());
    }

    if (temPermissao("users.view")) {
      tarefas.push(carregarUsuarios());
    }

    await Promise.all(tarefas);

  } catch (error) {
    console.error("Erro ao iniciar painel:", error);

    mostrarErro(
      "Não foi possível verificar seu acesso. Atualize a página."
    );
  }
}

document.getElementById("refresh-stats").addEventListener(
  "click",
  carregarEstatisticas
);

document.getElementById("refresh-users").addEventListener(
  "click",
  carregarUsuarios
);

document.getElementById("users-prev").addEventListener("click", () => {
  if (paginaUsuarios > 1) {
    paginaUsuarios--;
    carregarUsuarios();
  }
});

document.getElementById("users-next").addEventListener("click", () => {
  if (paginaUsuarios < totalPaginasUsuarios) {
    paginaUsuarios++;
    carregarUsuarios();
  }
});

document.getElementById("user-search").addEventListener("input", event => {
  clearTimeout(temporizadorBusca);

  temporizadorBusca = setTimeout(() => {
    buscaUsuarios = event.target.value.trim();
    paginaUsuarios = 1;
    carregarUsuarios();
  }, 350);
});

iniciarPainel();
