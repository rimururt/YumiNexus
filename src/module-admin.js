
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

async function authorize(request, env) {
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

  // Fundadores autorizados possuem acesso total.
  if (!isFounder(user)) {
    const access = await getAdminAccessFromDB(user, env);

    if (
      !access.authorized ||
      !access.permissions.includes("permissions.manage")
    ) {
      return {
        ok: false,
        response: json({
          sucesso: false,
          erro: "Seu cargo não permite gerenciar permissões."
        }, 403)
      };
    }
  }

  return { ok: true, user };
}

async function listarPermissoes(env) {
  const now = Math.floor(Date.now() / 1000);

  const [usersResult, modulesResult, accessResult] =
    await Promise.all([
      env.DB.prepare(`
        SELECT id, display_name, email, role
        FROM users
        WHERE status = 'active'
        ORDER BY display_name
      `).all(),

      env.DB.prepare(`
        SELECT id, name, description
        FROM modules
        WHERE active = 1
        ORDER BY name
      `).all(),

      env.DB.prepare(`
        SELECT
          user_id,
          module_id,
          active,
          expires_at
        FROM user_module_access
      `).all()
    ]);

  const acessos = (accessResult.results || []).map(access => ({
    usuario_id: access.user_id,
    modulo_id: access.module_id,
    ativo: access.active === 1 &&
      (access.expires_at === null || access.expires_at > now),
    expira_em: access.expires_at
  }));

  return json({
    sucesso: true,
    usuarios: (usersResult.results || []).map(user => ({
      id: user.id,
      nome: user.display_name,
      email: user.email,
      cargo: user.role
    })),
    modulos: (modulesResult.results || []).map(module => ({
      id: module.id,
      nome: module.name,
      descricao: module.description
    })),
    acessos
  });
}

async function solicitarAlteracao(request, env, user) {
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

  const now = Math.floor(Date.now() / 1000);

  if (
    expiresAt !== null &&
    (!Number.isSafeInteger(expiresAt) || expiresAt <= now)
  ) {
    return json({
      sucesso: false,
      erro: "Data de expiração inválida."
    }, 400);
  }

  try {
    const [target, module, current] = await Promise.all([
      env.DB.prepare(`
        SELECT id, display_name
        FROM users
        WHERE id = ? AND status = 'active'
        LIMIT 1
      `).bind(userId).first(),

      env.DB.prepare(`
        SELECT id, name
        FROM modules
        WHERE id = ? AND active = 1
        LIMIT 1
      `).bind(moduleId).first(),

      env.DB.prepare(`
        SELECT active, expires_at
        FROM user_module_access
        WHERE user_id = ? AND module_id = ?
        LIMIT 1
      `).bind(userId, moduleId).first()
    ]);

    if (!target || !module) {
      return json({
        sucesso: false,
        erro: "Usuário ou módulo não encontrado ou inativo."
      }, 404);
    }

    const currentActive = Boolean(
      current &&
      current.active === 1 &&
      (current.expires_at === null || current.expires_at > now)
    );

    const currentExpiration = current?.expires_at ?? null;

    if (
      currentActive === active &&
      (!active || currentExpiration === expiresAt)
    ) {
      return json({
        sucesso: false,
        erro: "O acesso já está no estado solicitado."
      }, 400);
    }

    const pending = await env.DB.prepare(`
      SELECT id
      FROM admin_approval_requests
      WHERE status = 'pending'
        AND request_type = 'module_access'
        AND target_user_id = ?
      LIMIT 1
    `).bind(userId).first();

    if (pending) {
      return json({
        sucesso: false,
        erro: "Já existe uma solicitação de permissão pendente para este usuário."
      }, 409);
    }

    const requestId = crypto.randomUUID();

    const payload = {
      user_id: userId,
      nome: target.display_name,
      module_id: moduleId,
      modulo: module.name,
      active,
      expires_at: expiresAt,
      acesso_anterior: current || null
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
        VALUES (?, 'module_access', ?, ?, ?, ?, 'pending')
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
      status: "pending"
    }, 201);

  } catch (error) {
    console.error("Erro ao solicitar alteração de permissão:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível registrar a solicitação."
    }, 500);
  }
}

export async function handleModuleAdmin(request, env) {
  if (request.method !== "GET" && request.method !== "POST") {
    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);
  }

  const auth = await authorize(request, env);

  if (!auth.ok) return auth.response;

  try {
    if (request.method === "GET") {
      return await listarPermissoes(env);
    }

    return await solicitarAlteracao(request, env, auth.user);

  } catch (error) {
    console.error("Erro no gerenciamento de permissões:", error);

    return json({
      sucesso: false,
      erro: "Erro interno ao gerenciar permissões."
    }, 500);
  }
}
