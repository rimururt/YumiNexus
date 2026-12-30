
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
      throw new Error("Não foi possível consultar o sistema.");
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

    document.getElementById("account-role").textContent =
      "Fundador";

    loading.hidden = true;
    dashboard.hidden = false;

    await Promise.all([
      carregarAvatar(),
      carregarStatus()
    ]);

  } catch (error) {
    console.error("Erro ao iniciar painel:", error);
    mostrarErro("Não foi possível verificar seu acesso. Atualize a página.");
  }
}

iniciarPainel();
