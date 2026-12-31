
const authStatus = document.getElementById("auth-status");
const dashboard = document.getElementById("dashboard");

function mostrarAvatar(dataUrl) {
  const image = document.getElementById("dashboard-avatar-image");
  const placeholder = document.getElementById("dashboard-avatar-placeholder");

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
    console.error("Erro ao carregar foto de perfil:", error);
  }
}

async function iniciarDashboard() {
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

    document.getElementById("user-name").textContent =
      data.usuario.nome || data.usuario.username || "Usuário";

    authStatus.hidden = true;
    dashboard.hidden = false;

    await Promise.all([
      carregarStatus(),
      carregarModulos(),
      carregarAvatar()
    ]);

  } catch (error) {
    console.error("Erro ao iniciar dashboard:", error);

    authStatus.textContent =
      "Não foi possível verificar sua sessão. Tente novamente.";
  }
}

async function carregarStatus() {
  const status = document.getElementById("system-status");
  const message = document.getElementById("system-message");

  try {
    const response = await fetch("/api/status", {
      cache: "no-store"
    });

    const data = await response.json();

    status.textContent =
      response.ok && data.status === "online"
        ? "Sistema online"
        : "Sistema indisponível";

    message.textContent =
      "Yumi Nexus versão " + (data.versao || "indefinida");

  } catch {
    status.textContent = "Não foi possível verificar";
    message.textContent = "Falha ao consultar o servidor.";
  }
}

async function carregarModulos() {
  const container = document.getElementById("modules-list");

  try {
    const response = await fetch("/api/modules", {
      credentials: "same-origin",
      cache: "no-store"
    });

    const data = await response.json();

    if (
      !response.ok ||
      !data.sucesso ||
      !Array.isArray(data.modulos)
    ) {
      throw new Error("Não foi possível consultar as permissões.");
    }

    container.replaceChildren();

    if (data.modulos.length === 0) {
      container.textContent = "Nenhum módulo disponível.";
      return;
    }

    data.modulos.forEach(modulo => {
      const card = document.createElement("article");
      card.className = "product-card module-card";

      const identificador = document.createElement("div");
      identificador.className = "module-id";
      identificador.textContent = modulo.id;

      const titulo = document.createElement("h3");
      titulo.textContent = modulo.nome;

      const descricao = document.createElement("p");
      descricao.textContent = modulo.descricao || "";

      const estado = document.createElement("span");
      estado.className =
        "module-status " +
        (modulo.acesso ? "allowed" : "locked");

      estado.textContent = modulo.acesso
        ? "✓ ACESSO LIBERADO"
        : "🔒 ACESSO NÃO LIBERADO";

      card.append(
        identificador,
        titulo,
        descricao,
        estado
      );

      container.appendChild(card);
    });

    document.getElementById("updated-at").textContent =
      "Atualizado em " + new Date().toLocaleString("pt-BR");

  } catch (error) {
    container.replaceChildren();

    const aviso = document.createElement("p");
    aviso.className = "error-message";
    aviso.textContent =
      error.message || "Erro ao carregar os módulos.";

    container.appendChild(aviso);
  }
}

document.getElementById("logout-button").addEventListener(
  "click",
  async () => {
    const button = document.getElementById("logout-button");

    button.disabled = true;
    button.textContent = "Saindo...";

    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin"
      });
    } finally {
      window.location.replace("/login.html");
    }
  }
);

iniciarDashboard();
