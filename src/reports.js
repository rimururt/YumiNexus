
import { getAuthenticatedUser } from "./security.js";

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

export async function handleReports(request, env) {
  const user = await getAuthenticatedUser(request, env);

  if (!user) {
    return json({
      sucesso: false,
      erro: "Você precisa estar conectado."
    }, 401);
  }

  try {
    // CONSULTAR SOMENTE AS PRÓPRIAS DENÚNCIAS
    if (request.method === "GET") {
      const result = await env.DB.prepare(`
        SELECT
          reports.id,
          reports.category,
          reports.description,
          reports.status,
          reports.created_at,
          reports.updated_at,
          target.display_name AS reported_name,
          target.username AS reported_username
        FROM reports
        INNER JOIN users AS target
          ON target.id = reports.reported_user_id
        WHERE reports.reporter_id = ?
        ORDER BY reports.created_at DESC
        LIMIT 100
      `).bind(user.id).all();

      return json({
        sucesso: true,
        denuncias: result.results.map(report => ({
          id: report.id,
          categoria: report.category,
          descricao: report.description,
          status: report.status,
          denunciado: {
            nome: report.reported_name,
            username: report.reported_username
          },
          criada_em: report.created_at,
          atualizada_em: report.updated_at
        }))
      });
    }

    // ENVIAR UMA DENÚNCIA
    if (request.method === "POST") {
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

      const reportedUsername = String(
        body.reported_username || ""
      ).trim().replace(/^@+/, "");

      const category = String(
        body.category || ""
      ).trim().toLowerCase();

      const description = String(
        body.description || ""
      ).trim();

      const allowedCategories = [
        "harassment",
        "spam",
        "inappropriate",
        "impersonation",
        "other"
      ];

      if (
        !reportedUsername ||
        !/^[a-zA-Z0-9_.-]{2,40}$/.test(reportedUsername)
      ) {
        return json({
          sucesso: false,
          erro: "Informe um nome de usuário válido."
        }, 400);
      }

      if (!allowedCategories.includes(category)) {
        return json({
          sucesso: false,
          erro: "Categoria de denúncia inválida."
        }, 400);
      }

      if (description.length < 20 || description.length > 2000) {
        return json({
          sucesso: false,
          erro: "A descrição deve ter entre 20 e 2000 caracteres."
        }, 400);
      }

      // LOCALIZAR A CONTA PELO NOME DE USUÁRIO
      const target = await env.DB.prepare(`
        SELECT id, username
        FROM users
        WHERE LOWER(username) = LOWER(?)
          AND status = 'active'
        LIMIT 1
      `).bind(reportedUsername).first();

      if (!target) {
        return json({
          sucesso: false,
          erro: "Usuário denunciado não encontrado ou inativo."
        }, 404);
      }

      // IMPEDIR AUTODENÚNCIA
      if (target.id === user.id) {
        return json({
          sucesso: false,
          erro: "Você não pode denunciar sua própria conta."
        }, 400);
      }

      const now = Math.floor(Date.now() / 1000);
      const reportId = crypto.randomUUID();
      const historyId = crypto.randomUUID();

      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO reports (
            id,
            reporter_id,
            reported_user_id,
            category,
            description,
            status,
            assigned_to,
            created_at,
            updated_at
          )
          VALUES (?, ?, ?, ?, ?, 'pending', NULL, ?, ?)
        `).bind(
          reportId,
          user.id,
          target.id,
          category,
          description,
          now,
          now
        ),

        env.DB.prepare(`
          INSERT INTO report_history (
            id,
            report_id,
            actor_id,
            action,
            details,
            created_at
          )
          VALUES (?, ?, ?, 'created', ?, ?)
        `).bind(
          historyId,
          reportId,
          user.id,
          "Denúncia enviada pelo usuário.",
          now
        )
      ]);

      return json({
        sucesso: true,
        mensagem: "Denúncia enviada com sucesso.",
        denuncia: {
          id: reportId,
          status: "pending",
          criada_em: now
        }
      }, 201);
    }

    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);

  } catch (error) {
    console.error("Erro na Central de Denúncias:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível processar a denúncia."
    }, 500);
  }
}
