
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // API de status
    if (url.pathname === "/api/status") {
      return Response.json({
        sucesso: true,
        online: true,
        projeto: "Yumi Nexus",
        versao: "1.0.0",
        mensagem: "Servidor funcionando!"
      });
    }

    // Entrega os arquivos do site
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Página não encontrada.", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=UTF-8"
      }
    });
  }
};
