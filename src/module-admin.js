
import { getAuthenticatedUser } from "./security.js";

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

export async function handleModuleAdmin(request, env) {
  if (request.method !== "POST") {
    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);
  }

  const origin = request.headers.get("Origin");

  if (!origin || origin !== new URL(request.url).origin) {
    return json({
      sucesso: false,
      erro: "Origem não autorizada."
    }, 403);
  }

  const user = await getAuthenticatedUser(request, env);

  if (!user) {
    return json({
      sucesso: false,
      erro: "Você precisa estar conectado."
    }, 401);
  }

  if (
    user.role !== "founder" ||
    !FOUNDERS.includes(user.id)
  ) {
    return json({
      sucesso: false,
      erro: "Apenas os fundadores podem gerenciar permissões."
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
      erro: "Informe user_id, module_id e active."
    }, 400);
  }

  if (
    expiresAt !== null &&
    (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000))
  ) {
    return json({
      sucesso: false,
      erro: "Data de expiração inválida."
    }, 400);
  }

  const targetUser = await env.DB.prepare(
    "SELECT id FROM users WHERE id = ? AND status = 'active' LIMIT 1"
  ).bind(userId).first();

  if (!targetUser) {
    return json({
      sucesso: false,
      erro: "Usuário não encontrado ou inativo."
    }, 404);
  }

  const module = await env.DB.prepare(
    "SELECT id FROM modules WHERE id = ? AND active = 1 LIMIT 1"
  ).bind(moduleId).first();

  if (!module) {
    return json({
      sucesso: false,
      erro: "Módulo não encontrado ou inativo."
    }, 404);
  }

  const now = Math.floor(Date.now() / 1000);

  await env.DB.prepare(`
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
    userId,
    moduleId,
    user.id,
    expiresAt,
    active ? 1 : 0,
    now
  ).run();

  return json({
    sucesso: true,
    mensagem: active
      ? "Acesso concedido com sucesso."
      : "Acesso revogado com sucesso.",
    usuario_id: userId,
    modulo_id: moduleId,
    acesso: active,
    expira_em: expiresAt
  });
}
