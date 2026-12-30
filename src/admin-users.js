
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

export async function handleAdminUsers(request, env) {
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
      erro: "Apenas os fundadores podem consultar os usuários."
    }, 403);
  }

  try {
    const url = new URL(request.url);
    const busca = String(url.searchParams.get("q") || "")
      .trim()
      .slice(0, 80);

    const limite = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get("limit")) || 50)
    );

    const pagina = Math.max(
      1,
      Number(url.searchParams.get("page")) || 1
    );

    const offset = (pagina - 1) * limite;

    const filtro = `%${busca}%`;

    const [total, resultado] = await Promise.all([
      env.DB.prepare(`
        SELECT COUNT(*) AS total
        FROM users
        WHERE display_name LIKE ?
           OR username LIKE ?
           OR email LIKE ?
      `).bind(filtro, filtro, filtro).first(),

      env.DB.prepare(`
        SELECT
          id,
          display_name,
          username,
          email,
          role,
          status,
          created_at
        FROM users
        WHERE display_name LIKE ?
           OR username LIKE ?
           OR email LIKE ?
        ORDER BY created_at DESC
        LIMIT ? OFFSET ?
      `).bind(filtro, filtro, filtro, limite, offset).all()
    ]);

    return json({
      sucesso: true,
      usuarios: resultado.results.map(usuario => ({
        id: usuario.id,
        nome: usuario.display_name,
        username: usuario.username,
        email: usuario.email,
        cargo: usuario.role,
        status: usuario.status,
        criado_em: usuario.created_at
      })),
      paginacao: {
        total: total.total,
        pagina,
        limite,
        total_paginas: Math.ceil(total.total / limite)
      }
    });

  } catch (error) {
    return json({
      sucesso: false,
      erro: "Não foi possível carregar os usuários."
    }, 500);
  }
}
