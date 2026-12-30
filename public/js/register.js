
const form = document.getElementById("registerForm");
const button = document.getElementById("registerButton");
const message = document.getElementById("message");

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const nome = document.getElementById("nome").value.trim();
  const username = document.getElementById("username").value.trim().toLowerCase();
  const email = document.getElementById("email").value.trim();
  const senha = document.getElementById("senha").value;
  const confirmarSenha = document.getElementById("confirmarSenha").value;

  message.style.color = "#ff9292";
  message.textContent = "";

  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    message.textContent = "Nome de usuário inválido.";
    return;
  }

  if (senha !== confirmarSenha) {
    message.textContent = "As senhas não coincidem.";
    return;
  }

  button.disabled = true;
  button.textContent = "Criando conta...";

  try {
    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ nome, username, email, senha })
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(data.erro || "Não foi possível criar sua conta.");
    }

    message.style.color = "#80e6ad";
    message.textContent = "Conta criada! Redirecionando...";
    window.location.href = "/dashboard.html";

  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Criar conta";
  }
});
