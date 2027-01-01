
import { getAuthenticatedUser } from "./security.js";
import { getAdminAccessFromDB } from "./admin-access.js";

const FOUNDERS = [
  "f85e1c0c-a875-4a86-8452-169e8d535117",
  "9dca08fc-f00b-4125-b94e-46e2f6f4db28"
];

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

  const access = await getAdminAccessFromDB(user, env);

  if (!access.authorized) {
    return json({
      sucesso: false,
      erro: "Você não tem acesso ao painel administrativo."
    }, 403);
  }

  // LISTAR EQUIPE
  // team.manage também permite visualizar a equipe.
  if (request.method === "GET") {
    const canView =
      access.permissions.includes("team.view") ||
      access.permissions.includes("team.manage");

    if (!canView) {
      return json({
        sucesso: false,
        erro: "Você não tem permissão para visualizar a equipe."
      }, 403);
    }

    try {
      const result = await env.DB.prepare(`
        SELECT
          u.id,
          u.display_name,
          u.username,
          u.email,
          u.role,
          u.status,
          u.created_at,
          r.name AS role_name,
          r.sort_order AS role_order
        FROM users u
        INNER JOIN admin_roles r
          ON r.id = u.role
        ORDER BY
          r.sort_order ASC,
          u.display_name COLLATE NOCASE ASC
      `).all();

      return json({
        sucesso: true,
        equipe: (result.results || []).map(member => ({
          id: member.id,
          nome: member.display_name,
          username: member.username,
          email: member.email,
          cargo: member.role,
          cargo_nome: member.role_name,
          status: member.status,
          criado_em: member.created_at,
          protegido: isFounder({
            id: member.id,
            role: member.role
          })
        }))
      });

    } catch (error) {
      console.error("Erro ao carregar equipe:", error);

      return json({
        sucesso: false,
        erro: "Não foi possível carregar a equipe."
      }, 500);
    }
  }

  // SOLICITAR ALTERAÇÃO DE CARGO
  if (request.method === "PATCH") {
    if (
      !access.permissions.includes("team.manage") ||
      !isFounder(user)
    ) {
      return json({
        sucesso: false,
        erro: "Somente os Fundadores podem utilizar esta operação."
      }, 403);
    }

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

    if (!userId || !newRole) {
      return json({
        sucesso: false,
        erro: "Membro ou cargo inválido."
      }, 400);
    }

    if (
      FOUNDERS.includes(userId) ||
      userId === user.id ||
      newRole === "founder"
    ) {
      return json({
        sucesso: false,
        erro: "Esta alteração não é permitida."
      }, 403);
    }

    try {
      const role = await env.DB.prepare(`
        SELECT id, name, is_system
        FROM admin_roles
        WHERE id = ?
        LIMIT 1
      `).bind(newRole).first();

      if (!role || role.id === "founder") {
        return json({
          sucesso: false,
          erro: "O cargo selecionado não existe ou não pode ser atribuído."
        }, 400);
      }

      const target = await env.DB.prepare(`
        SELECT id, display_name, role
        FROM users
        WHERE id = ?
        LIMIT 1
      `).bind(userId).first();

      if (!target || target.role === "founder") {
        return json({
          sucesso: false,
          erro: "Membro não encontrado ou protegido."
        }, 404);
      }

      if (target.role === newRole) {
        return json({
          sucesso: false,
          erro: "O membro já possui esse cargo."
        }, 400);
      }

      const pending = await env.DB.prepare(`
        SELECT id
        FROM admin_approval_requests
        WHERE status = 'pending'
          AND request_type = 'role_change'
          AND target_user_id = ?
        LIMIT 1
      `).bind(userId).first();

      if (pending) {
        return json({
          sucesso: false,
          erro: "Já existe uma alteração de cargo pendente para este membro."
        }, 409);
      }

      const now = Math.floor(Date.now() / 1000);
      const requestId = crypto.randomUUID();

      const payload = {
        user_id: userId,
        nome: target.display_name,
        cargo_anterior: target.role,
        novo_cargo: newRole,
        novo_cargo_nome: role.name
      };

      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO admin_approval_requests (
            id,
            request_type,
            target_user_id,
            payload_json,
            requested_by,
            requested_at,
            status
          )
          VALUES (?, 'role_change', ?, ?, ?, ?, 'pending')
        `).bind(
          requestId,
          userId,
          JSON.stringify(payload),
          user.id,
          now
        ),

        env.DB.prepare(`
          INSERT INTO admin_audit_logs (
            id,
            request_id,
            action,
            actor_id,
            target_user_id,
            details_json,
            created_at
          )
          VALUES (?, ?, 'request_created', ?, ?, ?, ?)
        `).bind(
          crypto.randomUUID(),
          requestId,
          user.id,
          userId,
          JSON.stringify(payload),
          now
        )
      ]);

      return json({
        sucesso: true,
        mensagem: "Solicitação enviada para aprovação dos Fundadores.",
        solicitacao_id: requestId,
        status: "pending",
        membro: {
          id: userId,
          cargo_atual: target.role,
          cargo_solicitado: newRole,
          cargo_nome: role.name
        }
      }, 201);

    } catch (error) {
      console.error("Erro ao solicitar alteração de cargo:", error);

      return json({
        sucesso: false,
        erro: "Não foi possível enviar a solicitação de alteração."
      }, 500);
    }
  }

  return json({
    sucesso: false,
    erro: "Método não permitido."
  }, 405);
}
