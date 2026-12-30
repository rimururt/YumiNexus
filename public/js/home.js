
const toggle = document.getElementById("menu-toggle");
const close = document.getElementById("menu-close");
const overlay = document.getElementById("sidebar-overlay");

function abrirMenu() {
  document.body.classList.add("menu-open");
  toggle?.setAttribute("aria-expanded", "true");
}

function fecharMenu() {
  document.body.classList.remove("menu-open");
  toggle?.setAttribute("aria-expanded", "false");
}

toggle?.addEventListener("click", () => {
  document.body.classList.contains("menu-open")
    ? fecharMenu()
    : abrirMenu();
});

close?.addEventListener("click", fecharMenu);
overlay?.addEventListener("click", fecharMenu);

document.querySelectorAll(".sidebar a").forEach(link => {
  link.addEventListener("click", fecharMenu);
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    fecharMenu();
  }
});
