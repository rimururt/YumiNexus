
const SESSION_COOKIE = "__Host-yumi_session";
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 100000;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

function isSameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;

  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function checkRateLimit(binding, key) {
  if (!binding) {
    return json({
      sucesso: false,
      erro: "Proteção de requisições não configurada."
    }, 503);
  }

  const result = await binding.limit({ key });

  if (!result.success) {
    return json({
      sucesso: false,
      erro: "Muitas tentativas. Aguarde um minuto."
    }, 429, { "Retry-After": "60" });
  }

  return null;
}

function hex(bytes) {
  return [...new Uint8Array(bytes)]
    .map(v => v.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(value) {
  if (!/^[a-f0-9]+$/i.test(value) || value.length % 2) {
    throw new Error("Hex inválido");
  }

  return Uint8Array.from(
    value.match(/.{2}/g),
    byte => parseInt(byte, 16)
  );
}

async function sha256(value) {
  return hex(await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  ));
}

async function passwordHash(password, saltHex) {
  const salt = saltHex
    ? fromHex(saltHex)
    : crypto.getRandomValues(new Uint8Array(16));

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt,
    iterations: PBKDF2_ITERATIONS
  }, key, 256);

  return {
    salt: hex(salt),
    hash: hex(bits)
  };
}

function readCookie(request) {
  const cookie = request.headers.get("Cookie") || "";

  for (const part of cookie.split(";")) {
    const [name, ...value] = part.trim().split("=");

    if (name === SESSION_COOKIE) {
      return value.join("=");
    }
  }

  return null;
}

function cookieHeader(token, maxAge) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeUsername(value) {
  return String(value || "").trim().toLowerCase();
}

function validUsername(value) {
  return /^[a-z0-9_]{3,20}$/.test(value);
}

function getClientIP(request) {
  return request.headers.get("CF-Connecting-IP") || "unknown";
}

async function createSession(userId, env) {
  const token = hex(
    crypto.getRandomValues(new Uint8Array(32))
  );

  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const expires = now + SESSION_DAYS * 86400;

  await env.DB.prepare(`
    INSERT INTO sessions
    (id, user_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID(),
    userId,
    tokenHash,
    expires,
    now
  ).run();

  return token;
}

async function register(request, env) {
  const ipLimit = await checkRateLimit(
    env.REGISTER_IP_LIMITER,
    `register:${getClientIP(request)}`
  );

  if (ipLimit) return ipLimit;

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ sucesso: false, erro: "JSON inválido." }, 400);
  }

  const nome = String(body.nome || "").trim();
  const username = normalizeUsername(body.username);
  const email = normalizeEmail(body.email);
  const senha = String(body.senha || "");

  if (nome.length < 2 || nome.length > 60) {
    return json({ sucesso: false, erro: "Nome inválido." }, 400);
  }

  if (!validUsername(username)) {
    return json({
      sucesso: false,
      erro: "O nome de usuário deve ter de 3 a 20 caracteres e usar apenas letras minúsculas, números ou _."
    }, 400);
  }

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254
  ) {
    return json({ sucesso: false, erro: "E-mail inválido." }, 400);
  }

  if (senha.length < 8 || senha.length > 128) {
    return json({
      sucesso: false,
      erro: "A senha deve ter entre 8 e 128 caracteres."
    }, 400);
  }

  const usernameExists = await env.DB.prepare(
    "SELECT id FROM users WHERE username = ? LIMIT 1"
  ).bind(username).first();

  if (usernameExists) {
    return json({
      sucesso: false,
      erro: "Este nome de usuário já está em uso."
    }, 409);
  }

  const emailExists = await env.DB.prepare(`
    SELECT id FROM auth_accounts
    WHERE provider = 'email'
    AND provider_user_id = ?
    LIMIT 1
  `).bind(email).first();

  if (emailExists) {
    return json({
      sucesso: false,
      erro: "Este e-mail já está cadastrado."
    }, 409);
  }

  const userId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const resultado = await passwordHash(senha);

  const hash =
    `pbkdf2$${PBKDF2_ITERATIONS}$${resultado.salt}$${resultado.hash}`;

  try {
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO users
        (id, display_name, username, email, role, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'user', 'active', ?, ?)
      `).bind(userId, nome, username, email, now, now),

      env.DB.prepare(`
        INSERT INTO auth_accounts
        (id, user_id, provider, provider_user_id, password_hash, created_at)
        VALUES (?, ?, 'email', ?, ?, ?)
      `).bind(
        crypto.randomUUID(),
        userId,
        email,
        hash,
        now
      )
    ]);
  } catch {
    return json({
      sucesso: false,
      erro: "Não foi possível criar a conta. Verifique se o usuário ou e-mail já existe."
    }, 409);
  }

  const token = await createSession(userId, env);

  return json({
    sucesso: true,
    usuario: {
      id: userId,
      nome,
      username,
      email,
      cargo: "user"
    }
  }, 201, {
    "Set-Cookie": cookieHeader(token, SESSION_DAYS * 86400)
  });
}

async function login(request, env) {
  const ipLimit = await checkRateLimit(
    env.LOGIN_IP_LIMITER,
    `login:${getClientIP(request)}`
  );

  if (ipLimit) return ipLimit;

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ sucesso: false, erro: "JSON inválido." }, 400);
  }

  const identificador = String(
    body.identificador || body.email || ""
  ).trim();

  const senha = String(body.senha || "");

  if (!identificador || !senha || senha.length > 128) {
    return json({
      sucesso: false,
      erro: "Usuário, e-mail ou senha inválidos."
    }, 400);
  }

  const normalizedEmail = normalizeEmail(identificador);
  const normalizedUsername = normalizeUsername(identificador);

  const emailHash = await sha256(identificador.toLowerCase());

  const emailLimit = await checkRateLimit(
    env.LOGIN_EMAIL_LIMITER,
    `login-email:${emailHash}`
  );

  if (emailLimit) return emailLimit;

  const account = await env.DB.prepare(`
    SELECT
      users.id,
      users.display_name,
      users.username,
      users.email,
      users.role,
      users.status,
      auth_accounts.password_hash
    FROM users
    JOIN auth_accounts
      ON auth_accounts.user_id = users.id
    WHERE auth_accounts.provider = 'email'
      AND (
        auth_accounts.provider_user_id = ?
        OR users.username = ?
      )
    LIMIT 1
  `).bind(normalizedEmail, normalizedUsername).first();

  if (!account || account.status !== "active") {
    return json({
      sucesso: false,
      erro: "Usuário, e-mail ou senha incorretos."
    }, 401);
  }

  const [algorithm, iterations, salt, expected] =
    String(account.password_hash || "").split("$");

  if (
    algorithm !== "pbkdf2" ||
    Number(iterations) !== PBKDF2_ITERATIONS ||
    !salt ||
    !expected
  ) {
    return json({
      sucesso: false,
      erro: "Não foi possível validar a conta."
    }, 500);
  }

  const resultado = await passwordHash(senha, salt);

  if (resultado.hash !== expected) {
    return json({
      sucesso: false,
      erro: "Usuário, e-mail ou senha incorretos."
    }, 401);
  }

  const token = await createSession(account.id, env);

  return json({
    sucesso: true,
    usuario: {
      id: account.id,
      nome: account.display_name,
      username: account.username,
      email: account.email,
      cargo: account.role
    }
  }, 200, {
    "Set-Cookie": cookieHeader(token, SESSION_DAYS * 86400)
  });
}

async function me(request, env) {
  const token = readCookie(request);

  if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
    return json({ sucesso: false, usuario: null }, 401);
  }

  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);

  const user = await env.DB.prepare(`
    SELECT
      users.id,
      users.display_name,
      users.username,
      users.email,
      users.role
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
      AND sessions.expires_at > ?
      AND users.status = 'active'
    LIMIT 1
  `).bind(tokenHash, now).first();

  if (!user) {
    return json({ sucesso: false, usuario: null }, 401);
  }

  return json({
    sucesso: true,
    usuario: {
      id: user.id,
      nome: user.display_name,
      username: user.username,
      email: user.email,
      cargo: user.role
    }
  });
}

async function logout(request, env) {
  const token = readCookie(request);

  if (token && /^[a-f0-9]{64}$/i.test(token)) {
    await env.DB.prepare(
      "DELETE FROM sessions WHERE token_hash = ?"
    ).bind(await sha256(token)).run();
  }

  return json({ sucesso: true }, 200, {
    "Set-Cookie": cookieHeader("", 0)
  });
}

// ALTERAÇÃO DE SENHA
async function changePassword(request, env) {
  const token = readCookie(request);

  if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
    return json({
      sucesso: false,
      erro: "Sua sessão expirou. Entre novamente."
    }, 401);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ sucesso: false, erro: "JSON inválido." }, 400);
  }

  const senhaAtual = String(body.senhaAtual || "");
  const novaSenha = String(body.novaSenha || "");

  if (!senhaAtual || senhaAtual.length > 128) {
    return json({
      sucesso: false,
      erro: "Informe sua senha atual."
    }, 400);
  }

  if (novaSenha.length < 8 || novaSenha.length > 128) {
    return json({
      sucesso: false,
      erro: "A nova senha deve ter entre 8 e 128 caracteres."
    }, 400);
  }

  if (senhaAtual === novaSenha) {
    return json({
      sucesso: false,
      erro: "A nova senha precisa ser diferente da atual."
    }, 400);
  }

  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);

  const account = await env.DB.prepare(`
    SELECT
      sessions.user_id,
      auth_accounts.password_hash
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    JOIN auth_accounts ON auth_accounts.user_id = users.id
    WHERE sessions.token_hash = ?
      AND sessions.expires_at > ?
      AND users.status = 'active'
      AND auth_accounts.provider = 'email'
    LIMIT 1
  `).bind(tokenHash, now).first();

  if (!account) {
    return json({
      sucesso: false,
      erro: "Sessão inválida ou expirada."
    }, 401);
  }

  const [algorithm, iterations, salt, expected] =
    String(account.password_hash || "").split("$");

  if (
    algorithm !== "pbkdf2" ||
    Number(iterations) !== PBKDF2_ITERATIONS ||
    !salt ||
    !expected
  ) {
    return json({
      sucesso: false,
      erro: "Não foi possível validar sua senha."
    }, 500);
  }

  const atual = await passwordHash(senhaAtual, salt);

  if (atual.hash !== expected) {
    return json({
      sucesso: false,
      erro: "A senha atual está incorreta."
    }, 401);
  }

  const resultado = await passwordHash(novaSenha);

  const novoHash =
    `pbkdf2$${PBKDF2_ITERATIONS}$${resultado.salt}$${resultado.hash}`;

  await env.DB.batch([
    env.DB.prepare(`
      UPDATE auth_accounts
      SET password_hash = ?
      WHERE user_id = ?
        AND provider = 'email'
    `).bind(novoHash, account.user_id),

    env.DB.prepare(`
      DELETE FROM sessions
      WHERE user_id = ?
        AND token_hash <> ?
    `).bind(account.user_id, tokenHash)
  ]);

  return json({
    sucesso: true,
    mensagem: "Senha alterada. As outras sessões foram encerradas."
  });
}

export async function handleAuth(request, env) {
  if (!env.DB) {
    return json({
      sucesso: false,
      erro: "Banco de dados não configurado."
    }, 500);
  }

  const path = new URL(request.url).pathname;

  try {
    if (request.method === "POST" && !isSameOrigin(request)) {
      return json({
        sucesso: false,
        erro: "Origem da requisição não autorizada."
      }, 403);
    }

    if (path === "/api/auth/register" && request.method === "POST") {
      return await register(request, env);
    }

    if (path === "/api/auth/login" && request.method === "POST") {
      return await login(request, env);
    }

    if (path === "/api/auth/me" && request.method === "GET") {
      return await me(request, env);
    }

    if (path === "/api/auth/logout" && request.method === "POST") {
      return await logout(request, env);
    }

    if (
      path === "/api/auth/change-password" &&
      request.method === "POST"
    ) {
      return await changePassword(request, env);
    }

    return json({
      sucesso: false,
      erro: "Rota não encontrada."
    }, 404);

  } catch {
    return json({
      sucesso: false,
      erro: "Erro interno de autenticação."
    }, 500);
  }
}
