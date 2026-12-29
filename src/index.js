
import { handleAuth } from "./auth.js";
import { getAuthenticatedUser } from "./security.js";
import { handleModuleAdmin } from "./module-admin.js";

const MODEL_PRIMARY = "gemini-3.8-flash";
const MODEL_FALLBACK = "gemini-3.5-flash-lite";

const YUMI_PERSONALITY = `
Você é Yumi, a assistente virtual oficial da Yumi Studio.

Seja simpática, profissional, natural e objetiva.
Ajude com tecnologia, programação, bots, automações e sistemas online.
Responda no idioma do usuário.
Nunca afirme ser uma pessoa real.
Não invente informações.
Não solicite senhas, tokens ou chaves secretas.
`;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function requireUser(request, env) {
  const user = await getAuthenticatedUser(request, env);

  if (!user) {
    return {
      autorizado: false,
      response: json({
        sucesso: false,
        erro: "Você precisa estar conectado para acessar este recurso."
      }, 401)
    };
  }

  return {
    autorizado: true,
    user
  };
}

function erroGemini(status) {
  const erros = {
    400: "Solicitação inválida.",
    401: "Chave da API não autorizada.",
    403: "Acesso à API não permitido.",
    404: "Modelo não encontrado.",
    429: "Limite de solicitações atingido.",
    503: "Gemini temporariamente ocupado."
  };

  return erros[status] || "Erro ao consultar o Gemini.";
}

function prepararHistorico(historico) {
  if (!Array.isArray(historico)) return [];

  return historico
    .slice(-10)
    .filter(item =>
      item &&
      ["user", "model"].includes(item.role) &&
      typeof item.text === "string"
    )
    .map(item => ({
      role: item.role,
      parts: [{
        text: item.text.trim().slice(0, 4000)
      }]
    }))
    .filter(item => item.parts[0].text.length > 0);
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
      erro: "Chave da API não configurada."
    }, 500);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({
      sucesso: false,
      erro: "JSON inválido."
    }, 400);
  }

  const mensagem = String(body.mensagem || "").trim();

  if (!mensagem || mensagem.length > 4000) {
    return json({
      sucesso: false,
      erro: "Mensagem inválida."
    }, 400);
  }

  const payload = {
    systemInstruction: {
      parts: [{ text: YUMI_PERSONALITY }]
    },
    contents: [
      ...prepararHistorico(body.historico),
      {
        role: "user",
        parts: [{ text: mensagem }]
      }
    ],
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 1024
    }
  };

  const modelos = [
    MODEL_PRIMARY,
    MODEL_FALLBACK
  ];

  for (let i = 0; i < modelos.length; i++) {
    const modelo = modelos[i];

    try {
      const resposta = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:streamGenerateContent?alt=sse`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(60000)
        }
      );

      if (resposta.status === 503 && i === 0) {
        continue;
      }

      if (!resposta.ok) {
        let dados = {};

        try {
          dados = await resposta.json();
        } catch {}

        return json({
          sucesso: false,
          codigo: "GEMINI_ERROR",
          erro: erroGemini(resposta.status),
          status_google: resposta.status,
          detalhe_google: dados.error?.message || "",
          modelo
        }, resposta.status);
      }

      if (!resposta.body) {
        return json({
          sucesso: false,
          erro: "O Gemini não iniciou a transmissão."
        }, 502);
      }

      return new Response(resposta.body, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-Accel-Buffering": "no"
        }
      });

    } catch (erro) {
      return json({
        sucesso: false,
        codigo: "GEMINI_CONNECTION_ERROR",
        erro: "Falha na conexão com o Gemini.",
        detalhe: erro.message,
        modelo
      }, 502);
    }
  }

  return json({
    sucesso: false,
    erro: "Modelos Gemini temporariamente indisponíveis."
  }, 503);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // AUTENTICAÇÃO
    if (url.pathname.startsWith("/api/auth/")) {
      return handleAuth(request, env);
    }

    // DADOS DA CONTA
    if (url.pathname === "/api/account") {
      if (request.method !== "GET") {
        return json({
          sucesso: false,
          erro: "Método não permitido."
        }, 405);
      }

      const auth = await requireUser(request, env);

      if (!auth.autorizado) {
        return auth.response;
      }

      return json({
        sucesso: true,
        usuario: {
          id: auth.user.id,
          nome: auth.user.display_name,
          email: auth.user.email,
          cargo: auth.user.role
        }
      });
    }

    // MÓDULOS E PERMISSÕES
    if (url.pathname === "/api/modules") {
      if (request.method !== "GET") {
        return json({
          sucesso: false,
          erro: "Método não permitido."
        }, 405);
      }

      const auth = await requireUser(request, env);

      if (!auth.autorizado) {
        return auth.response;
      }

      const now = Math.floor(Date.now() / 1000);

      const result = await env.DB.prepare(`
        SELECT
          modules.id,
          modules.name,
          modules.description,
          CASE
            WHEN user_module_access.id IS NOT NULL THEN 1
            ELSE 0
          END AS has_access
        FROM modules
        LEFT JOIN user_module_access
          ON user_module_access.module_id = modules.id
          AND user_module_access.user_id = ?
          AND user_module_access.active = 1
          AND (
            user_module_access.expires_at IS NULL
            OR user_module_access.expires_at > ?
          )
        WHERE modules.active = 1
        ORDER BY modules.name
      `).bind(auth.user.id, now).all();

      return json({
        sucesso: true,
        modulos: result.results.map(module => ({
          id: module.id,
          nome: module.name,
          descricao: module.description,
          acesso: module.has_access === 1
        }))
      });
    }

    // ADMINISTRAÇÃO DE PERMISSÕES
    if (url.pathname === "/api/admin/modules/access") {
      return handleModuleAdmin(request, env);
    }

    // STATUS PÚBLICO
    if (url.pathname === "/api/status") {
      return json({
        sucesso: true,
        projeto: "Yumi Nexus",
        versao: "1.2.0",
        status: "online"
      });
    }

    // SERVIÇOS PÚBLICOS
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

    // INTELIGÊNCIA ARTIFICIAL
    if (url.pathname === "/api/ai/chat") {
      return chatWithAI(request, env);
    }

    // ARQUIVOS DO SITE
    return env.ASSETS.fetch(request);
  }
};
