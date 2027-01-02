
import { getAuthenticatedUser } from "./security.js";
import { getAdminAccessFromDB } from "./admin-access.js";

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

const ALLOWED_STATUSES = [
  "open",
  "in_progress",
  "waiting_user",
  "resolved",
  "closed"
];

export async function handleAdminTickets(request, env) {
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
      erro: "Você não possui acesso administrativo."
    }, 403);
  }

  const canView =
    access.permissions.includes("tickets.view") ||
    access.permissions.includes("tickets.manage");

  const canManage =
    access.permissions.includes("tickets.manage");

  const url = new URL(request.url);
  const path = url.pathname;
  const now = Math.floor(Date.now() / 1000);

  if (!canView) {
    return json({
      sucesso: false,
      erro: "Você não tem permissão para visualizar atendimentos."
    }, 403);
  }

  try {
    // LISTAR ATENDIMENTOS
    if (
      path === "/api/admin/tickets" &&
      request.method === "GET"
    ) {
      const status = url.searchParams.get("status");
      const category = url.searchParams.get("category");

      const conditions = [];
      const values = [];

      if (status && ALLOWED_STATUSES.includes(status)) {
        conditions.push("t.status = ?");
        values.push(status);
      }

      const categories = [
        "report",
        "question",
        "suggestion",
        "feedback",
        "support"
      ];

      if (category && categories.includes(category)) {
        conditions.push("t.category = ?");
        values.push(category);
      }

      const where = conditions.length
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

      const result = await env.DB.prepare(`
        SELECT
          t.id,
          t.user_id,
          t.assigned_to,
          t.report_id,
          t.category,
          t.subject,
          t.status,
          t.created_at,
          t.updated_at,
          t.closed_at,

          requester.display_name AS requester_name,
          requester.username AS requester_username,

          assigned.display_name AS assigned_name,
          assigned.username AS assigned_username,

          (
            SELECT m.message
            FROM ticket_messages m
            WHERE m.ticket_id = t.id
            ORDER BY m.created_at DESC, m.id DESC
            LIMIT 1
          ) AS last_message,

          (
            SELECT COUNT(*)
            FROM ticket_messages m
            WHERE m.ticket_id = t.id
          ) AS message_count

        FROM tickets t

        INNER JOIN users requester
          ON requester.id = t.user_id

        LEFT JOIN users assigned
          ON assigned.id = t.assigned_to

        ${where}

        ORDER BY
          CASE t.status
            WHEN 'open' THEN 1
            WHEN 'in_progress' THEN 2
            WHEN 'waiting_user' THEN 3
            WHEN 'resolved' THEN 4
            WHEN 'closed' THEN 5
            ELSE 6
          END,
          t.updated_at DESC

        LIMIT 300
      `).bind(...values).all();

      return json({
        sucesso: true,
        permissoes: {
          visualizar: canView,
          gerenciar: canManage
        },
        atendimentos: (result.results || []).map(ticket => ({
          id: ticket.id,
          usuario: {
            id: ticket.user_id,
            nome: ticket.requester_name,
            username: ticket.requester_username
          },
          responsavel: ticket.assigned_to
            ? {
                id: ticket.assigned_to,
                nome: ticket.assigned_name,
                username: ticket.assigned_username
              }
            : null,
          denuncia_id: ticket.report_id,
          categoria: ticket.category,
          assunto: ticket.subject,
          status: ticket.status,
          ultima_mensagem: ticket.last_message,
          total_mensagens: ticket.message_count,
          criado_em: ticket.created_at,
          atualizado_em: ticket.updated_at,
          encerrado_em: ticket.closed_at
        }))
      });
    }

    // IDENTIFICAR ATENDIMENTO E SUBROTA
    const match = path.match(
      /^\/api\/admin\/tickets\/([a-f0-9-]+)(?:\/messages)?$/i
    );

    if (!match) {
      return json({
        sucesso: false,
        erro: "Rota administrativa não encontrada."
      }, 404);
    }

    const ticketId = match[1];
    const isMessagesRoute = path.endsWith("/messages");

    const ticket = await env.DB.prepare(`
      SELECT
        id,
        user_id,
        assigned_to,
        report_id,
        category,
        subject,
        status
      FROM tickets
      WHERE id = ?
      LIMIT 1
    `).bind(ticketId).first();

    if (!ticket) {
      return json({
        sucesso: false,
        erro: "Atendimento não encontrado."
      }, 404);
    }

    // CONSULTAR CONVERSA
    if (
      isMessagesRoute &&
      request.method === "GET"
    ) {
      const result = await env.DB.prepare(`
        SELECT
          m.id,
          m.message,
          m.sender_type,
          m.created_at,
          u.id AS sender_id,
          u.display_name AS sender_name,
          u.username AS sender_username

        FROM ticket_messages m

        LEFT JOIN users u
          ON u.id = m.sender_id

        WHERE m.ticket_id = ?

        ORDER BY m.created_at ASC, m.id ASC

        LIMIT 500
      `).bind(ticketId).all();

      return json({
        sucesso: true,
        mensagens: (result.results || []).map(item => ({
          id: item.id,
          mensagem: item.message,
          tipo: item.sender_type,
          remetente: item.sender_id
            ? {
                id: item.sender_id,
                nome: item.sender_name,
                username: item.sender_username
              }
            : null,
          criada_em: item.created_at
        }))
      });
    }

    // RESPONDER AO USUÁRIO
    if (
      isMessagesRoute &&
      request.method === "POST"
    ) {
      if (!canManage) {
        return json({
          sucesso: false,
          erro: "Você não tem permissão para responder aos atendimentos."
        }, 403);
      }

      if (!sameOrigin(request)) {
        return json({
          sucesso: false,
          erro: "Origem da requisição não autorizada."
        }, 403);
      }

      if (
        ticket.status === "resolved" ||
        ticket.status === "closed"
      ) {
        return json({
          sucesso: false,
          erro: "Este atendimento está encerrado."
        }, 409);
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

      const message = String(body.message || "").trim();

      if (message.length < 1 || message.length > 4000) {
        return json({
          sucesso: false,
          erro: "A mensagem deve ter entre 1 e 4000 caracteres."
        }, 400);
      }

      const messageId = crypto.randomUUID();

      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO ticket_messages (
            id,
            ticket_id,
            sender_id,
            message,
            sender_type,
            created_at
          )
          VALUES (?, ?, ?, ?, 'staff', ?)
        `).bind(
          messageId,
          ticketId,
          user.id,
          message,
          now
        ),

        env.DB.prepare(`
          UPDATE tickets
          SET
            assigned_to = COALESCE(assigned_to, ?),
            status = 'waiting_user',
            updated_at = ?
          WHERE id = ?
        `).bind(
          user.id,
          now,
          ticketId
        )
      ]);

      return json({
        sucesso: true,
        mensagem: "Resposta enviada com sucesso.",
        mensagem_id: messageId,
        enviada_em: now
      }, 201);
    }

    // ALTERAR RESPONSÁVEL OU STATUS
    if (
      !isMessagesRoute &&
      request.method === "PATCH"
    ) {
      if (!canManage) {
        return json({
          sucesso: false,
          erro: "Você não tem permissão para gerenciar atendimentos."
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

      const newStatus = body.status === undefined
        ? null
        : String(body.status).trim().toLowerCase();

      const assignToMe = body.assumir === true;

      if (
        newStatus !== null &&
        !ALLOWED_STATUSES.includes(newStatus)
      ) {
        return json({
          sucesso: false,
          erro: "Status inválido."
        }, 400);
      }

      if (!newStatus && !assignToMe) {
        return json({
          sucesso: false,
          erro: "Nenhuma alteração foi informada."
        }, 400);
      }

      if (newStatus === "resolved" || newStatus === "closed") {
        // Encerramento do atendimento.
      }

      const statements = [];

      if (assignToMe) {
        statements.push(
          env.DB.prepare(`
            UPDATE tickets
            SET
              assigned_to = ?,
              updated_at = ?
            WHERE id = ?
          `).bind(user.id, now, ticketId)
        );
      }

      if (newStatus !== null) {
        statements.push(
          env.DB.prepare(`
            UPDATE tickets
            SET
              status = ?,
              closed_at = CASE
                WHEN ? IN ('resolved', 'closed') THEN ?
                ELSE NULL
              END,
              updated_at = ?
            WHERE id = ?
          `).bind(
            newStatus,
            newStatus,
            now,
            now,
            ticketId
          )
        );
      }

      await env.DB.batch(statements);

      return json({
        sucesso: true,
        mensagem: "Atendimento atualizado com sucesso.",
        atendimento: {
          id: ticketId,
          status: newStatus || ticket.status,
          responsavel: assignToMe
            ? user.id
            : ticket.assigned_to,
          atualizado_em: now
        }
      });
    }

    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);

  } catch (error) {
    console.error("Erro na administração de atendimentos:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível processar o atendimento."
    }, 500);
  }
}
