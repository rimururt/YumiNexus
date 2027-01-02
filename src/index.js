
import { handleAuth } from "./auth.js";
import { handlePasswordReset } from "./password-reset.js";
import { getAuthenticatedUser } from "./security.js";
import { getAdminAccessFromDB } from "./admin-access.js";
import { handleModuleAdmin } from "./module-admin.js";
import { handleAvatar } from "./avatar.js";
import { handleAdminStats } from "./admin-stats.js";
import { handleAdminUsers } from "./admin-users.js";
import { handleAdminTeam } from "./admin-team.js";
import { handleAdminApprovals } from "./admin-approvals.js";
import { handleAdminRoles } from "./admin-roles.js";
import { handleReports } from "./reports.js";
import { handleAdminReports } from "./admin-reports.js";
import { handleTickets } from "./tickets.js";
import { handleAdminTickets } from "./admin-tickets.js";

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

function sameOrigin(request) {
  const origin = request.headers.get("Origin");

  if (!origin) return false;

  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function updateUsername(request, env, user) {
  if (!sameOrigin(request)) {
    return json({
      sucesso: false,
      erro: "Origem da requisição não autorizada."
    }, 403);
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

  const username = String(body.username || "").trim().toLowerCase();

  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return json({
      sucesso: false,
      erro: "Use de 3 a 20 caracteres: letras minúsculas, números ou _."
    }, 400);
  }

  if (username === user.username) {
    return json({
      sucesso: true,
      mensagem: "Este já é seu nome de usuário.",
      usuario: { username }
    });
  }

  try {
    const result = await env.DB.prepare(`
      UPDATE users
      SET username = ?, updated_at = ?
      WHERE id = ?
        AND NOT EXISTS (
          SELECT 1 FROM users
          WHERE username = ?
            AND id <> ?
        )
    `).bind(
      username,
      Math.floor(Date.now() / 1000),
      user.id,
      username,
      user.id
    ).run();

    if (!result.meta || result.meta.changes !== 1) {
      const exists = await env.DB.prepare(
        "SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1"
      ).bind(username, user.id).first();

      if (exists) {
        return json({
          sucesso: false,
          erro: "Este nome de usuário já está em uso."
        }, 409);
      }

      return json({
        sucesso: false,
        erro: "Não foi possível atualizar o nome de usuário."
      }, 500);
    }

    return json({
      sucesso: true,
      mensagem: "Nome de usuário atualizado.",
      usuario: { username }
    });

  } catch (error) {
    console.error("Erro ao atualizar username:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível atualizar o nome de usuário."
    }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // RECUPERAÇÃO DE SENHA
    if (url.pathname.startsWith("/api/auth/password-reset/")) {
      return handlePasswordReset(request, env);
    }

    // AUTENTICAÇÃO
    if (url.pathname.startsWith("/api/auth/")) {
      return handleAuth(request, env);
    }

    // FOTO DE PERFIL
    if (url.pathname === "/api/account/avatar") {
      const auth = await requireUser(request, env);
      if (!auth.autorizado) return auth.response;

      return handleAvatar(request, env, auth.user);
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
      if (!auth.autorizado) return auth.response;

      return json({
        sucesso: true,
        usuario: {
          id: auth.user.id,
          nome: auth.user.display_name,
          username: auth.user.username,
          email: auth.user.email,
          cargo: auth.user.role
        }
      });
    }

    // ALTERAÇÃO DO NOME DE USUÁRIO
    if (url.pathname === "/api/account/username") {
      if (request.method !== "POST") {
        return json({
          sucesso: false,
          erro: "Método não permitido."
        }, 405);
      }

      const auth = await requireUser(request, env);
      if (!auth.autorizado) return auth.response;

      return updateUsername(request, env, auth.user);
    }

    // MÓDULOS DISPONÍVEIS PARA O USUÁRIO
    if (url.pathname === "/api/modules") {
      if (request.method !== "GET") {
        return json({
          sucesso: false,
          erro: "Método não permitido."
        }, 405);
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

    // CENTRAL DE ATENDIMENTO DO USUÁRIO
    if (
      url.pathname === "/api/tickets" ||
      /^\/api\/tickets\/[a-f0-9-]+(?:\/messages)?$/i.test(url.pathname)
    ) {
      return handleTickets(request, env);
    }

    // CENTRAL DE DENÚNCIAS DO USUÁRIO
    if (url.pathname === "/api/reports") {
      return handleReports(request, env);
    }

    // CENTRAL ADMINISTRATIVA DE DENÚNCIAS
    if (url.pathname === "/api/admin/reports") {
      return handleAdminReports(request, env);
    }

    // CENTRAL ADMINISTRATIVA DE ATENDIMENTO
    if (
      url.pathname === "/api/admin/tickets" ||
      /^\/api\/admin\/tickets\/[a-f0-9-]+(?:\/messages)?$/i.test(url.pathname)
    ) {
      return handleAdminTickets(request, env);
    }

    // ACESSO AO PAINEL ADMINISTRATIVO
    if (url.pathname === "/api/admin/access") {
      if (request.method !== "GET") {
        return json({
          sucesso: false,
          erro: "Método não permitido."
        }, 405);
      }

      const auth = await requireUser(request, env);
      if (!auth.autorizado) return auth.response;

      const access = await getAdminAccessFromDB(auth.user, env);

      if (!access.authorized) {
        return json({
          sucesso: false,
          erro: "Seu cargo não possui acesso ao painel."
        }, 403);
      }

      return json({
        sucesso: true,
        cargo: access.role,
        cargo_nome: access.label,
        permissoes: access.permissions
      });
    }

    // GERENCIAMENTO DE CARGOS E PERMISSÕES
    if (url.pathname === "/api/admin/roles") {
      return handleAdminRoles(request, env);
    }

    // SOLICITAÇÕES E APROVAÇÕES DOS FUNDADORES
    if (url.pathname === "/api/admin/approvals") {
      return handleAdminApprovals(request, env);
    }

    // GERENCIAMENTO DA EQUIPE
    if (url.pathname === "/api/admin/team") {
      return handleAdminTeam(request, env);
    }

    // ADMINISTRAÇÃO DE PERMISSÕES DOS MÓDULOS
    if (url.pathname === "/api/admin/modules/access") {
      return handleModuleAdmin(request, env);
    }

    // GERENCIAMENTO DE USUÁRIOS
    if (url.pathname === "/api/admin/users") {
      return handleAdminUsers(request, env);
    }

    // ESTATÍSTICAS ADMINISTRATIVAS
    if (url.pathname === "/api/admin/stats") {
      return handleAdminStats(request, env);
    }

    // STATUS
    if (url.pathname === "/api/status") {
      return json({
        sucesso: true,
        projeto: "Yumi Nexus",
        versao: "1.4.0",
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
            descricao: "Organização e gerenciamento de tarefas automatizadas."
          },
          {
            id: "projects",
            nome: "Yumi Projects",
            descricao: "Organização e gerenciamento de projetos digitais."
          }
        ]
      });
    }

    return env.ASSETS.fetch(request);
  }
};
