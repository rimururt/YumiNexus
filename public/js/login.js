
const form = document.getElementById("loginForm");
const button = document.getElementById("loginButton");
const message = document.getElementById("message");

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  message.textContent = "";
  message.style.color = "#ff9292";
  button.disabled = true;
  button.textContent = "Entrando...";

  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        identificador: document.getElementById("identificador").value.trim(),
        senha: document.getElementById("senha").value
      })
    });

    const data = await response.json();

    if (!response.ok || !data.sucesso) {
      throw new Error(data.erro || "Não foi possível entrar.");
    }

    message.style.color = "#80e6ad";
    message.textContent = "Login realizado! Redirecionando...";
    window.location.href = "/dashboard.html";

  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Entrar";
  }
});
