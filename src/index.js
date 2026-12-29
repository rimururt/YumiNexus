
const MODEL = "gemini-3.8-flash";

function json(data, status = 200) {
  return Response.json(data, { status });
}

function erroGemini(status) {
  if (status === 400) {
    return {
      codigo: "GEMINI_REQUEST",
      erro: "A solicitação foi rejeitada pelo Google."
    };
  }

  if (status === 401 || status === 403) {
    return {
      codigo: "GEMINI_AUTH",
      erro: "A chave da API é inválida ou não tem permissão."
    };
  }

  if (status === 404) {
    return {
      codigo: "GEMINI_MODEL",
      erro: "O modelo solicitado não está disponível."
    };
  }

  if (status === 429) {
    return {
      codigo: "GEMINI_QUOTA",
      erro: "O limite de utilização da API foi atingido."
    };
  }

  if (status === 503) {
    return {
      codigo: "GEMINI_BUSY",
      erro: "O Gemini está com alta demanda. Tente novamente em instantes."
    };
  }

  return {
    codigo: "GEMINI_SERVER",
    erro: "O serviço do Google retornou um erro."
  };
}

async function chatWithAI(request, env) {
  if (request.method !== "POST") {
    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);
  }

  if (!env.GEMINI_API_KEY) {
    return json({
      sucesso: false,
      codigo: "KEY_MISSING",
      erro: "A chave GEMINI_API_KEY não foi encontrada."
    }, 503);
  }

  try {
    const rawBody = await request.text();

    if (new TextEncoder().encode(rawBody).length > 12000) {
      return json({
        sucesso: false,
        erro: "Mensagem muito grande."
      }, 413);
    }

    let body;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return json({
        sucesso: false,
        erro: "Requisição inválida."
      }, 400);
    }

    const mensagem = typeof body.mensagem === "string"
      ? body.mensagem.trim()
      : "";

    if (!mensagem) {
      return json({
        sucesso: false,
        erro: "Digite uma mensagem."
      }, 400);
    }

    if (mensagem.length > 4000) {
      return json({
        sucesso: false,
        erro: "Limite de 4000 caracteres."
      }, 400);
    }

    const url =
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

    const payload = {
      systemInstruction: {
        parts: [{
          text: "Você é a Yumi AI, assistente do Yumi Studio. Responda em português brasileiro, com clareza, educação e objetividade. Ajude com tecnologia, programação, estudos e tarefas gerais. Não invente informações."
        }]
      },
      contents: [{
        role: "user",
        parts: [{ text: mensagem }]
      }],
      generationConfig: {
        maxOutputTokens: 1024
      }
    };

    let resposta;

    // Primeira tentativa e uma repetição em caso de HTTP 503.
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      resposta = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000)
      });

      if (resposta.status !== 503 || tentativa === 1) {
        break;
      }

      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    let dados;

    try {
      dados = await resposta.json();
    } catch {
      return json({
        sucesso: false,
        codigo: "GEMINI_RESPONSE",
        erro: "O Google retornou uma resposta inválida."
      }, 502);
    }

    if (!resposta.ok) {
      const erro = erroGemini(resposta.status);

      const mensagemGoogle =
        typeof dados?.error?.message === "string"
          ? dados.error.message.slice(0, 500)
          : "O Google não forneceu detalhes adicionais.";

      return json({
        sucesso: false,
        codigo: erro.codigo,
        erro: erro.erro,
        status_google: resposta.status,
        detalhe_google: mensagemGoogle
      }, 502);
    }

    const texto = dados.candidates?.[0]?.content?.parts
      ?.map(parte => parte.text || "")
      .join("")
      .trim();

    if (!texto) {
      return json({
        sucesso: false,
        codigo: "EMPTY_RESPONSE",
        erro: "A IA não retornou uma resposta."
      }, 502);
    }

    return json({
      sucesso: true,
      resposta: texto
    });

  } catch (erro) {
    if (
      erro?.name === "TimeoutError" ||
      erro?.name === "AbortError"
    ) {
      return json({
        sucesso: false,
        codigo: "GEMINI_TIMEOUT",
        erro: "O Google demorou demais para responder. Tente novamente."
      }, 504);
    }

    return json({
      sucesso: false,
      codigo: "GEMINI_CONNECTION",
      erro: "Falha na comunicação com o serviço de IA."
    }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/status") {
      return json({
        sucesso: true,
        online: true,
        projeto: "Yumi Nexus",
        versao: "1.0.0",
        mensagem: "Servidor funcionando!"
      });
    }

    if (url.pathname === "/api/services") {
      return json({
        sucesso: true,
        servicos: [
          {
            id: "yumi-bot",
            nome: "Yumi Bot",
            descricao: "Bots e automações para Discord.",
            status: "em_desenvolvimento"
          },
          {
            id: "yumi-ai",
            nome: "Yumi AI",
            descricao: "Assistente inteligente.",
            status: "em_desenvolvimento"
          },
          {
            id: "yumi-dashboard",
            nome: "Yumi Dashboard",
            descricao: "Painel de gerenciamento.",
            status: "online"
          }
        ]
      });
    }

    if (url.pathname === "/api/ai/chat") {
      return chatWithAI(request, env);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Página não encontrada.", {
      status: 404
    });
  }
};
