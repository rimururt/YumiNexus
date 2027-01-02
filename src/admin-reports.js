
import { getAuthenticatedUser } from "./security.js";
import {
  getAdminAccessFromDB
} from "./admin-access.js";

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

export async function handleAdminReports(request, env) {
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
      erro: "Você não tem acesso administrativo."
    }, 403);
  }

  const canView =
    access.permissions.includes("moderation.view") ||
    access.permissions.includes("moderation.manage");

  const canManage =
    access.permissions.includes("moderation.manage");

  // LISTAR DENÚNCIAS OU CONSULTAR HISTÓRICO
  if (request.method === "GET") {
    if (!canView) {
      return json({
        sucesso: false,
        erro: "Você não tem permissão para visualizar denúncias."
      }, 403);
    }

    try {
      const url = new URL(request.url);
      const historyReportId = url.searchParams.get("history");

      // CONSULTAR HISTÓRICO DE UMA DENÚNCIA
      if (historyReportId) {
        const report = await env.DB.prepare(`
          SELECT id
          FROM reports
          WHERE id = ?
          LIMIT 1
        `).bind(historyReportId).first();

        if (!report) {
          return json({
            sucesso: false,
            erro: "Denúncia não encontrada."
          }, 404);
        }

        const history = await env.DB.prepare(`
          SELECT
            h.id,
            h.action,
            h.details,
            h.created_at,
            h.actor_id,
            actor.display_name AS actor_name,
            actor.username AS actor_username

          FROM report_history h

          LEFT JOIN users actor
            ON actor.id = h.actor_id

          WHERE h.report_id = ?

          ORDER BY h.created_at ASC
        `).bind(historyReportId).all();

        return json({
          sucesso: true,
          historico: (history.results || []).map(item => ({
            id: item.id,
            acao: item.action,
            detalhes: item.details,
            responsavel: item.actor_id
              ? {
                  id: item.actor_id,
                  nome: item.actor_name,
                  username: item.actor_username
                }
              : null,
            criada_em: item.created_at
          }))
        });
      }

      // LISTAR DENÚNCIAS
      const status = url.searchParams.get("status");

      const allowedStatuses = [
        "pending",
        "reviewing",
        "resolved",
        "rejected"
      ];

      let result;

      if (status && allowedStatuses.includes(status)) {
        result = await env.DB.prepare(`
          SELECT
            r.id,
            r.reporter_id,
            r.reported_user_id,
            r.category,
            r.description,
            r.status,
            r.assigned_to,
            r.created_at,
            r.updated_at,

            reporter.display_name AS reporter_name,
            reporter.username AS reporter_username,

            target.display_name AS reported_name,
            target.username AS reported_username,

            assigned.display_name AS assigned_name,
            assigned.username AS assigned_username

          FROM reports r

          INNER JOIN users reporter
            ON reporter.id = r.reporter_id

          INNER JOIN users target
            ON target.id = r.reported_user_id

          LEFT JOIN users assigned
            ON assigned.id = r.assigned_to

          WHERE r.status = ?

          ORDER BY
            CASE r.status
              WHEN 'pending' THEN 1
              WHEN 'reviewing' THEN 2
              WHEN 'resolved' THEN 3
              WHEN 'rejected' THEN 4
              ELSE 5
            END,
            r.created_at DESC

          LIMIT 200
        `).bind(status).all();

      } else {
        result = await env.DB.prepare(`
          SELECT
            r.id,
            r.reporter_id,
            r.reported_user_id,
            r.category,
            r.description,
            r.status,
            r.assigned_to,
            r.created_at,
            r.updated_at,

            reporter.display_name AS reporter_name,
            reporter.username AS reporter_username,

            target.display_name AS reported_name,
            target.username AS reported_username,

            assigned.display_name AS assigned_name,
            assigned.username AS assigned_username

          FROM reports r

          INNER JOIN users reporter
            ON reporter.id = r.reporter_id

          INNER JOIN users target
            ON target.id = r.reported_user_id

          LEFT JOIN users assigned
            ON assigned.id = r.assigned_to

          ORDER BY
            CASE r.status
              WHEN 'pending' THEN 1
              WHEN 'reviewing' THEN 2
              WHEN 'resolved' THEN 3
              WHEN 'rejected' THEN 4
              ELSE 5
            END,
            r.created_at DESC

          LIMIT 200
        `).all();
      }

      return json({
        sucesso: true,
        permissoes: {
          visualizar: canView,
          gerenciar: canManage
        },
        denuncias: (result.results || []).map(report => ({
          id: report.id,

          denunciante: {
            id: report.reporter_id,
            nome: report.reporter_name,
            username: report.reporter_username
          },

          denunciado: {
            id: report.reported_user_id,
            nome: report.reported_name,
            username: report.reported_username
          },

          categoria: report.category,
          descricao: report.description,
          status: report.status,

          responsavel: report.assigned_to
            ? {
                id: report.assigned_to,
                nome: report.assigned_name,
                username: report.assigned_username
              }
            : null,

          criada_em: report.created_at,
          atualizada_em: report.updated_at
        }))
      });

    } catch (error) {
      console.error(
        "Erro ao consultar denúncias:",
        error
      );

      return json({
        sucesso: false,
        erro: "Não foi possível carregar as denúncias."
      }, 500);
    }
  }

  // ATUALIZAR DENÚNCIA
  if (request.method === "PATCH") {
    if (!canManage) {
      return json({
        sucesso: false,
        erro: "Você não tem permissão para gerenciar denúncias."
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

    const reportId = String(
      body.report_id || ""
    ).trim();

    const newStatus = String(
      body.status || ""
    ).trim().toLowerCase();

    const details = String(
      body.details || ""
    ).trim();

    const allowedStatuses = [
      "reviewing",
      "resolved",
      "rejected"
    ];

    if (!reportId) {
      return json({
        sucesso: false,
        erro: "Informe o ID da denúncia."
      }, 400);
    }

    if (!allowedStatuses.includes(newStatus)) {
      return json({
        sucesso: false,
        erro: "Status inválido."
      }, 400);
    }

    if (details.length > 1000) {
      return json({
        sucesso: false,
        erro: "Os detalhes devem ter no máximo 1000 caracteres."
      }, 400);
    }

    try {
      const report = await env.DB.prepare(`
        SELECT id, status, assigned_to
        FROM reports
        WHERE id = ?
        LIMIT 1
      `).bind(reportId).first();

      if (!report) {
        return json({
          sucesso: false,
          erro: "Denúncia não encontrada."
        }, 404);
      }

      if (report.status === newStatus) {
        return json({
          sucesso: false,
          erro: "A denúncia já está nesse status."
        }, 400);
      }

      const now = Math.floor(Date.now() / 1000);

      const action = newStatus === "reviewing"
        ? "started_review"
        : newStatus === "resolved"
          ? "resolved"
          : "rejected";

      const historyDetails = details ||
        `Status alterado de ${report.status} para ${newStatus}.`;

      await env.DB.batch([
        env.DB.prepare(`
          UPDATE reports
          SET
            status = ?,
            assigned_to = CASE
              WHEN ? = 'reviewing' THEN ?
              ELSE assigned_to
            END,
            updated_at = ?
          WHERE id = ?
        `).bind(
          newStatus,
          newStatus,
          user.id,
          now,
          reportId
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
          VALUES (?, ?, ?, ?, ?, ?)
        `).bind(
          crypto.randomUUID(),
          reportId,
          user.id,
          action,
          historyDetails,
          now
        )
      ]);

      return json({
        sucesso: true,
        mensagem: "Denúncia atualizada com sucesso.",
        denuncia: {
          id: reportId,
          status_anterior: report.status,
          status_atual: newStatus,
          responsavel: newStatus === "reviewing"
            ? user.id
            : report.assigned_to,
          atualizada_em: now
        }
      });

    } catch (error) {
      console.error(
        "Erro ao atualizar denúncia:",
        error
      );

      return json({
        sucesso: false,
        erro: "Não foi possível atualizar a denúncia."
      }, 500);
    }
  }

  return json({
    sucesso: false,
    erro: "Método não permitido."
  }, 405);
}
