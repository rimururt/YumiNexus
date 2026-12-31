
import { getAuthenticatedUser } from "./security.js";
import { hasAdminPermissionFromDB } from "./admin-access.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export async function handleAdminStats(request, env) {
  if (request.method !== "GET") {
    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);
  }

  const user = await getAuthenticatedUser(request, env);

  if (!user) {
    return json({
      sucesso: false,
      erro: "Você precisa estar conectado."
    }, 401);
  }

  const permitido = await hasAdminPermissionFromDB(
    user,
    "stats.view",
    env
  );

  if (!permitido) {
    return json({
      sucesso: false,
      erro: "Seu cargo não permite consultar as estatísticas."
    }, 403);
  }

  try {
    const now = Math.floor(Date.now() / 1000);

    const [users, activeUsers, modules, sessions] =
      await Promise.all([
        env.DB.prepare(
          "SELECT COUNT(*) AS total FROM users"
        ).first(),

        env.DB.prepare(`
          SELECT COUNT(*) AS total
          FROM users
          WHERE status = 'active'
        `).first(),

        env.DB.prepare(`
          SELECT COUNT(*) AS total
          FROM modules
          WHERE active = 1
        `).first(),

        env.DB.prepare(`
          SELECT COUNT(*) AS total
          FROM sessions
          INNER JOIN users ON users.id = sessions.user_id
          WHERE sessions.expires_at > ?
            AND users.status = 'active'
        `).bind(now).first()
      ]);

    return json({
      sucesso: true,
      estatisticas: {
        usuarios: users.total,
        usuarios_ativos: activeUsers.total,
        modulos_ativos: modules.total,
        sessoes_ativas: sessions.total
      },
      atualizado_em: now
    });

  } catch (error) {
    console.error("Erro ao carregar estatísticas:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível carregar as estatísticas."
    }, 500);
  }
}
