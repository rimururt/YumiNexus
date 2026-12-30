
const usernameInput = document.getElementById("username");
const saveButton = document.getElementById("save-button");
const message = document.getElementById("message");

const passwordForm = document.getElementById("password-form");
const passwordButton = document.getElementById("password-button");
const passwordMessage = document.getElementById("password-message");

const avatarFile = document.getElementById("avatar-file");
const avatarImage = document.getElementById("avatar-image");
const avatarPlaceholder = document.getElementById("avatar-placeholder");
const avatarRemove = document.getElementById("avatar-remove");
const avatarMessage = document.getElementById("avatar-message");

function showMessage(element, text, type) {
  element.textContent = text;
  element.className = "account-message " + type;
}

function displayAvatar(dataUrl) {
  if (dataUrl) {
    avatarImage.src = dataUrl;
    avatarImage.hidden = false;
    avatarPlaceholder.hidden = true;
    avatarRemove.disabled = false;
  } else {
    avatarImage.removeAttribute("src");
    avatarImage.hidden = true;
    avatarPlaceholder.hidden = false;
    avatarRemove.disabled = true;
  }
}

async function loadAvatar() {
  try {
    const response = await fetch("/api/account/avatar", {
      credentials: "same-origin",
      cache: "no-store"
    });

    if (response.status === 401) {
      window.location.replace("/login.html");
      return;
    }

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(data.erro || "Não foi possível carregar a foto.");
    }

    displayAvatar(data.avatar);

  } catch {
    showMessage(
      avatarMessage,
      "Não foi possível carregar a foto de perfil.",
      "error"
    );
  }
}

avatarFile.addEventListener("change", async () => {
  const file = avatarFile.files?.[0];

  if (!file) return;

  const allowedTypes = [
    "image/png",
    "image/jpeg",
    "image/webp"
  ];

  if (!allowedTypes.includes(file.type)) {
    showMessage(
      avatarMessage,
      "Escolha uma imagem PNG, JPG ou WebP.",
      "error"
    );
    avatarFile.value = "";
    return;
  }

  if (file.size > 256 * 1024) {
    showMessage(
      avatarMessage,
      "A imagem precisa ter no máximo 256 KB.",
      "error"
    );
    avatarFile.value = "";
    return;
  }

  showMessage(avatarMessage, "Enviando imagem...", "");

  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Falha ao ler a imagem."));

      reader.readAsDataURL(file);
    });

    const response = await fetch("/api/account/avatar", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ avatar: dataUrl })
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(data.erro || "Não foi possível enviar a imagem.");
    }

    displayAvatar(dataUrl);

    showMessage(
      avatarMessage,
      data.mensagem || "Foto de perfil atualizada.",
      "success"
    );

  } catch (error) {
    showMessage(
      avatarMessage,
      error.message || "Falha de conexão. Tente novamente.",
      "error"
    );
  } finally {
    avatarFile.value = "";
  }
});

avatarRemove.addEventListener("click", async () => {
  avatarRemove.disabled = true;
  showMessage(avatarMessage, "Removendo foto...", "");

  try {
    const response = await fetch("/api/account/avatar", {
      method: "DELETE",
      credentials: "same-origin"
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(data.erro || "Não foi possível remover a foto.");
    }

    displayAvatar(null);

    showMessage(
      avatarMessage,
      data.mensagem || "Foto removida.",
      "success"
    );

  } catch (error) {
    avatarRemove.disabled = false;

    showMessage(
      avatarMessage,
      error.message || "Falha de conexão. Tente novamente.",
      "error"
    );
  }
});

async function loadAccount() {
  try {
    const response = await fetch("/api/account", {
      credentials: "same-origin",
      cache: "no-store"
    });

    const data = await response.json();

    if (
      response.status === 401 ||
      !response.ok ||
      !data.sucesso ||
      !data.usuario
    ) {
      window.location.replace("/login.html");
      return;
    }

    document.getElementById("display-name").value =
      data.usuario.nome || "";

    document.getElementById("email").value =
      data.usuario.email || "";

    document.getElementById("role").value =
      data.usuario.cargo || "";

    usernameInput.value =
      data.usuario.username || "";

  } catch {
    showMessage(
      message,
      "Não foi possível carregar os dados da conta.",
      "error"
    );
  }
}

document.getElementById("username-form")
  .addEventListener("submit", async event => {
    event.preventDefault();

    const username = usernameInput.value
      .trim()
      .toLowerCase();

    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      showMessage(
        message,
        "Use de 3 a 20 caracteres: letras minúsculas, números ou _.",
        "error"
      );
      return;
    }

    saveButton.disabled = true;
    saveButton.textContent = "Salvando...";
    showMessage(message, "", "");

    try {
      const response = await fetch("/api/account/username", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ username })
      });

      const data = await response.json();

      if (!response.ok || !data.sucesso) {
        showMessage(
          message,
          data.erro || "Não foi possível salvar.",
          "error"
        );
        return;
      }

      usernameInput.value = data.usuario.username;

      showMessage(
        message,
        data.mensagem || "Nome de usuário atualizado!",
        "success"
      );

    } catch {
      showMessage(
        message,
        "Falha de conexão. Tente novamente.",
        "error"
      );
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = "Salvar alterações";
    }
  });

passwordForm.addEventListener("submit", async event => {
  event.preventDefault();

  const senhaAtual =
    document.getElementById("current-password").value;

  const novaSenha =
    document.getElementById("new-password").value;

  const confirmarSenha =
    document.getElementById("confirm-password").value;

  if (novaSenha.length < 8 || novaSenha.length > 128) {
    showMessage(
      passwordMessage,
      "A nova senha deve ter entre 8 e 128 caracteres.",
      "error"
    );
    return;
  }

  if (novaSenha !== confirmarSenha) {
    showMessage(
      passwordMessage,
      "As novas senhas não coincidem.",
      "error"
    );
    return;
  }

  if (senhaAtual === novaSenha) {
    showMessage(
      passwordMessage,
      "A nova senha precisa ser diferente da atual.",
      "error"
    );
    return;
  }

  passwordButton.disabled = true;
  passwordButton.textContent = "Alterando...";
  showMessage(passwordMessage, "", "");

  try {
    const response = await fetch("/api/auth/change-password", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        senhaAtual,
        novaSenha
      })
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      showMessage(
        passwordMessage,
        data.erro || "Não foi possível alterar a senha.",
        "error"
      );
      return;
    }

    passwordForm.reset();

    showMessage(
      passwordMessage,
      data.mensagem || "Senha alterada com sucesso!",
      "success"
    );

  } catch {
    showMessage(
      passwordMessage,
      "Falha de conexão. Tente novamente.",
      "error"
    );
  } finally {
    passwordButton.disabled = false;
    passwordButton.textContent = "Alterar senha";
  }
});

loadAccount();
loadAvatar();
