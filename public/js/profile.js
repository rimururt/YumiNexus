
const loading = document.getElementById("profile-loading");
const page = document.getElementById("profile-page");

const elements = {
  nameHeading: document.getElementById("profile-name-heading"),
  usernameHeading: document.getElementById("profile-username-heading"),
  displayName: document.getElementById("profile-display-name"),
  username: document.getElementById("profile-username"),
  email: document.getElementById("profile-email"),
  role: document.getElementById("profile-role"),
  avatarImage: document.getElementById("profile-avatar-image"),
  avatarPlaceholder: document.getElementById("profile-avatar-placeholder"),
  avatarFile: document.getElementById("avatar-file"),
  removeAvatar: document.getElementById("remove-avatar"),
  saveUsername: document.getElementById("save-username"),
  avatarMessage: document.getElementById("avatar-message"),
  accountMessage: document.getElementById("account-message")
};

const roleNames = {
  founder: "Fundador",
  admin: "Administrador",
  moderator: "Moderador",
  support: "Suporte",
  user: "Usuário"
};

function showMessage(element, message, success = false) {
  element.textContent = message;
  element.classList.toggle("success", success);
  element.classList.toggle("error", !success);
}

async function api(url, options = {}) {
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

  if (!response.ok || data.sucesso === false) {
    throw new Error(data.erro || "Não foi possível concluir a solicitação.");
  }

  return data;
}

function roleLabel(role) {
  return roleNames[role] || "Usuário";
}

function updateAvatar(avatar) {
  if (avatar) {
    elements.avatarImage.src = avatar;
    elements.avatarImage.hidden = false;
    elements.avatarPlaceholder.hidden = true;
    elements.removeAvatar.disabled = false;
  } else {
    elements.avatarImage.removeAttribute("src");
    elements.avatarImage.hidden = true;
    elements.avatarPlaceholder.hidden = false;
    elements.removeAvatar.disabled = true;
  }
}

async function loadProfile() {
  try {
    const [account, avatarData] = await Promise.all([
      api("/api/account"),
      api("/api/account/avatar")
    ]);

    const user = account.usuario;

    elements.nameHeading.textContent = user.nome || "Usuário";
    elements.usernameHeading.textContent = `@${user.username || "usuario"}`;
    elements.displayName.textContent = user.nome || "Não informado";
    elements.username.value = user.username || "";
    elements.email.textContent = user.email || "Não informado";
    elements.role.textContent = roleLabel(user.cargo);

    const initials = (user.nome || "YN")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0))
      .join("")
      .toUpperCase();

    elements.avatarPlaceholder.textContent = initials || "YN";

    updateAvatar(avatarData.avatar || null);

    loading.hidden = true;
    page.hidden = false;
  } catch (error) {
    loading.textContent = error.message;

    if (error.message.toLowerCase().includes("conectado")) {
      loading.textContent = "Sua sessão não está ativa. Entre na sua conta para acessar o perfil.";
    }
  }
}

elements.saveUsername.addEventListener("click", async () => {
  const username = elements.username.value.trim().toLowerCase();

  elements.saveUsername.disabled = true;
  showMessage(elements.accountMessage, "Salvando...");

  try {
    const result = await api("/api/account/username", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ username })
    });

    elements.username.value = result.usuario.username;
    elements.usernameHeading.textContent = `@${result.usuario.username}`;

    showMessage(
      elements.accountMessage,
      result.mensagem || "Username atualizado.",
      true
    );
  } catch (error) {
    showMessage(elements.accountMessage, error.message);
  } finally {
    elements.saveUsername.disabled = false;
  }
});

elements.avatarFile.addEventListener("change", async () => {
  const file = elements.avatarFile.files?.[0];

  if (!file) return;

  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    showMessage(elements.avatarMessage, "Escolha uma imagem PNG, JPG ou WebP.");
    elements.avatarFile.value = "";
    return;
  }

  if (file.size > 256 * 1024) {
    showMessage(elements.avatarMessage, "A imagem deve ter no máximo 256 KB.");
    elements.avatarFile.value = "";
    return;
  }

  showMessage(elements.avatarMessage, "Enviando foto...");

  const reader = new FileReader();

  reader.onload = async () => {
    try {
      await api("/api/account/avatar", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          avatar: reader.result
        })
      });

      updateAvatar(reader.result);

      showMessage(
        elements.avatarMessage,
        "Foto de perfil atualizada!",
        true
      );
    } catch (error) {
      showMessage(elements.avatarMessage, error.message);
    } finally {
      elements.avatarFile.value = "";
    }
  };

  reader.onerror = () => {
    showMessage(elements.avatarMessage, "Não foi possível ler a imagem.");
    elements.avatarFile.value = "";
  };

  reader.readAsDataURL(file);
});

elements.removeAvatar.addEventListener("click", async () => {
  elements.removeAvatar.disabled = true;
  showMessage(elements.avatarMessage, "Removendo foto...");

  try {
    const result = await api("/api/account/avatar", {
      method: "DELETE"
    });

    updateAvatar(null);

    showMessage(
      elements.avatarMessage,
      result.mensagem || "Foto removida.",
      true
    );
  } catch (error) {
    showMessage(elements.avatarMessage, error.message);
    elements.removeAvatar.disabled = false;
  }
});

loadProfile();
