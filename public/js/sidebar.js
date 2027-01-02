
(() => {
  "use strict";

  const STYLE_ID = "yumi-shared-sidebar-style";

  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;

    style.textContent = `
      .yumi-menu-toggle {
        position: fixed;
        top: 16px;
        left: 16px;
        z-index: 80;
        width: 42px;
        height: 42px;
        border: 1px solid #ffffff25;
        border-radius: 9px;
        background: #151522;
        color: #fff;
        font-size: 22px;
        cursor: pointer;
      }

      .yumi-sidebar-overlay {
        position: fixed;
        inset: 0;
        z-index: 90;
        background: #0009;
        opacity: 0;
        pointer-events: none;
        transition: opacity .2s;
      }

      .yumi-sidebar {
        position: fixed;
        z-index: 100;
        top: 0;
        left: 0;
        bottom: 0;
        width: 270px;
        padding: 25px 18px;
        overflow-y: auto;
        background: #11111e;
        border-right: 1px solid #ffffff15;
        transform: translateX(-100%);
        transition: transform .25s ease;
        color: #f5f3ff;
        font-family: Arial, sans-serif;
      }

      body.yumi-menu-open .yumi-sidebar {
        transform: translateX(0);
      }

      body.yumi-menu-open .yumi-sidebar-overlay {
        opacity: 1;
        pointer-events: auto;
      }

      .yumi-sidebar-brand {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 35px;
        font-weight: 800;
        letter-spacing: 2px;
      }

      .yumi-sidebar-brand span {
        color: #a78bfa;
      }

      .yumi-sidebar-close {
        border: 0;
        background: transparent;
        color: white;
        font-size: 25px;
        cursor: pointer;
      }

      .yumi-sidebar-label {
        display: block;
        margin: 22px 10px 9px;
        color: #89869f;
        font-size: 10px;
        font-weight: bold;
        letter-spacing: 1.5px;
      }

      .yumi-sidebar a {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px;
        margin: 4px 0;
        border-radius: 8px;
        color: #c7c3d8;
        font-size: 14px;
        text-decoration: none;
      }

      .yumi-sidebar a:hover,
      .yumi-sidebar a.active {
        color: white;
        background: #a78bfa22;
      }

      .yumi-sidebar-logout {
        display: block;
        width: 100%;
        margin-top: 30px;
        padding: 12px;
        border: 1px solid #ff6b6b55;
        border-radius: 8px;
        background: #ff6b6b12;
        color: #ff9b9b;
        font-size: 14px;
        text-align: left;
        cursor: pointer;
      }

      .yumi-sidebar-logout:hover {
        background: #ff6b6b25;
        color: #ffd0d0;
      }

      .yumi-sidebar-logout:disabled {
        opacity: .6;
        cursor: wait;
      }
    `;

    document.head.appendChild(style);
  }

  const oldSidebar = document.getElementById("sidebar");
  const oldOverlay = document.getElementById("sidebar-overlay");

  if (oldSidebar) oldSidebar.remove();
  if (oldOverlay) oldOverlay.remove();

  document.querySelectorAll(".yumi-sidebar, .yumi-sidebar-overlay")
    .forEach(element => element.remove());

  let toggle = document.getElementById("menu-toggle");

  if (!toggle) {
    toggle = document.createElement("button");
    toggle.id = "menu-toggle";
    toggle.className = "yumi-menu-toggle";
    toggle.type = "button";
    toggle.textContent = "☰";
    toggle.setAttribute("aria-label", "Abrir menu");
    toggle.setAttribute("aria-expanded", "false");
    document.body.prepend(toggle);
  }

  toggle.classList.add("yumi-menu-toggle");

  // Corrige a posição do botão quando está dentro do cabeçalho.
  if (toggle.closest(".topbar")) {
    toggle.style.position = "static";
    toggle.style.top = "auto";
    toggle.style.left = "auto";
    toggle.style.flexShrink = "0";
  }

  const overlay = document.createElement("div");
  overlay.className = "yumi-sidebar-overlay";

  const sidebar = document.createElement("aside");
  sidebar.className = "yumi-sidebar";

  sidebar.innerHTML = `
    <div class="yumi-sidebar-brand">
      <div>YUMI<span>NEXUS</span></div>
      <button class="yumi-sidebar-close" type="button"
        aria-label="Fechar menu">×</button>
    </div>

    <span class="yumi-sidebar-label">PRINCIPAL</span>

    <a href="/">⌂ Início</a>
    <a href="/reports.html">⚑ Fazer uma denúncia</a>
    <a href="/account.html">⚙ Minha Conta</a>

    <div id="yumi-admin-navigation" hidden>
      <span class="yumi-sidebar-label">ADMINISTRAÇÃO</span>
      <div id="yumi-admin-links"></div>
    </div>

    <span class="yumi-sidebar-label">CONTA</span>

    <button
      class="yumi-sidebar-logout"
      id="yumi-sidebar-logout"
      type="button"
    >
      ↪ Sair da conta
    </button>
  `;

  document.body.prepend(overlay);
  document.body.prepend(sidebar);

  const closeButton = sidebar.querySelector(".yumi-sidebar-close");
  const logoutButton = sidebar.querySelector("#yumi-sidebar-logout");

  function openMenu() {
    document.body.classList.add("yumi-menu-open");
    toggle.setAttribute("aria-expanded", "true");
  }

  function closeMenu() {
    document.body.classList.remove("yumi-menu-open");
    toggle.setAttribute("aria-expanded", "false");
  }

  toggle.addEventListener("click", () => {
    document.body.classList.contains("yumi-menu-open")
      ? closeMenu()
      : openMenu();
  });

  closeButton.addEventListener("click", closeMenu);
  overlay.addEventListener("click", closeMenu);

  sidebar.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", closeMenu);
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeMenu();
  });

  logoutButton.addEventListener("click", async () => {
    if (logoutButton.disabled) return;

    logoutButton.disabled = true;
    logoutButton.textContent = "Saindo...";

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store"
      });

      if (!response.ok) {
        throw new Error("Não foi possível encerrar a sessão.");
      }

      window.location.replace("/login.html");

    } catch (error) {
      console.error("Erro ao sair da conta:", error);

      logoutButton.disabled = false;
      logoutButton.textContent = "↪ Sair da conta";

      alert("Não foi possível sair da conta. Tente novamente.");
    }
  });

  const currentPath =
    window.location.pathname.replace(/\/$/, "") || "/";

  sidebar.querySelectorAll("a").forEach(link => {
    const linkPath =
      new URL(link.href).pathname.replace(/\/$/, "") || "/";

    if (linkPath === currentPath) {
      link.classList.add("active");
    }
  });

  async function loadAdministrativeLinks() {
    try {
      const response = await fetch("/api/admin/access", {
        credentials: "same-origin",
        cache: "no-store"
      });

      if (!response.ok) return;

      const data = await response.json();

      if (!data.sucesso) return;

      const permissions = Array.isArray(data.permissoes)
        ? data.permissoes
        : [];

      const role = String(data.cargo || "").toLowerCase();
      const isFounder = role === "founder";

      const hasPermission = permission =>
        isFounder || permissions.includes(permission);

      const links = [];

      if (hasPermission("panel.access")) {
        links.push({
          href: "/admin.html",
          label: "◈ Painel Administrativo"
        });
      }

      if (
        hasPermission("team.view") ||
        hasPermission("team.manage") ||
        hasPermission("users.manage")
      ) {
        links.push({
          href: "/admin-team.html",
          label: "♟ Gerenciar equipe"
        });
      }

      if (hasPermission("permissions.manage")) {
        links.push({
          href: "/admin-permissions.html",
          label: "⚙ Central de Permissões"
        });
      }

      if (
        hasPermission("moderation.view") ||
        hasPermission("moderation.manage")
      ) {
        links.push({
          href: "/admin-reports.html",
          label: "⚑ Central de Denúncias"
        });
      }

      if (isFounder) {
        links.push({
          href: "/admin-roles.html",
          label: "♜ Cargos e permissões"
        });

        links.push({
          href: "/admin-approvals.html",
          label: "▤ Aprovações"
        });
      }

      if (links.length === 0) return;

      const container = document.getElementById("yumi-admin-links");
      const section = document.getElementById("yumi-admin-navigation");

      if (!container || !section) return;

      links.forEach(item => {
        const link = document.createElement("a");
        link.href = item.href;
        link.textContent = item.label;

        const linkPath =
          new URL(link.href).pathname.replace(/\/$/, "");

        if (linkPath === currentPath) {
          link.classList.add("active");
        }

        link.addEventListener("click", closeMenu);
        container.appendChild(link);
      });

      section.hidden = false;

    } catch (error) {
      console.error(
        "Erro ao carregar menu administrativo:",
        error
      );
    }
  }

  loadAdministrativeLinks();
})();
