const API_URL = "/api/admin/roles";

const elements = {
loading: document.getElementById("roles-loading"),
page: document.getElementById("roles-page"),
list: document.getElementById("roles-list"),
message: document.getElementById("roles-message"),
refresh: document.getElementById("refresh-roles"),
form: document.getElementById("role-form"),
roleId: document.getElementById("role-id"),
name: document.getElementById("role-name"),
order: document.getElementById("role-order"),
description: document.getElementById("role-description"),
permissions: document.getElementById("permissions-list"),
permissionCount: document.getElementById("permission-count"),
editorTitle: document.getElementById("editor-title"),
save: document.getElementById("save-role"),
cancel: document.getElementById("cancel-edit")
};

let cargos = [];
let catalogo = [];

function mostrarMensagem(message, type = "info") {
elements.message.textContent = message;
elements.message.className = "roles-message ${type}";
}

async function apiRequest(method = "GET", body = null) {
const options = {
method,
credentials: "same-origin",
cache: "no-store",
headers: {
Accept: "application/json"
}
};

if (body !== null) {
options.headers["Content-Type"] = "application/json";
options.body = JSON.stringify(body);
}

const response = await fetch(API_URL, options);

let data;

try {
data = await response.json();
} catch {
throw new Error(
"O servidor retornou uma resposta inválida (${response.status})."
);
}

if (!response.ok || !data.sucesso) {
throw new Error(data.erro || "Não foi possível concluir a operação.");
}

return data;
}

function criarElemento(tag, className, text) {
const element = document.createElement(tag);

if (className) element.className = className;

if (text !== undefined && text !== null) {
element.textContent = text;
}

return element;
}

function contarPermissoesSelecionadas() {
const total = elements.permissions.querySelectorAll(
'input[type="checkbox"]:checked'
).length;

elements.permissionCount.textContent = "${total} selecionada(s)";
}

function obterPermissoesSelecionadas() {
return Array.from(
elements.permissions.querySelectorAll(
'input[type="checkbox"]:checked'
)
).map(input => input.value);
}

function renderizarPermissoes(selected = []) {
elements.permissions.replaceChildren();

const selectedSet = new Set(selected);
const categories = new Map();

for (const permission of catalogo) {
const category = permission.categoria || "Outras";

if (!categories.has(category)) {
  categories.set(category, []);
}

categories.get(category).push(permission);

}

for (const [category, permissions] of categories) {
const group = criarElemento("div", "permission-group");
const heading = criarElemento(
"h4",
"permission-group-title",
category
);

const items = criarElemento("div", "permission-group-items");

for (const permission of permissions) {
  const label = criarElemento("label", "permission-option");

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.value = permission.chave;
  checkbox.checked = selectedSet.has(permission.chave);
  checkbox.addEventListener("change", contarPermissoesSelecionadas);

  const content = criarElemento(
    "span",
    "permission-option-content"
  );

  const name = criarElemento(
    "strong",
    "permission-option-name",
    permission.nome
  );

  const description = criarElemento(
    "small",
    "permission-option-description",
    permission.descricao || permission.chave
  );

  content.append(name, description);
  label.append(checkbox, content);
  items.append(label);
}

group.append(heading, items);
elements.permissions.append(group);

}

if (!catalogo.length) {
elements.permissions.append(
criarElemento("p", "roles-empty", "Nenhuma permissão encontrada.")
);
}

contarPermissoesSelecionadas();
}

function criarCardCargo(role) {
const card = criarElemento("article", "role-card");

const header = criarElemento("div", "role-card-header");
const information = criarElemento("div", "role-card-information");

const name = criarElemento("h3", "role-card-name", role.nome);

const badge = criarElemento(
"span",
"role-badge",
role.sistema ? "Cargo do sistema" : "Personalizado"
);

information.append(name, badge);

const description = criarElemento(
"p",
"role-card-description",
role.descricao || "Nenhuma descrição cadastrada."
);

header.append(information);

const permissionInfo = criarElemento(
"p",
"role-card-permissions",
"${(role.permissoes || []).length} permissões configuradas"
);

const actions = criarElemento("div", "role-card-actions");

if (role.id !== "founder") {
const editButton = criarElemento(
"button",
"roles-button secondary-button",
"Editar"
);

editButton.type = "button";
editButton.addEventListener("click", () => iniciarEdicao(role.id));

actions.append(editButton);

} else {
actions.append(
criarElemento(
"span",
"role-protected",
"Acesso total protegido"
)
);
}

if (!role.sistema && role.id !== "founder") {
const deleteButton = criarElemento(
"button",
"roles-button danger-button",
"Excluir"
);

deleteButton.type = "button";
deleteButton.addEventListener("click", () => excluirCargo(role));

actions.append(deleteButton);

}

card.append(header, description, permissionInfo, actions);

return card;
}

function renderizarCargos() {
elements.list.replaceChildren();

if (!cargos.length) {
elements.list.append(
criarElemento("p", "roles-empty", "Nenhum cargo encontrado.")
);
return;
}

for (const role of cargos) {
elements.list.append(criarCardCargo(role));
}
}

async function carregarCargos() {
elements.refresh.disabled = true;
mostrarMensagem("Carregando cargos...");

try {
const data = await apiRequest("GET");

cargos = Array.isArray(data.cargos) ? data.cargos : [];
catalogo = Array.isArray(data.catalogo) ? data.catalogo : [];

renderizarCargos();
renderizarPermissoes();

elements.page.hidden = false;
elements.loading.hidden = true;

mostrarMensagem("Cargos carregados com sucesso.", "success");

} catch (error) {
elements.loading.textContent = error.message;
mostrarMensagem(error.message, "error");
} finally {
elements.refresh.disabled = false;
}
}

function iniciarEdicao(roleId) {
const role = cargos.find(item => item.id === roleId);

if (!role || role.id === "founder") return;

elements.roleId.value = role.id;
elements.name.value = role.nome || "";
elements.order.value = role.ordem || 100;
elements.description.value = role.descricao || "";

renderizarPermissoes(role.permissoes || []);

elements.editorTitle.textContent = "Editar cargo: ${role.nome}";
elements.save.textContent = "Salvar alterações";
elements.cancel.hidden = false;

document.getElementById("role-editor-section").scrollIntoView({
behavior: "smooth",
block: "start"
});
}

function limparFormulario() {
elements.form.reset();

elements.roleId.value = "";
elements.order.value = 100;

elements.editorTitle.textContent = "Criar cargo personalizado";
elements.save.textContent = "Criar cargo";
elements.cancel.hidden = true;

renderizarPermissoes();
}

async function salvarCargo(event) {
event.preventDefault();

const roleId = elements.roleId.value.trim();
const nome = elements.name.value.trim();
const descricao = elements.description.value.trim();
const ordem = Number(elements.order.value);
const permissoes = obterPermissoesSelecionadas();

if (nome.length < 2 || nome.length > 50) {
mostrarMensagem(
"O nome deve possuir entre 2 e 50 caracteres.",
"error"
);
return;
}

if (!Number.isInteger(ordem) || ordem < 1 || ordem > 9999) {
mostrarMensagem("Informe uma ordem válida.", "error");
return;
}

elements.save.disabled = true;
elements.save.textContent = "Salvando...";

try {
if (roleId) {
await apiRequest("PATCH", {
role_id: roleId,
nome,
descricao,
ordem,
permissoes
});
} else {
await apiRequest("POST", {
nome,
descricao,
ordem,
permissoes
});
}

limparFormulario();
await carregarCargos();

mostrarMensagem(
  roleId
    ? "Cargo atualizado com sucesso."
    : "Cargo criado com sucesso.",
  "success"
);

} catch (error) {
mostrarMensagem(error.message, "error");
} finally {
elements.save.disabled = false;
elements.save.textContent = elements.roleId.value
? "Salvar alterações"
: "Criar cargo";
}
}

async function excluirCargo(role) {
if (!role || role.sistema || role.id === "founder") return;

const confirmado = window.confirm(
"Deseja realmente excluir o cargo "${role.nome}"?\n\n" +
"A exclusão não será permitida enquanto houver usuários com esse cargo."
);

if (!confirmado) return;

try {
await apiRequest("DELETE", {
role_id: role.id
});

if (elements.roleId.value === role.id) {
  limparFormulario();
}

await carregarCargos();

mostrarMensagem("Cargo excluído com sucesso.", "success");

} catch (error) {
mostrarMensagem(error.message, "error");
}
}

function iniciarPagina() {
const missing = Object.entries(elements)
.filter(([, element]) => !element)
.map(([name]) => name);

if (missing.length) {
elements.loading.textContent =
"Elementos ausentes na página: " + missing.join(", ");
return;
}

elements.form.addEventListener("submit", salvarCargo);
elements.cancel.addEventListener("click", limparFormulario);
elements.refresh.addEventListener("click", carregarCargos);

carregarCargos();
}

iniciarPagina();