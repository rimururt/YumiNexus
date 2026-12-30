
import { getAuthenticatedUser } from "./security.js";
import { getAdminAccess } from "./admin-access.js";

const FOUNDERS = [
  "f85e1c0c-a875-4a86-8452-169e8d535117",
  "9dca08fc-f00b-4125-b94e-46e2f6f4db28"
];

const TEAM_ROLES = [
  "admin",
  "moderator",
  "support"
];

const ROLE_LABELS = {
  founder: "Fundador",
  admin: "Administrador",
  moderator: "Moderador",
  support: "Suporte"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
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

function isFounder(user) {
  return Boolean(
    user &&
    user.role === "founder" &&
    FOUNDERS.includes(user.id)
  );
}

export async function handleAdminTeam(request, env) {
  const user = await getAuthenticatedUser(request, env);

  if (!user) {
    return json({
      sucesso: false,
      erro: "Você precisa estar conectado."
    }, 401);
  }

  const access = getAdminAccess(user);

  if (
    !isFounder(user) ||
    !access.permissions.includes("team.manage")
  ) {
    return json({
      sucesso: false,
      erro: "Somente os Fundadores podem gerenciar a equipe."
    }, 403);
  }

  if (request.method === "GET") {
    try {
      const result = await env.DB.prepare(`
        SELECT
          id,
          display_name,
          username,
          email,
          role,
          status,
          created_at
        FROM users
        WHERE role IN ('founder', 'admin', 'moderator', 'support')
        ORDER BY
          CASE role
            WHEN 'founder' THEN 1
            WHEN 'admin' THEN 2
            WHEN 'moderator' THEN 3
            WHEN 'support' THEN 4
          END,
          display_name ASC
      `).all();

      return json({
        sucesso: true,
        equipe: result.results.map(member => ({
          id: member.id,
          nome: member.display_name,
          username: member.username,
          email: member.email,
          cargo: member.role,
          cargo_nome: ROLE_LABELS[member.role],
          status: member.status,
          criado_em: member.created_at,
          protegido: isFounder(member)
        }))
      });
    } catch {
      return json({
        sucesso: false,
        erro: "Não foi possível carregar a equipe."
      }, 500);
    }
  }

  if (request.method === "PATCH") {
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

    const userId = String(body.user_id || "").trim();
    const newRole = String(body.role || "").trim().toLowerCase();

    if (!userId) {
      return json({
        sucesso: false,
        erro: "Membro não informado."
      }, 400);
    }

    if (!TEAM_ROLES.includes(newRole)) {
      return json({
        sucesso: false,
        erro: "Cargo inválido."
      }, 400);
    }

    if (FOUNDERS.includes(userId)) {
      return json({
        sucesso: false,
        erro: "Os cargos dos Fundadores são protegidos."
      }, 403);
    }

    if (userId === user.id) {
      return json({
        sucesso: false,
        erro: "Você não pode alterar seu próprio cargo."
      }, 403);
    }

    try {
      const target = await env.DB.prepare(`
        SELECT id, role
        FROM users
        WHERE id = ?
        LIMIT 1
      `).bind(userId).first();

      if (!target) {
        return json({
          sucesso: false,
          erro: "Membro não encontrado."
        }, 404);
      }

      if (target.role === "founder") {
        return json({
          sucesso: false,
          erro: "Não é permitido alterar o cargo de um Fundador."
        }, 403);
      }

      const result = await env.DB.prepare(`
        UPDATE users
        SET role = ?, updated_at = ?
        WHERE id = ?
          AND role <> 'founder'
      `).bind(
        newRole,
        Math.floor(Date.now() / 1000),
        userId
      ).run();

      if (!result.meta || result.meta.changes !== 1) {
        return json({
          sucesso: false,
          erro: "Não foi possível atualizar o cargo."
        }, 409);
      }

      return json({
        sucesso: true,
        mensagem: "Cargo atualizado com sucesso.",
        membro: {
          id: userId,
          cargo: newRole,
          cargo_nome: ROLE_LABELS[newRole]
        }
      });
    } catch {
      return json({
        sucesso: false,
        erro: "Erro ao atualizar o cargo da equipe."
      }, 500);
    }
  }

  return json({
    sucesso: false,
    erro: "Método não permitido."
  }, 405);
}
