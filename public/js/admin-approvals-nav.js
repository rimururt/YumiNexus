(() => {
  const link = document.getElementById("approvals-nav-link");
  const option = document.getElementById("approvals-option");
  const navCount = document.getElementById("approvals-nav-count");
  const optionCount = document.getElementById("approvals-option-count");

  if (!link && !option) return;

  async function loadApprovalSummary() {
    try {
      const response = await fetch("/api/admin/approvals", {
        method: "GET",
        credentials: "same-origin",
        headers: {
          Accept: "application/json"
        }
      });

      if (response.status === 401 || response.status === 403) return;
      if (!response.ok) return;

      const data = await response.json();

      const requests = Array.isArray(data.solicitacoes)
        ? data.solicitacoes
        : [];

      const pending = requests.filter(
        item => item.status === "pending"
      ).length;

      if (link) link.hidden = false;
      if (option) option.hidden = false;

      if (navCount) {
        navCount.textContent = pending === 1
          ? "1 pendente"
          : `${pending} pendentes`;
      }

      if (optionCount) {
        optionCount.textContent = pending
          ? `Ver solicitações · ${pending} pendente(s) →`
          : "Ver solicitações →";
      }
    } catch {
      // A central continua acessível pelo endereço direto.
    }
  }

  loadApprovalSummary();
})();