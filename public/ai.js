
const form = document.getElementById("chat-form");
const input = document.getElementById("chat-input");
const messages = document.getElementById("chat-messages");
const status = document.getElementById("chat-status");
const sendButton = document.getElementById("send-button");

// Histórico temporário da conversa.
const historico = [];

function criarMensagem(tipo) {
  const mensagem = document.createElement("div");
  mensagem.className = `message ${tipo}`;
  messages.appendChild(mensagem);
  messages.scrollTop = messages.scrollHeight;
  return mensagem;
}

function adicionarMensagem(texto, tipo) {
  const mensagem = criarMensagem(tipo);
  mensagem.textContent = texto;
  return mensagem;
}

async function lerStreaming(response, elemento) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let buffer = "";
  let textoCompleto = "";

  function processarLinha(linha) {
    if (!linha.startsWith("data:")) return;

    const conteudo = linha.slice(5).trim();

    if (!conteudo || conteudo === "[DONE]") return;

    try {
      const dados = JSON.parse(conteudo);
      const partes =
        dados.candidates?.[0]?.content?.parts || [];

      for (const parte of partes) {
        if (parte.text) {
          textoCompleto += parte.text;
          elemento.textContent = textoCompleto;
          messages.scrollTop = messages.scrollHeight;
        }
      }
    } catch {
      // Ignora eventos incompletos.
    }
  }

  while (true) {
    const { value, done } = await reader.read();

    if (done) break;

    buffer += decoder.decode(value, {
      stream: true
    });

    const linhas = buffer.split(/\r?\n/);
    buffer = linhas.pop() || "";

    for (const linha of linhas) {
      processarLinha(linha);
    }
  }

  buffer += decoder.decode();

  if (buffer.trim()) {
    processarLinha(buffer.trim());
  }

  if (!textoCompleto) {
    throw new Error("O Gemini não retornou texto.");
  }

  return textoCompleto;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const texto = input.value.trim();

  if (!texto || sendButton.disabled) return;

  adicionarMensagem(texto, "user");

  input.value = "";
  input.disabled = true;
  sendButton.disabled = true;

  status.textContent = "Yumi está pensando...";

  const respostaAI = criarMensagem("assistant");

  try {
    const resposta = await fetch("/api/ai/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        mensagem: texto,
        historico: historico.slice(-10)
      })
    });

    if (!resposta.ok) {
      let dados = {};

      try {
        dados = await resposta.json();
      } catch {}

      const detalhes = [
        dados.codigo,
        dados.status_google
          ? `HTTP Google: ${dados.status_google}`
          : null,
        dados.detalhe_google,
        dados.erro
      ].filter(Boolean).join(" | ");

      throw new Error(
        detalhes || "Erro ao consultar o Yumi AI."
      );
    }

    const textoResposta = await lerStreaming(
      resposta,
      respostaAI
    );

    // Salva a conversa somente após resposta completa.
    historico.push(
      {
        role: "user",
        text: texto
      },
      {
        role: "model",
        text: textoResposta
      }
    );

    // Mantém somente as últimas 10 mensagens.
    if (historico.length > 10) {
      historico.splice(0, historico.length - 10);
    }

    status.textContent = "Resposta recebida.";

  } catch (erro) {
    respostaAI.textContent =
      "Não consegui responder agora. Tente novamente.";

    status.textContent = erro.message;

  } finally {
    input.disabled = false;
    sendButton.disabled = false;
    input.focus();
  }
});
