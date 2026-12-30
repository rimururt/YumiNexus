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

  if (user.role !== "founder" || !FOUNDERS.includes(user.id)) {
    return json({
      sucesso: false,
      erro: "Apenas os fundadores podem acessar as estatísticas."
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
    return json({
      sucesso: false,
      erro: "Não foi possível carregar as estatísticas."
    }, 500);
  }
}