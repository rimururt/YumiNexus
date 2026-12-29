
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Status geral
    if (url.pathname === "/api/status") {
      return Response.json({
        sucesso: true,
        online: true,
        projeto: "Yumi Nexus",
        versao: "1.0.0",
        mensagem: "Servidor funcionando!"
      });
    }

    // Serviços disponíveis
    if (url.pathname === "/api/services") {
      return Response.json({
        sucesso: true,
        servicos: [
          {
            id: "yumi-bot",
            nome: "Yumi Bot",
            descricao: "Bots e automações para Discord.",
            status: "em_desenvolvimento"
          },
          {
            id: "yumi-ai",
            nome: "Yumi AI",
            descricao: "Assistente inteligente.",
            status: "em_desenvolvimento"
          },
          {
            id: "yumi-dashboard",
            nome: "Yumi Dashboard",
            descricao: "Painel de gerenciamento.",
            status: "online"
          }
        ]
      });
    }

    // Arquivos do site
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
