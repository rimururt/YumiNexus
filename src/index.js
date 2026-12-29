
const MODEL = "gemini-3.8-flash";

function json(data, status = 200) {
  return Response.json(data, { status });
}

function erroGemini(status) {
  if (status === 400) {
    return {
      codigo: "GEMINI_REQUEST",
      erro: "A solicitação foi rejeitada pelo Google. Verifique a configuração da API."
    };
  }

  if (status === 401 || status === 403) {
    return {
      codigo: "GEMINI_AUTH",
      erro: "A chave da API é inválida ou não tem permissão para usar o serviço."
    };
  }

  if (status === 404) {
    return {
      codigo: "GEMINI_MODEL",
      erro: "O modelo solicitado não está disponível para esta API."
    };
  }

  if (status === 429) {
    return {
      codigo: "GEMINI_QUOTA",
      erro: "O limite de utilização da API foi atingido. Tente novamente mais tarde."
    };
  }

  return {
    codigo: "GEMINI_SERVER",
    erro: "O serviço do Google está temporariamente indisponível."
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
      erro: "A chave GEMINI_API_KEY não foi encontrada no ambiente Production."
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

    const resposta = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY
        },
        body: JSON.stringify({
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
        }),
        signal: AbortSignal.timeout(20000)
      }
    );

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
      return json({
        sucesso: false,
        ...erroGemini(resposta.status)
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
