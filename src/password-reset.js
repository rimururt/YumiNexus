
const PBKDF2_ITERATIONS = 100000;
const TOKEN_MINUTES = 30;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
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

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function hex(bytes) {
  return [...new Uint8Array(bytes)]
    .map(value => value.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256(value) {
  return hex(await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  ));
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));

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

  return `pbkdf2$${PBKDF2_ITERATIONS}$${hex(salt)}$${hex(bits)}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

async function checkLimit(binding, key) {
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
    }, 429, {
      "Retry-After": "60"
    });
  }

  return null;
}

async function requestReset(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";

  const limit = await checkLimit(
    env.LOGIN_IP_LIMITER,
    `password-reset:${ip}`
  );

  if (limit) return limit;

  let body;

  try {
    body = await request.json();
  } catch {
    return json({
      sucesso: false,
      erro: "JSON inválido."
    }, 400);
  }

  const email = normalizeEmail(body.email);

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254
  ) {
    return json({
      sucesso: false,
      erro: "Informe um e-mail válido."
    }, 400);
  }

  const emailHash = await sha256(email);

  const emailLimit = await checkLimit(
    env.LOGIN_EMAIL_LIMITER,
    `password-reset-email:${emailHash}`
  );

  if (emailLimit) return emailLimit;

  if (!env.RESEND_API_KEY || !env.MAIL_FROM) {
    return json({
      sucesso: false,
      erro: "A recuperação de senha ainda não está disponível."
    }, 503);
  }

  const account = await env.DB.prepare(`
    SELECT users.id, users.email
    FROM users
    INNER JOIN auth_accounts
      ON auth_accounts.user_id = users.id
    WHERE users.email = ?
      AND users.status = 'active'
      AND auth_accounts.provider = 'email'
    LIMIT 1
  `).bind(email).first();

  if (!account) {
    return json({
      sucesso: true,
      mensagem: "Se o e-mail estiver cadastrado, você receberá as instruções."
    }, 202);
  }

  const token = hex(
    crypto.getRandomValues(new Uint8Array(32))
  );

  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const expires = now + TOKEN_MINUTES * 60;

  await env.DB.batch([
    env.DB.prepare(`
      DELETE FROM password_reset_tokens
      WHERE user_id = ?
    `).bind(account.id),

    env.DB.prepare(`
      INSERT INTO password_reset_tokens
      (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      account.id,
      tokenHash,
      expires,
      now
    )
  ]);

  const resetUrl = new URL("/reset-password.html", request.url);
  resetUrl.searchParams.set("token", token);

  const safeUrl = escapeHtml(resetUrl.toString());

  let emailResponse;

  try {
    emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: env.MAIL_FROM,
        to: [account.email],
        subject: "Recuperação de senha — Yumi Nexus",
        html: `
          <h2>Recuperação de senha</h2>
          <p>Recebemos uma solicitação para redefinir sua senha.</p>
          <p><a href="${safeUrl}">Redefinir minha senha</a></p>
          <p>Este link expira em 30 minutos e só pode ser utilizado uma vez.</p>
          <p>Se você não solicitou essa alteração, ignore este e-mail.</p>
        `,
        text: `Para redefinir sua senha, acesse: ${resetUrl.toString()}. O link expira em 30 minutos.`
      })
    });
  } catch {
    emailResponse = null;
  }

  if (!emailResponse || !emailResponse.ok) {
    await env.DB.prepare(`
      DELETE FROM password_reset_tokens
      WHERE token_hash = ?
    `).bind(tokenHash).run();

    return json({
      sucesso: false,
      erro: "Não foi possível enviar o e-mail de recuperação."
    }, 503);
  }

  return json({
    sucesso: true,
    mensagem: "Se o e-mail estiver cadastrado, você receberá as instruções."
  }, 202);
}

async function confirmReset(request, env) {
  let body;

  try {
    body = await request.json();
  } catch {
    return json({
      sucesso: false,
      erro: "JSON inválido."
    }, 400);
  }

  const token = String(body.token || "");
  const newPassword = String(body.novaSenha || "");

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return json({
      sucesso: false,
      erro: "Link de recuperação inválido ou expirado."
    }, 400);
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    return json({
      sucesso: false,
      erro: "A senha deve ter entre 8 e 128 caracteres."
    }, 400);
  }

  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);

  const newHash = await hashPassword(newPassword);

  // Consome o token de forma condicional.
  // Apenas uma requisição poderá removê-lo e prosseguir.
  const consumed = await env.DB.prepare(`
    DELETE FROM password_reset_tokens
    WHERE token_hash = ?
      AND expires_at > ?
      AND EXISTS (
        SELECT 1
        FROM users
        INNER JOIN auth_accounts
          ON auth_accounts.user_id = users.id
        WHERE users.id = password_reset_tokens.user_id
          AND users.status = 'active'
          AND auth_accounts.provider = 'email'
      )
    RETURNING user_id
  `).bind(tokenHash, now).first();

  if (!consumed) {
    return json({
      sucesso: false,
      erro: "Link de recuperação inválido ou expirado."
    }, 400);
  }

  await env.DB.batch([
    env.DB.prepare(`
      UPDATE auth_accounts
      SET password_hash = ?
      WHERE user_id = ?
        AND provider = 'email'
    `).bind(newHash, consumed.user_id),

    env.DB.prepare(`
      DELETE FROM sessions
      WHERE user_id = ?
    `).bind(consumed.user_id),

    env.DB.prepare(`
      DELETE FROM password_reset_tokens
      WHERE user_id = ?
    `).bind(consumed.user_id)
  ]);

  return json({
    sucesso: true,
    mensagem: "Senha redefinida. Entre novamente com sua nova senha."
  });
}

export async function handlePasswordReset(request, env) {
  if (!env.DB) {
    return json({
      sucesso: false,
      erro: "Banco de dados não configurado."
    }, 500);
  }

  if (request.method !== "POST") {
    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405, {
      "Allow": "POST"
    });
  }

  if (!sameOrigin(request)) {
    return json({
      sucesso: false,
      erro: "Origem da requisição não autorizada."
    }, 403);
  }

  const path = new URL(request.url).pathname;

  try {
    if (path === "/api/auth/password-reset/request") {
      return await requestReset(request, env);
    }

    if (path === "/api/auth/password-reset/confirm") {
      return await confirmReset(request, env);
    }

    return json({
      sucesso: false,
      erro: "Rota não encontrada."
    }, 404);
  } catch (error) {
    console.error("Erro na recuperação de senha:", error);

    return json({
      sucesso: false,
      erro: "Erro interno na recuperação de senha."
    }, 500);
  }
}
