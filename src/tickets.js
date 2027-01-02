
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

const CATEGORIES = [
  "question",
  "suggestion",
  "feedback",
  "support"
];

function normalizeTicket(ticket) {
  return {
    id: ticket.id,
    categoria: ticket.category,
    assunto: ticket.subject,
    status: ticket.status,
    responsavel: ticket.assigned_to
      ? {
          id: ticket.assigned_to,
          nome: ticket.assigned_name,
          username: ticket.assigned_username
        }
      : null,
    criado_em: ticket.created_at,
    atualizado_em: ticket.updated_at,
    encerrado_em: ticket.closed_at
  };
}

export async function handleTickets(request, env) {
  const user = await getAuthenticatedUser(request, env);

  if (!user) {
    return json({
      sucesso: false,
      erro: "Você precisa estar conectado."
    }, 401);
  }

  const url = new URL(request.url);
  const path = url.pathname;
  const now = Math.floor(Date.now() / 1000);

  try {
    // LISTAR OS ATENDIMENTOS DO USUÁRIO
    if (path === "/api/tickets" && request.method === "GET") {
      const result = await env.DB.prepare(`
        SELECT
          t.*,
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

        LEFT JOIN users assigned
          ON assigned.id = t.assigned_to

        WHERE t.user_id = ?

        ORDER BY t.updated_at DESC
        LIMIT 100
      `).bind(user.id).all();

      return json({
        sucesso: true,
        atendimentos: (result.results || []).map(ticket => ({
          ...normalizeTicket(ticket),
          ultima_mensagem: ticket.last_message,
          total_mensagens: ticket.message_count
        }))
      });
    }

    // ABRIR UM NOVO ATENDIMENTO
    if (path === "/api/tickets" && request.method === "POST") {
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

      const category = String(body.category || "")
        .trim()
        .toLowerCase();

      const subject = String(body.subject || "").trim();
      const message = String(body.message || "").trim();

      if (!CATEGORIES.includes(category)) {
        return json({
          sucesso: false,
          erro: "Categoria de atendimento inválida."
        }, 400);
      }

      if (subject.length < 3 || subject.length > 120) {
        return json({
          sucesso: false,
          erro: "O assunto deve ter entre 3 e 120 caracteres."
        }, 400);
      }

      if (message.length < 10 || message.length > 4000) {
        return json({
          sucesso: false,
          erro: "A mensagem deve ter entre 10 e 4000 caracteres."
        }, 400);
      }

      const ticketId = crypto.randomUUID();
      const messageId = crypto.randomUUID();

      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO tickets (
            id,
            user_id,
            assigned_to,
            report_id,
            category,
            subject,
            status,
            created_at,
            updated_at,
            closed_at
          )
          VALUES (?, ?, NULL, NULL, ?, ?, 'open', ?, ?, NULL)
        `).bind(
          ticketId,
          user.id,
          category,
          subject,
          now,
          now
        ),

        env.DB.prepare(`
          INSERT INTO ticket_messages (
            id,
            ticket_id,
            sender_id,
            message,
            sender_type,
            created_at
          )
          VALUES (?, ?, ?, ?, 'user', ?)
        `).bind(
          messageId,
          ticketId,
          user.id,
          message,
          now
        )
      ]);

      return json({
        sucesso: true,
        mensagem: "Atendimento aberto com sucesso.",
        atendimento: {
          id: ticketId,
          categoria: category,
          assunto: subject,
          status: "open",
          criado_em: now
        }
      }, 201);
    }

    // IDENTIFICAR ATENDIMENTO E SUBROTA DE MENSAGENS
    const match = path.match(
      /^\/api\/tickets\/([a-f0-9-]+)(?:\/messages)?$/i
    );

    if (!match) {
      return json({
        sucesso: false,
        erro: "Rota de atendimento não encontrada."
      }, 404);
    }

    const ticketId = match[1];
    const isMessagesRoute = path.endsWith("/messages");

    // LOCALIZAR ATENDIMENTO GARANTINDO PROPRIEDADE
    const ticket = await env.DB.prepare(`
      SELECT id, user_id, status
      FROM tickets
      WHERE id = ?
        AND user_id = ?
      LIMIT 1
    `).bind(ticketId, user.id).first();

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

    // ENVIAR MENSAGEM DO USUÁRIO
    if (
      isMessagesRoute &&
      request.method === "POST"
    ) {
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
          VALUES (?, ?, ?, ?, 'user', ?)
        `).bind(
          crypto.randomUUID(),
          ticketId,
          user.id,
          message,
          now
        ),

        env.DB.prepare(`
          UPDATE tickets
          SET
            status = CASE
              WHEN status = 'waiting_user' THEN 'in_progress'
              ELSE status
            END,
            updated_at = ?
          WHERE id = ?
            AND user_id = ?
        `).bind(
          now,
          ticketId,
          user.id
        )
      ]);

      return json({
        sucesso: true,
        mensagem: "Mensagem enviada.",
        enviada_em: now
      }, 201);
    }

    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);

  } catch (error) {
    console.error("Erro na Central de Atendimento:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível processar o atendimento."
    }, 500);
  }
}
