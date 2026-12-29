
const MODEL_PRIMARY = "gemini-3.8-flash";
const MODEL_FALLBACK = "gemini-3.5-flash-lite";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

function erroGemini(status) {
  const erros = {
    400: "A solicitação enviada ao Gemini é inválida.",
    401: "A chave da API não foi autorizada.",
    403: "A API não permitiu esta solicitação.",
    404: "O modelo solicitado não foi encontrado.",
    429: "Limite de solicitações atingido. Tente novamente mais tarde.",
    503: "O Gemini está com alta demanda. Tente novamente em instantes."
  };

  return erros[status] || "Não foi possível obter uma resposta do Gemini.";
}

async function consultarGemini(modelo, payload, apiKey) {
  const resposta = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000)
    }
  );

  const dados = await resposta.json();

  return { resposta, dados };
}

async function chatWithAI(request, env) {
  if (request.method !== "POST") {
    return json({ sucesso: false, erro: "Método não permitido." }, 405);
  }

  if (!env.GEMINI_API_KEY) {
    return json({
      sucesso: false,
      codigo: "API_KEY_MISSING",
      erro: "A chave da API Gemini não está configurada."
    }, 500);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({
      sucesso: false,
      erro: "Corpo da solicitação inválido."
    }, 400);
  }

  const mensagem = String(body.mensagem || "").trim();

  if (!mensagem || mensagem.length > 4000) {
    return json({
      sucesso: false,
      erro: "A mensagem deve ter entre 1 e 4000 caracteres."
    }, 400);
  }

  const payload = {
    contents: [
      {
        role: "user",
        parts: [{ text: mensagem }]
      }
    ],
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 2048
    }
  };

  const modelos = [MODEL_PRIMARY, MODEL_FALLBACK];

  for (let i = 0; i < modelos.length; i++) {
    const modelo = modelos[i];

    try {
      const resultado = await consultarGemini(
        modelo,
        payload,
        env.GEMINI_API_KEY
      );

      const { resposta, dados } = resultado;

      if (resposta.ok) {
        const texto = dados.candidates?.[0]?.content?.parts
          ?.map(parte => parte.text || "")
          .join("")
          .trim();

        if (!texto) {
          return json({
            sucesso: false,
            codigo: "EMPTY_RESPONSE",
            erro: "O Gemini retornou uma resposta vazia.",
            modelo
          }, 502);
        }

        return json({
          sucesso: true,
          resposta: texto,
          modelo
        });
      }

      if (resposta.status === 503 && i === 0) {
        continue;
      }

      return json({
        sucesso: false,
        codigo: resposta.status === 503
          ? "GEMINI_BUSY"
          : "GEMINI_ERROR",
        erro: erroGemini(resposta.status),
        status_google: resposta.status,
        detalhe_google: dados.error?.message || "Sem detalhes adicionais.",
        modelo
      }, resposta.status >= 400 && resposta.status < 600
        ? resposta.status
        : 502);

    } catch (erro) {
      return json({
        sucesso: false,
        codigo: "GEMINI_CONNECTION_ERROR",
        erro: "Não foi possível conectar ao Google Gemini.",
        detalhe_google: erro.message,
        modelo
      }, 502);
    }
  }

  return json({
    sucesso: false,
    codigo: "GEMINI_BUSY",
    erro: "Os modelos Gemini estão temporariamente indisponíveis."
  }, 503);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/status") {
      return json({
        sucesso: true,
        projeto: "Yumi Nexus",
        versao: "1.0.0",
        status: "online"
      });
    }

    if (url.pathname === "/api/services") {
      return json({
        sucesso: true,
        servicos: [
          {
            id: "bot",
            nome: "Yumi Bot",
            descricao: "Bots e automações para Discord."
          },
          {
            id: "ai",
            nome: "Yumi AI",
            descricao: "Assistente inteligente com IA."
          },
          {
            id: "dashboard",
            nome: "Yumi Dashboard",
            descricao: "Painel de gerenciamento online."
          }
        ]
      });
    }

    if (url.pathname === "/api/ai/chat") {
      return chatWithAI(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};
