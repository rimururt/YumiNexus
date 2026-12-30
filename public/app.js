
async function verificarSistema() {
  const indicador = document.getElementById("api-status");

  if (!indicador) return;

  try {
    const resposta = await fetch("/api/status");
    const dados = await resposta.json();

    if (!resposta.ok || !dados.sucesso) {
      throw new Error("Servidor indisponível");
    }

    indicador.textContent = "● Sistema operacional";
    indicador.style.color = "#86efac";
  } catch (erro) {
    indicador.textContent = "● Sistema aguardando conexão";
    indicador.style.color = "#fbbf24";
  }
}

verificarSistema();
