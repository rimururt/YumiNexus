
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

function isFounder(user) {
  return Boolean(
    user &&
    user.role === "founder" &&
    FOUNDERS.includes(user.id)
  );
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

async function authenticate(request, env) {
  const user = await getAuthenticatedUser(request, env);

  if (!user) {
    return {
      ok: false,
      response: json({
        sucesso: false,
        erro: "Você precisa estar conectado."
      }, 401)
    };
  }

  return { ok: true, user };
}

async function hasPermission(user, permission, env) {
  if (isFounder(user)) return true;

  const access = await getAdminAccessFromDB(user, env);

  return Boolean(
    access.authorized &&
    access.permissions.includes(permission)
  );
}

async function getRole(roleId, env) {
  return env.DB.prepare(`
    SELECT id, name, is_system
    FROM admin_roles
    WHERE id = ?
    LIMIT 1
  `).bind(roleId).first();
}

async function criarSolicitacao(request, env, user) {
  if (!sameOrigin(request)) {
    return json({
      sucesso: false,
      erro: "Origem não autorizada."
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

  const tipo = String(body.tipo || "").trim();
  const agora = Math.floor(Date.now() / 1000);

  let payload;
  let targetUserId = null;

  if (tipo === "role_change") {
    const allowed =
      await hasPermission(user, "users.manage", env) ||
      await hasPermission(user, "team.manage", env);

    const userId = String(body.user_id || "").trim();
    const roleId = String(body.role || "").trim().toLowerCase();

    if (!allowed) {
      return json({
        sucesso: false,
        erro: "Seu cargo não permite solicitar mudanças na equipe."
      }, 403);
    }

    if (!userId || !roleId) {
      return json({
        sucesso: false,
        erro: "Informe o membro e o cargo."
      }, 400);
    }

    // Administradores só podem solicitar Moderador ou Suporte.
    if (
      !isFounder(user) &&
      !["moderator", "support"].includes(roleId)
    ) {
      return json({
        sucesso: false,
        erro: "Administradores só podem solicitar os cargos de Moderador ou Suporte."
      }, 403);
    }

    if (
      FOUNDERS.includes(userId) ||
      userId === user.id ||
      roleId === "founder"
    ) {
      return json({
        sucesso: false,
        erro: "Esta alteração não é permitida."
      }, 403);
    }

    const role = await getRole(roleId, env);

    if (!role || role.id === "founder") {
      return json({
        sucesso: false,
        erro: "Cargo não encontrado ou não permitido."
      }, 404);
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

    // Administradores só podem solicitar alterações para usuários comuns.
    if (!isFounder(user) && target.role !== "user") {
      return json({
        sucesso: false,
        erro: "Administradores só podem solicitar alterações para usuários comuns."
      }, 403);
    }

    if (target.role === roleId) {
      return json({
        sucesso: false,
        erro: "O membro já possui esse cargo."
      }, 400);
    }

    payload = {
      user_id: userId,
      nome: target.display_name,
      cargo_anterior: target.role,
      novo_cargo: roleId,
      novo_cargo_nome: role.name
    };

    targetUserId = userId;

  } else if (tipo === "team_removal") {
    const allowed =
      await hasPermission(user, "users.manage", env) ||
      await hasPermission(user, "team.manage", env);

    const userId = String(body.user_id || "").trim();

    if (!allowed) {
      return json({
        sucesso: false,
        erro: "Seu cargo não permite solicitar remoções da equipe."
      }, 403);
    }

    if (!userId || FOUNDERS.includes(userId) || userId === user.id) {
      return json({
        sucesso: false,
        erro: "Esta remoção não é permitida."
      }, 403);
    }

    const target = await env.DB.prepare(`
      SELECT id, display_name, role
      FROM users
      WHERE id = ?
      LIMIT 1
    `).bind(userId).first();

    if (!target || target.role === "founder" || target.role === "user") {
      return json({
        sucesso: false,
        erro: "Membro administrativo não encontrado ou protegido."
      }, 404);
    }

    const targetRole = await getRole(target.role, env);

    if (!targetRole) {
      return json({
        sucesso: false,
        erro: "O cargo atual do membro não foi encontrado."
      }, 400);
    }

    payload = {
      user_id: userId,
      nome: target.display_name,
      cargo_anterior: target.role,
      novo_cargo: "user"
    };

    targetUserId = userId;

  } else if (tipo === "module_access") {
    const allowed = await hasPermission(
      user,
      "permissions.manage",
      env
    );

    if (!allowed) {
      return json({
        sucesso: false,
        erro: "Seu cargo não permite solicitar mudanças de permissões."
      }, 403);
    }

    const userId = String(body.user_id || "").trim();
    const moduleId = String(body.module_id || "").trim();
    const active = body.active;
    const expiresAt = body.expires_at ?? null;

    if (!userId || !moduleId || typeof active !== "boolean") {
      return json({
        sucesso: false,
        erro: "Informe usuário, módulo e estado do acesso."
      }, 400);
    }

    if (
      expiresAt !== null &&
      (
        !Number.isSafeInteger(expiresAt) ||
        expiresAt <= agora
      )
    ) {
      return json({
        sucesso: false,
        erro: "Data de expiração inválida."
      }, 400);
    }

    const target = await env.DB.prepare(`
      SELECT id, display_name
      FROM users
      WHERE id = ? AND status = 'active'
      LIMIT 1
    `).bind(userId).first();

    const module = await env.DB.prepare(`
      SELECT id, name
      FROM modules
      WHERE id = ? AND active = 1
      LIMIT 1
    `).bind(moduleId).first();

    if (!target || !module) {
      return json({
        sucesso: false,
        erro: "Usuário ou módulo não encontrado."
      }, 404);
    }

    const current = await env.DB.prepare(`
      SELECT active, expires_at
      FROM user_module_access
      WHERE user_id = ? AND module_id = ?
      LIMIT 1
    `).bind(userId, moduleId).first();

    payload = {
      user_id: userId,
      nome: target.display_name,
      module_id: moduleId,
      modulo: module.name,
      active,
      expires_at: expiresAt,
      acesso_anterior: current || null
    };

    targetUserId = userId;

  } else {
    return json({
      sucesso: false,
      erro: "Tipo de solicitação inválido."
    }, 400);
  }

  try {
    const pending = tipo === "module_access"
      ? await env.DB.prepare(`
          SELECT id
          FROM admin_approval_requests
          WHERE status = 'pending'
            AND request_type = ?
            AND target_user_id = ?
            AND json_extract(payload_json, '$.module_id') = ?
          LIMIT 1
        `).bind(
          tipo,
          targetUserId,
          payload.module_id
        ).first()
      : await env.DB.prepare(`
          SELECT id
          FROM admin_approval_requests
          WHERE status = 'pending'
            AND request_type = ?
            AND target_user_id IS ?
          LIMIT 1
        `).bind(tipo, targetUserId).first();

    if (pending) {
      return json({
        sucesso: false,
        erro: "Já existe uma solicitação pendente para este membro."
      }, 409);
    }

    const id = crypto.randomUUID();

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
        VALUES (?, ?, ?, ?, ?, ?, 'pending')
      `).bind(
        id,
        tipo,
        targetUserId,
        JSON.stringify(payload),
        user.id,
        agora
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
        id,
        user.id,
        targetUserId,
        JSON.stringify({
          ...payload,
          request_type: tipo
        }),
        agora
      )
    ]);

    return json({
      sucesso: true,
      mensagem: "Solicitação enviada para aprovação dos Fundadores.",
      solicitacao_id: id,
      status: "pending"
    }, 201);

  } catch (error) {
    console.error("Erro ao criar solicitação:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível registrar a solicitação."
    }, 500);
  }
}

async function listarSolicitacoes(env) {
  const result = await env.DB.prepare(`
    SELECT
      requests.*,
      requester.display_name AS requester_name,
      reviewer.display_name AS reviewer_name,
      target.display_name AS target_name
    FROM admin_approval_requests AS requests
    LEFT JOIN users AS requester
      ON requester.id = requests.requested_by
    LEFT JOIN users AS reviewer
      ON reviewer.id = requests.reviewed_by
    LEFT JOIN users AS target
      ON target.id = requests.target_user_id
    ORDER BY
      CASE requests.status
        WHEN 'pending' THEN 1
        WHEN 'approved' THEN 2
        ELSE 3
      END,
      requests.requested_at DESC
    LIMIT 200
  `).all();

  return json({
    sucesso: true,
    solicitacoes: (result.results || []).map(item => {
      let dados = {};

      try {
        dados = JSON.parse(item.payload_json);
      } catch {
        dados = {};
      }

      return {
        id: item.id,
        tipo: item.request_type,
        alvo_id: item.target_user_id,
        alvo_nome: item.target_name,
        dados,
        solicitado_por: item.requested_by,
        solicitante_nome: item.requester_name,
        solicitado_em: item.requested_at,
        status: item.status,
        avaliado_por: item.reviewed_by,
        avaliador_nome: item.reviewer_name,
        avaliado_em: item.reviewed_at,
        observacao: item.review_note
      };
    })
  });
}

async function listarLogs(env) {
  const result = await env.DB.prepare(`
    SELECT
      logs.id,
      logs.request_id,
      logs.action,
      logs.actor_id,
      logs.target_user_id,
      logs.before_json,
      logs.after_json,
      logs.details_json,
      logs.created_at,
      actor.display_name AS actor_name,
      target.display_name AS target_name
    FROM admin_audit_logs AS logs
    LEFT JOIN users AS actor
      ON actor.id = logs.actor_id
    LEFT JOIN users AS target
      ON target.id = logs.target_user_id
    ORDER BY logs.created_at DESC
    LIMIT 300
  `).all();

  function parse(value) {
    if (!value) return null;

    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  return json({
    sucesso: true,
    logs: (result.results || []).map(item => ({
      id: item.id,
      request_id: item.request_id,
      acao: item.action,
      ator_id: item.actor_id,
      ator_nome: item.actor_name,
      alvo_id: item.target_user_id,
      alvo_nome: item.target_name,
      antes: parse(item.before_json),
      depois: parse(item.after_json),
      detalhes: parse(item.details_json),
      criado_em: item.created_at
    }))
  });
}

async function avaliarSolicitacao(request, env, founder) {
  if (!sameOrigin(request)) {
    return json({
      sucesso: false,
      erro: "Origem não autorizada."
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

  const requestId = String(body.request_id || "").trim();
  const decision = String(body.decision || "").trim().toLowerCase();
  const note = String(body.note || "").trim().slice(0, 500);

  if (!requestId || !["approved", "rejected"].includes(decision)) {
    return json({
      sucesso: false,
      erro: "Solicitação ou decisão inválida."
    }, 400);
  }

  try {
    const approval = await env.DB.prepare(`
      SELECT *
      FROM admin_approval_requests
      WHERE id = ?
      LIMIT 1
    `).bind(requestId).first();

    if (!approval) {
      return json({
        sucesso: false,
        erro: "Solicitação não encontrada."
      }, 404);
    }

    if (approval.status !== "pending") {
      return json({
        sucesso: false,
        erro: "Esta solicitação já foi avaliada."
      }, 409);
    }

    let payload;

    try {
      payload = JSON.parse(approval.payload_json);
    } catch {
      return json({
        sucesso: false,
        erro: "Dados da solicitação inválidos."
      }, 400);
    }

    const now = Math.floor(Date.now() / 1000);
    let claim;

    if (
      decision === "approved" &&
      ["role_change", "team_removal"].includes(approval.request_type)
    ) {
      if (
        !payload.user_id ||
        !payload.cargo_anterior ||
        payload.user_id !== approval.target_user_id ||
        FOUNDERS.includes(payload.user_id) ||
        payload.user_id === founder.id
      ) {
        return json({
          sucesso: false,
          erro: "Dados da alteração inválidos ou membro protegido."
        }, 400);
      }

      const previousRole = payload.cargo_anterior;

      const target = await env.DB.prepare(`
        SELECT id, role
        FROM users
        WHERE id = ?
        LIMIT 1
      `).bind(payload.user_id).first();

      if (
        !target ||
        target.role !== previousRole ||
        target.role === "founder"
      ) {
        return json({
          sucesso: false,
          erro: "O cargo atual do membro mudou ou ele está protegido."
        }, 409);
      }

      if (approval.request_type === "role_change") {
        const newRole = String(payload.novo_cargo || "");

        if (!newRole || newRole === "founder") {
          return json({
            sucesso: false,
            erro: "Cargo solicitado inválido."
          }, 400);
        }

        const role = await getRole(newRole, env);

        if (!role || role.id === "founder") {
          return json({
            sucesso: false,
            erro: "O cargo solicitado não existe mais."
          }, 400);
        }

      } else {
        if (payload.novo_cargo !== "user") {
          return json({
            sucesso: false,
            erro: "Dados da remoção inválidos."
          }, 400);
        }

        const previous = await getRole(previousRole, env);

        if (!previous || previousRole === "founder") {
          return json({
            sucesso: false,
            erro: "O cargo anterior não é válido para remoção."
          }, 400);
        }
      }

      claim = env.DB.prepare(`
        UPDATE admin_approval_requests
        SET
          status = 'approved',
          reviewed_by = ?,
          reviewed_at = ?,
          review_note = ?
        WHERE id = ?
          AND status = 'pending'
          AND EXISTS (
            SELECT 1
            FROM users
            WHERE users.id = admin_approval_requests.target_user_id
              AND users.role = ?
              AND users.role <> 'founder'
          )
      `).bind(
        founder.id,
        now,
        note || null,
        requestId,
        previousRole
      );

    } else if (
      decision === "approved" &&
      approval.request_type === "module_access"
    ) {
      if (
        typeof payload.active !== "boolean" ||
        !payload.user_id ||
        !payload.module_id ||
        payload.user_id !== approval.target_user_id
      ) {
        return json({
          sucesso: false,
          erro: "Dados da permissão inválidos."
        }, 400);
      }

      claim = env.DB.prepare(`
        UPDATE admin_approval_requests
        SET
          status = 'approved',
          reviewed_by = ?,
          reviewed_at = ?,
          review_note = ?
        WHERE id = ?
          AND status = 'pending'
          AND EXISTS (
            SELECT 1
            FROM users
            WHERE users.id = admin_approval_requests.target_user_id
              AND users.status = 'active'
          )
          AND EXISTS (
            SELECT 1
            FROM modules
            WHERE modules.id = ?
              AND modules.active = 1
          )
      `).bind(
        founder.id,
        now,
        note || null,
        requestId,
        payload.module_id
      );

    } else if (decision === "rejected") {
      claim = env.DB.prepare(`
        UPDATE admin_approval_requests
        SET
          status = 'rejected',
          reviewed_by = ?,
          reviewed_at = ?,
          review_note = ?
        WHERE id = ? AND status = 'pending'
      `).bind(
        founder.id,
        now,
        note || null,
        requestId
      );

    } else {
      return json({
        sucesso: false,
        erro: "Tipo de solicitação não reconhecido."
      }, 400);
    }

    const statements = [claim];

    if (
      decision === "approved" &&
      ["role_change", "team_removal"].includes(approval.request_type)
    ) {
      statements.push(
        env.DB.prepare(`
          UPDATE users
          SET role = ?, updated_at = ?
          WHERE id = ?
            AND role = ?
            AND role <> 'founder'
        `).bind(
          approval.request_type === "team_removal"
            ? "user"
            : payload.novo_cargo,
          now,
          payload.user_id,
          payload.cargo_anterior
        )
      );
    }

    if (
      decision === "approved" &&
      approval.request_type === "module_access"
    ) {
      statements.push(
        env.DB.prepare(`
          INSERT INTO user_module_access (
            id,
            user_id,
            module_id,
            granted_by,
            expires_at,
            active,
            created_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, module_id)
          DO UPDATE SET
            granted_by = excluded.granted_by,
            expires_at = excluded.expires_at,
            active = excluded.active
        `).bind(
          crypto.randomUUID(),
          payload.user_id,
          payload.module_id,
          founder.id,
          payload.expires_at,
          payload.active ? 1 : 0,
          now
        )
      );
    }

    const results = await env.DB.batch(statements);
    const claimResult = results[0];

    if (!claimResult.meta || claimResult.meta.changes !== 1) {
      return json({
        sucesso: false,
        erro: "A solicitação já foi avaliada ou os dados de origem mudaram."
      }, 409);
    }

    await env.DB.prepare(`
      INSERT INTO admin_audit_logs (
        id,
        request_id,
        action,
        actor_id,
        target_user_id,
        before_json,
        after_json,
        details_json,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      requestId,
      decision,
      founder.id,
      approval.target_user_id,
      JSON.stringify(
        payload.cargo_anterior ||
        payload.acesso_anterior ||
        null
      ),
      JSON.stringify(
        decision === "approved"
          ? approval.request_type === "team_removal"
            ? "user"
            : payload.novo_cargo || {
                active: payload.active,
                expires_at: payload.expires_at
              }
          : null
      ),
      JSON.stringify({
        note,
        request_type: approval.request_type
      }),
      now
    ).run();

    return json({
      sucesso: true,
      mensagem: decision === "approved"
        ? "Solicitação aprovada."
        : "Solicitação negada.",
      status: decision
    });

  } catch (error) {
    console.error("Erro ao avaliar solicitação:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível processar a avaliação."
    }, 500);
  }
}

export async function handleAdminApprovals(request, env) {
  const auth = await authenticate(request, env);

  if (!auth.ok) return auth.response;

  const user = auth.user;

  try {
    if (request.method === "POST") {
      return await criarSolicitacao(request, env, user);
    }

    // Somente os Fundadores podem visualizar e avaliar solicitações.
    if (
      request.method === "GET" ||
      request.method === "PATCH"
    ) {
      if (!isFounder(user)) {
        return json({
          sucesso: false,
          erro: "Somente os Fundadores podem acessar as aprovações."
        }, 403);
      }
    }

    if (request.method === "GET") {
      const url = new URL(request.url);
      const view = url.searchParams.get("view");

      if (view === "logs") {
        return await listarLogs(env);
      }

      return await listarSolicitacoes(env);
    }

    if (request.method === "PATCH") {
      return await avaliarSolicitacao(request, env, user);
    }

    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);

  } catch (error) {
    console.error("Erro no painel de aprovações:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível processar a solicitação."
    }, 500);
  }
}
