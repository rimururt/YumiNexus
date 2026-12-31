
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

function slugify(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 35);
}

async function registrarLog(env, user, action, roleId, details) {
  await env.DB.prepare(`
    INSERT INTO admin_audit_logs (
      id,
      request_id,
      action,
      actor_id,
      target_user_id,
      details_json,
      created_at
    )
    VALUES (?, NULL, ?, ?, NULL, ?, ?)
  `).bind(
    crypto.randomUUID(),
    action,
    user.id,
    JSON.stringify({
      role_id: roleId,
      ...details
    }),
    Math.floor(Date.now() / 1000)
  ).run();
}

async function listarCargos(env) {
  const [rolesResult, permissionsResult, assignmentsResult] =
    await Promise.all([
      env.DB.prepare(`
        SELECT
          id,
          name,
          description,
          is_system,
          sort_order,
          created_at,
          updated_at
        FROM admin_roles
        ORDER BY sort_order ASC, name COLLATE NOCASE ASC
      `).all(),

      env.DB.prepare(`
        SELECT
          permission_key,
          name,
          description,
          category
        FROM permission_catalog
        ORDER BY category, name
      `).all(),

      env.DB.prepare(`
        SELECT
          role_id,
          permission_key
        FROM role_permissions
      `).all()
    ]);

  const permissionMap = {};

  for (const item of assignmentsResult.results || []) {
    if (!permissionMap[item.role_id]) {
      permissionMap[item.role_id] = [];
    }

    permissionMap[item.role_id].push(item.permission_key);
  }

  const roles = (rolesResult.results || []).map(role => ({
    id: role.id,
    nome: role.name,
    descricao: role.description,
    sistema: role.is_system === 1,
    ordem: role.sort_order,
    criado_em: role.created_at,
    atualizado_em: role.updated_at,
    permissoes: role.id === "founder"
      ? (permissionsResult.results || []).map(p => p.permission_key)
      : permissionMap[role.id] || []
  }));

  return json({
    sucesso: true,
    cargos: roles,
    catalogo: (permissionsResult.results || []).map(item => ({
      chave: item.permission_key,
      nome: item.name,
      descricao: item.description,
      categoria: item.category
    }))
  });
}

async function validarPermissoes(env, permissionKeys) {
  if (!Array.isArray(permissionKeys)) {
    return {
      valido: false,
      erro: "Envie uma lista de permissões."
    };
  }

  const keys = [...new Set(
    permissionKeys.map(value => String(value).trim())
  )];

  if (keys.some(key => !key)) {
    return {
      valido: false,
      erro: "A lista contém uma permissão inválida."
    };
  }

  if (keys.length === 0) {
    return {
      valido: true,
      keys
    };
  }

  const placeholders = keys.map(() => "?").join(", ");

  const result = await env.DB.prepare(`
    SELECT permission_key
    FROM permission_catalog
    WHERE permission_key IN (${placeholders})
  `).bind(...keys).all();

  const found = new Set(
    (result.results || []).map(item => item.permission_key)
  );

  if (found.size !== keys.length) {
    return {
      valido: false,
      erro: "Uma ou mais permissões não existem no catálogo."
    };
  }

  return {
    valido: true,
    keys
  };
}

async function criarCargo(request, env, user) {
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

  const name = String(body.nome || "").trim();
  const description = String(body.descricao || "").trim().slice(0, 300);
  const sortOrder = Number.isInteger(body.ordem)
    ? Math.max(1, Math.min(body.ordem, 9999))
    : 100;

  if (name.length < 2 || name.length > 50) {
    return json({
      sucesso: false,
      erro: "O nome do cargo deve ter entre 2 e 50 caracteres."
    }, 400);
  }

  const validation = await validarPermissoes(
    env,
    body.permissoes ?? []
  );

  if (!validation.valido) {
    return json({
      sucesso: false,
      erro: validation.erro
    }, 400);
  }

  const base = slugify(name);

  if (!base) {
    return json({
      sucesso: false,
      erro: "Não foi possível gerar um identificador para esse cargo."
    }, 400);
  }

  const id = `custom_${base}_${crypto.randomUUID().slice(0, 8)}`;
  const now = Math.floor(Date.now() / 1000);

  try {
    const statements = [
      env.DB.prepare(`
        INSERT INTO admin_roles (
          id,
          name,
          description,
          is_system,
          sort_order,
          created_by,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, 0, ?, ?, ?, ?)
      `).bind(
        id,
        name,
        description || null,
        sortOrder,
        user.id,
        now,
        now
      )
    ];

    for (const permission of validation.keys) {
      statements.push(
        env.DB.prepare(`
          INSERT INTO role_permissions (
            role_id,
            permission_key,
            created_at
          )
          VALUES (?, ?, ?)
        `).bind(id, permission, now)
      );
    }

    statements.push(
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
        VALUES (?, NULL, 'role_created', ?, NULL, ?, ?)
      `).bind(
        crypto.randomUUID(),
        user.id,
        JSON.stringify({
          role_id: id,
          nome: name,
          permissoes: validation.keys
        }),
        now
      )
    );

    await env.DB.batch(statements);

    return json({
      sucesso: true,
      mensagem: "Cargo criado com sucesso.",
      cargo: {
        id,
        nome: name,
        descricao: description,
        permissoes: validation.keys
      }
    }, 201);

  } catch (error) {
    console.error("Erro ao criar cargo:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível criar o cargo. Verifique se já existe um nome igual."
    }, 500);
  }
}

async function atualizarCargo(request, env, user) {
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

  const roleId = String(body.role_id || "").trim();

  if (!roleId || roleId === "founder") {
    return json({
      sucesso: false,
      erro: "Este cargo não pode ser alterado."
    }, 403);
  }

  try {
    const role = await env.DB.prepare(`
      SELECT id, name, description, is_system, sort_order
      FROM admin_roles
      WHERE id = ?
      LIMIT 1
    `).bind(roleId).first();

    if (!role) {
      return json({
        sucesso: false,
        erro: "Cargo não encontrado."
      }, 404);
    }

    const name = body.nome === undefined
      ? role.name
      : String(body.nome).trim();

    const description = body.descricao === undefined
      ? role.description
      : String(body.descricao).trim().slice(0, 300);

    const sortOrder = body.ordem === undefined
      ? role.sort_order
      : Number(body.ordem);

    if (
      name.length < 2 ||
      name.length > 50 ||
      !Number.isInteger(sortOrder) ||
      sortOrder < 1 ||
      sortOrder > 9999
    ) {
      return json({
        sucesso: false,
        erro: "Nome ou ordem do cargo inválido."
      }, 400);
    }

    let permissionKeys = null;

    if (body.permissoes !== undefined) {
      const validation = await validarPermissoes(
        env,
        body.permissoes
      );

      if (!validation.valido) {
        return json({
          sucesso: false,
          erro: validation.erro
        }, 400);
      }

      permissionKeys = validation.keys;
    }

    const now = Math.floor(Date.now() / 1000);

    const statements = [
      env.DB.prepare(`
        UPDATE admin_roles
        SET
          name = ?,
          description = ?,
          sort_order = ?,
          updated_at = ?
        WHERE id = ?
      `).bind(
        name,
        description || null,
        sortOrder,
        now,
        roleId
      )
    ];

    if (permissionKeys !== null) {
      statements.push(
        env.DB.prepare(`
          DELETE FROM role_permissions
          WHERE role_id = ?
        `).bind(roleId)
      );

      for (const permission of permissionKeys) {
        statements.push(
          env.DB.prepare(`
            INSERT INTO role_permissions (
              role_id,
              permission_key,
              created_at
            )
            VALUES (?, ?, ?)
          `).bind(roleId, permission, now)
        );
      }
    }

    statements.push(
      env.DB.prepare(`
        INSERT INTO admin_audit_logs (
          id,
          request_id,
          action,
          actor_id,
          target_user_id,
          before_json,
          after_json,
          created_at
        )
        VALUES (?, NULL, 'role_updated', ?, NULL, ?, ?, ?)
      `).bind(
        crypto.randomUUID(),
        user.id,
        JSON.stringify({
          nome: role.name,
          descricao: role.description,
          ordem: role.sort_order
        }),
        JSON.stringify({
          nome: name,
          descricao: description,
          ordem: sortOrder,
          permissoes: permissionKeys
        }),
        now
      )
    );

    await env.DB.batch(statements);

    return json({
      sucesso: true,
      mensagem: "Cargo atualizado com sucesso."
    });

  } catch (error) {
    console.error("Erro ao atualizar cargo:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível atualizar o cargo. Verifique se já existe um nome igual."
    }, 500);
  }
}

async function excluirCargo(request, env, user) {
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

  const roleId = String(body.role_id || "").trim();

  if (!roleId || roleId === "founder") {
    return json({
      sucesso: false,
      erro: "Este cargo não pode ser excluído."
    }, 403);
  }

  try {
    const role = await env.DB.prepare(`
      SELECT id, name, is_system
      FROM admin_roles
      WHERE id = ?
      LIMIT 1
    `).bind(roleId).first();

    if (!role) {
      return json({
        sucesso: false,
        erro: "Cargo não encontrado."
      }, 404);
    }

    if (role.is_system === 1) {
      return json({
        sucesso: false,
        erro: "Cargos padrão do sistema não podem ser excluídos."
      }, 403);
    }

    const assigned = await env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM users
      WHERE role = ?
    `).bind(roleId).first();

    if (Number(assigned?.total || 0) > 0) {
      return json({
        sucesso: false,
        erro: "Não é possível excluir um cargo que ainda está atribuído a usuários. Altere esses usuários para outro cargo primeiro."
      }, 409);
    }

    const now = Math.floor(Date.now() / 1000);

    await env.DB.batch([
      env.DB.prepare(`
        DELETE FROM admin_roles
        WHERE id = ? AND is_system = 0
      `).bind(roleId),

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
        VALUES (?, NULL, 'role_deleted', ?, NULL, ?, ?)
      `).bind(
        crypto.randomUUID(),
        user.id,
        JSON.stringify({
          role_id: roleId,
          nome: role.name
        }),
        now
      )
    ]);

    return json({
      sucesso: true,
      mensagem: "Cargo excluído com sucesso."
    });

  } catch (error) {
    console.error("Erro ao excluir cargo:", error);

    return json({
      sucesso: false,
      erro: "Não foi possível excluir o cargo."
    }, 500);
  }
}

export async function handleAdminRoles(request, env) {
  const user = await getAuthenticatedUser(request, env);

  if (!user) {
    return json({
      sucesso: false,
      erro: "Você precisa estar conectado."
    }, 401);
  }

  if (!isFounder(user)) {
    return json({
      sucesso: false,
      erro: "Somente os Fundadores podem gerenciar cargos e permissões."
    }, 403);
  }

  try {
    if (request.method === "GET") {
      return await listarCargos(env);
    }

    if (request.method === "POST") {
      return await criarCargo(request, env, user);
    }

    if (request.method === "PATCH") {
      return await atualizarCargo(request, env, user);
    }

    if (request.method === "DELETE") {
      return await excluirCargo(request, env, user);
    }

    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);

  } catch (error) {
    console.error("Erro no gerenciamento de cargos:", error);

    return json({
      sucesso: false,
      erro: "Erro interno ao gerenciar cargos."
    }, 500);
  }
}
