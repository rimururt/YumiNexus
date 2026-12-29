
const form = document.getElementById("chat-form");
const input = document.getElementById("chat-input");
const messages = document.getElementById("chat-messages");
const status = document.getElementById("chat-status");
const sendButton = document.getElementById("send-button");

function adicionarMensagem(texto, tipo) {
  const mensagem = document.createElement("div");
  mensagem.className = `message ${tipo}`;
  mensagem.textContent = texto;
  messages.appendChild(mensagem);
  messages.scrollTop = messages.scrollHeight;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const texto = input.value.trim();

  if (!texto || sendButton.disabled) return;

  adicionarMensagem(texto, "user");

  input.value = "";
  input.disabled = true;
  sendButton.disabled = true;
  status.textContent = "Enviando mensagem...";

  try {
    const resposta = await fetch("/api/ai/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ mensagem: texto })
    });

    const dados = await resposta.json();

    if (!resposta.ok || !dados.sucesso) {
      const detalhes = [
        dados.codigo,
        dados.status_google
          ? `HTTP Google: ${dados.status_google}`
          : null,
        dados.detalhe_google
      ].filter(Boolean).join(" | ");

      throw new Error(
        detalhes || dados.erro || "Erro desconhecido."
      );
    }

    adicionarMensagem(dados.resposta, "assistant");
    status.textContent = "Resposta recebida.";

  } catch (erro) {
    adicionarMensagem(
      "Não consegui responder agora. Verifique a conexão e tente novamente.",
      "assistant"
    );

    status.textContent = erro.message;

  } finally {
    input.disabled = false;
    sendButton.disabled = false;
    input.focus();
  }
});
