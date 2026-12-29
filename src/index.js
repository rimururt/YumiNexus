
const MODEL = "gemini-3.8-flash";

function json(data, status = 200) {
  return Response.json(data, { status });
}

async function chatWithAI(request, env) {
  if (request.method !== "POST") {
    return json({ sucesso: false, erro: "Método não permitido." }, 405);
  }

  if (!env.GEMINI_API_KEY) {
    return json({
      sucesso: false,
      erro: "A IA não está configurada no servidor."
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
        })
      }
    );

    const dados = await resposta.json();

    if (!resposta.ok) {
      return json({
        sucesso: false,
        erro: "O serviço de IA não conseguiu responder. Tente novamente."
      }, 502);
    }

    const texto = dados.candidates?.[0]?.content?.parts
      ?.map(parte => parte.text || "")
      .join("")
      .trim();

    if (!texto) {
      return json({
        sucesso: false,
        erro: "A IA não retornou uma resposta."
      }, 502);
    }

    return json({
      sucesso: true,
      resposta: texto
    });

  } catch {
    return json({
      sucesso: false,
      erro: "Não foi possível processar sua mensagem."
    }, 500);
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
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=UTF-8"
      }
    });
  }
};
