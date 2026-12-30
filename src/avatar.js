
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

function decodeImage(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);

  if (!match) return null;

  let binary;

  try {
    binary = atob(match[2]);
  } catch {
    return null;
  }

  if (!binary.length || binary.length > 256 * 1024) {
    return null;
  }

  const bytes = Uint8Array.from(
    binary,
    char => char.charCodeAt(0)
  );

  const mime = match[1];

  const isPng =
    mime === "image/png" &&
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;

  const isJpeg =
    mime === "image/jpeg" &&
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;

  const isWebp =
    mime === "image/webp" &&
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";

  if (!isPng && !isJpeg && !isWebp) {
    return null;
  }

  return { dataUrl };
}

export async function handleAvatar(request, env, user) {
  if (!env.DB) {
    return json({
      sucesso: false,
      erro: "Banco de dados não configurado."
    }, 500);
  }

  if (request.method === "GET") {
    const row = await env.DB.prepare(
      "SELECT avatar_data FROM users WHERE id = ? LIMIT 1"
    ).bind(user.id).first();

    return json({
      sucesso: true,
      avatar: row?.avatar_data || null
    });
  }

  if (!["POST", "DELETE"].includes(request.method)) {
    return json({
      sucesso: false,
      erro: "Método não permitido."
    }, 405);
  }

  if (!sameOrigin(request)) {
    return json({
      sucesso: false,
      erro: "Origem da requisição não autorizada."
    }, 403);
  }

  if (request.method === "DELETE") {
    await env.DB.prepare(
      "UPDATE users SET avatar_data = NULL, updated_at = ? WHERE id = ?"
    ).bind(
      Math.floor(Date.now() / 1000),
      user.id
    ).run();

    return json({
      sucesso: true,
      mensagem: "Foto de perfil removida."
    });
  }

  const length = Number(
    request.headers.get("Content-Length") || 0
  );

  if (length > 360 * 1024) {
    return json({
      sucesso: false,
      erro: "A imagem excede o limite permitido."
    }, 413);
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

  if (
    typeof body.avatar !== "string" ||
    body.avatar.length > 360 * 1024
  ) {
    return json({
      sucesso: false,
      erro: "Imagem ausente ou muito grande."
    }, 400);
  }

  const image = decodeImage(body.avatar);

  if (!image) {
    return json({
      sucesso: false,
      erro: "Formato inválido. Envie PNG, JPG ou WebP de até 256 KB."
    }, 400);
  }

  await env.DB.prepare(
    "UPDATE users SET avatar_data = ?, updated_at = ? WHERE id = ?"
  ).bind(
    image.dataUrl,
    Math.floor(Date.now() / 1000),
    user.id
  ).run();

  return json({
    sucesso: true,
    mensagem: "Foto de perfil atualizada."
  });
}
