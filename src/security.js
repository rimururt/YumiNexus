const SESSION_COOKIE = "__Host-yumi_session";

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);

  return [...new Uint8Array(hash)]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

function getSessionToken(request) {
  const cookies = request.headers.get("Cookie") || "";

  for (const part of cookies.split(";")) {
    const [name, ...value] = part.trim().split("=");

    if (name === SESSION_COOKIE) {
      return value.join("=");
    }
  }

  return null;
}

export async function getAuthenticatedUser(request, env) {
  if (!env.DB) return null;

  const token = getSessionToken(request);

  if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
    return null;
  }

  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);

  return await env.DB.prepare(`
    SELECT
      users.id,
      users.display_name,
      users.username,
      users.email,
      users.role
    FROM sessions
    INNER JOIN users
      ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
      AND sessions.expires_at > ?
      AND users.status = 'active'
    LIMIT 1
  `).bind(tokenHash, now).first();
}