
const loading = document.getElementById("admin-loading");
const dashboard = document.getElementById("admin-dashboard");

function mostrarErro(mensagem) {
  loading.hidden = false;
  loading.textContent = mensagem;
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
        "Última atualização: " +
        date.toLocaleString("pt-BR");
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

async function iniciarPainel() {
  try {
    const response = await fetch("/api/auth/me", {
      credentials: "same-origin",
      cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso || !data.usuario) {
      window.location.replace("/login.html");
      return;
    }

    const usuario = data.usuario;

    if (usuario.cargo !== "founder") {
      window.location.replace("/dashboard.html");
      return;
    }

    document.getElementById("admin-user-name").textContent =
      usuario.nome || usuario.username || "Fundador";

    document.getElementById("admin-avatar-placeholder").textContent =
      (usuario.nome || usuario.username || "YN")
        .trim()
        .slice(0, 2)
        .toUpperCase();

    document.getElementById("account-role").textContent = "Fundador";

    loading.hidden = true;
    dashboard.hidden = false;

    await Promise.all([
      carregarAvatar(),
      carregarStatus(),
      carregarEstatisticas()
    ]);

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

iniciarPainel();
