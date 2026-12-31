
(async function () {
  const navLink = document.getElementById("approvals-nav-link");
  const option = document.getElementById("approvals-option");
  const navCount = document.getElementById("approvals-nav-count");
  const optionCount = document.getElementById("approvals-option-count");

  if (!navLink || !option) return;

  try {
    const response = await fetch("/api/admin/approvals", {
      method: "GET",
      credentials: "same-origin",
      headers: {
        Accept: "application/json"
      }
    });

    if (response.status === 401) return;
    if (response.status === 403 || !response.ok) return;

    const data = await response.json();
    const requests = Array.isArray(data.solicitacoes)
      ? data.solicitacoes
      : [];

    const pending = requests.filter(
      request => request.status === "pending"
    ).length;

    navLink.hidden = false;
    option.hidden = false;

    if (navCount) {
      navCount.textContent = `${pending} pendente(s)`;
    }

    if (optionCount) {
      optionCount.textContent = pending
        ? `${pending} solicitação(ões) aguardando →`
        : "Ver solicitações →";
    }
  } catch (error) {
    console.error("Erro ao carregar indicador de aprovações:", error);
  }
})();
