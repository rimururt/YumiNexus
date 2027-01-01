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
  cancel: document.getElementById("cancel-edit"),
  editorSection: document.getElementById("role-editor-section")
};

let roles = [];
let catalog = [];

function showMessage(message, type = "success") {
  elements.message.textContent = message;
  elements.message.className = `roles-message ${type}`;
  elements.message.hidden = false;
}

function hideMessage() {
  elements.message.textContent = "";
  elements.message.hidden = true;
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      `O servidor retornou uma resposta inválida (${response.status}).`
    );
  }

  if (!response.ok || data.sucesso === false) {
    throw new Error(
      data.erro || data.mensagem || "Não foi possível concluir a operação."
    );
  }

  return data;
}

function renderPermissions(selected = []) {
  elements.permissions.innerHTML = "";

  const selectedSet = new Set(selected);

  catalog.forEach(permission => {
    const label = document.createElement("label");
    label.className = "permission-option";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = permission.chave;
    checkbox.checked = selectedSet.has(permission.chave);

    checkbox.addEventListener("change", updatePermissionCount);

    const content = document.createElement("span");
    content.className = "permission-content";

    const name = document.createElement("strong");
    name.textContent = permission.nome;

    const description = document.createElement("small");
    description.textContent = permission.descricao || "";

    content.append(name, description);
    label.append(checkbox, content);
    elements.permissions.appendChild(label);
  });

  updatePermissionCount();
}

function getSelectedPermissions() {
  return Array.from(
    elements.permissions.querySelectorAll(
      'input[type="checkbox"]:checked'
    )
  ).map(input => input.value);
}

function updatePermissionCount() {
  const total = getSelectedPermissions().length;

  elements.permissionCount.textContent =
    `${total} selecionada(s)`;
}

function renderRoles() {
  elements.list.innerHTML = "";

  if (!roles.length) {
    const empty = document.createElement("p");
    empty.className = "roles-empty";
    empty.textContent = "Nenhum cargo encontrado.";
    elements.list.appendChild(empty);
    return;
  }

  roles.forEach(role => {
    const card = document.createElement("article");
    card.className = "role-card";

    const header = document.createElement("div");
    header.className = "role-card-header";

    const information = document.createElement("div");

    const name = document.createElement("h3");
    name.textContent = role.nome;

    const description = document.createElement("p");
    description.textContent =
      role.descricao || "Sem descrição cadastrada.";

    information.append(name, description);

    const badge = document.createElement("span");
    badge.className = role.sistema ? "role-badge system" : "role-badge";
    badge.textContent = role.sistema ? "Sistema" : "Personalizado";

    header.append(information, badge);

    const details = document.createElement("p");
    details.className = "role-details";
    details.textContent =
      `${(role.permissoes || []).length} permissões configuradas`;

    const actions = document.createElement("div");
    actions.className = "role-card-actions";

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "button-secondary";
    editButton.textContent = "Editar";
    editButton.addEventListener("click", () => editRole(role.id));

    actions.appendChild(editButton);

    if (!role.sistema) {
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "button-danger";
      deleteButton.textContent = "Excluir";
      deleteButton.addEventListener("click", () => deleteRole(role.id));

      actions.appendChild(deleteButton);
    }

    card.append(header, details, actions);
    elements.list.appendChild(card);
  });
}

async function loadRoles() {
  hideMessage();

  elements.loading.hidden = false;
  elements.page.hidden = true;

  try {
    const data = await apiRequest(API_URL);

    roles = Array.isArray(data.cargos) ? data.cargos : [];
    catalog = Array.isArray(data.catalogo) ? data.catalogo : [];

    renderRoles();
    renderPermissions();

    elements.loading.hidden = true;
    elements.page.hidden = false;
  } catch (error) {
    elements.loading.hidden = false;
    elements.loading.textContent = error.message;

    showMessage(error.message, "error");
  }
}

function resetForm() {
  elements.form.reset();
  elements.roleId.value = "";
  elements.editorTitle.textContent = "Criar novo cargo";
  elements.save.textContent = "Criar cargo";

  renderPermissions();

  hideMessage();
}

function editRole(roleId) {
  const role = roles.find(item => item.id === roleId);

  if (!role) {
    showMessage("Cargo não encontrado.", "error");
    return;
  }

  elements.roleId.value = role.id;
  elements.name.value = role.nome;
  elements.description.value = role.descricao || "";
  elements.order.value = role.ordem ?? 100;

  elements.editorTitle.textContent = `Editar cargo: ${role.nome}`;
  elements.save.textContent = "Salvar alterações";

  renderPermissions(role.permissoes || []);

  elements.editorSection.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

async function saveRole(event) {
  event.preventDefault();
  hideMessage();

  const roleId = elements.roleId.value;

  const payload = {
    nome: elements.name.value.trim(),
    descricao: elements.description.value.trim(),
    ordem: Number(elements.order.value || 100),
    permissoes: getSelectedPermissions()
  };

  if (!payload.nome) {
    showMessage("Informe o nome do cargo.", "error");
    return;
  }

  elements.save.disabled = true;
  elements.save.textContent = "Salvando...";

  try {
    await apiRequest(API_URL, {
      method: roleId ? "PATCH" : "POST",
      body: JSON.stringify(
        roleId ? { ...payload, role_id: roleId } : payload
      )
    });

    resetForm();
    showMessage(
      roleId
        ? "Cargo atualizado com sucesso."
        : "Cargo criado com sucesso."
    );

    await loadRoles();
  } catch (error) {
    showMessage(error.message, "error");
  } finally {
    elements.save.disabled = false;
    elements.save.textContent = elements.roleId.value
      ? "Salvar alterações"
      : "Criar cargo";
  }
}

async function deleteRole(roleId) {
  const role = roles.find(item => item.id === roleId);

  if (!role) {
    showMessage("Cargo não encontrado.", "error");
    return;
  }

  const confirmado = window.confirm(
    `Deseja realmente excluir o cargo "${role.nome}"?\n\n` +
    "A exclusão não será permitida enquanto houver usuários com esse cargo."
  );

  if (!confirmado) return;

  try {
    await apiRequest(API_URL, {
      method: "DELETE",
      body: JSON.stringify({ role_id: roleId })
    });

    showMessage("Cargo excluído com sucesso.");
    await loadRoles();
  } catch (error) {
    showMessage(error.message, "error");
  }
}

function initializePage() {
  elements.form.addEventListener("submit", saveRole);
  elements.cancel.addEventListener("click", resetForm);
  elements.refresh.addEventListener("click", loadRoles);

  loadRoles();
}

initializePage();