
import { handleAuth } from "./auth.js";
import { getAuthenticatedUser } from "./security.js";
import { handleModuleAdmin } from "./module-admin.js";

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

  return { autorizado: true, user };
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
        return json({ sucesso: false, erro: "Método não permitido." }, 405);
      }

      const auth = await requireUser(request, env);
      if (!auth.autorizado) return auth.response;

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
        return json({ sucesso: false, erro: "Método não permitido." }, 405);
      }

      const auth = await requireUser(request, env);
      if (!auth.autorizado) return auth.response;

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

    // STATUS
    if (url.pathname === "/api/status") {
      return json({
        sucesso: true,
        projeto: "Yumi Nexus",
        versao: "1.3.0",
        status: "online"
      });
    }

    // SERVIÇOS
    if (url.pathname === "/api/services") {
      return json({
        sucesso: true,
        servicos: [
          {
            id: "bot",
            nome: "Yumi Bot",
            descricao: "Bots e integrações para Discord."
          },
          {
            id: "automations",
            nome: "Yumi Automations",
            descricao: "Criação e gerenciamento de automações."
          },
          {
            id: "projects",
            nome: "Yumi Projects",
            descricao: "Organização e gerenciamento de projetos."
          }
        ]
      });
    }

    // ARQUIVOS DO SITE
    return env.ASSETS.fetch(request);
  }
};
