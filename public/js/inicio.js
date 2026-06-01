import {
  login,
  readSession,
  redirectForRole,
  redirectToRoleLogin,
  registerPatient,
  roleLabel,
  clearSession,
  normalizeDoc
} from "./api.js";

const attendances = document.querySelector("#attendances");
const queue = document.querySelector("#queue");
const time = document.querySelector("#time");
const ticket = document.querySelector("#ticket");
const dashboardButton = document.querySelector("#dashboardButton");
const openLoginButton = document.querySelector("#openLoginButton");
const quickLoginButton = document.querySelector("#quickLoginButton");
const authModal = document.querySelector("#authModal");
const closeAuthButton = document.querySelector("#closeAuthButton");
const authTabs = [...document.querySelectorAll(".auth-tabs button")];
const authForm = document.querySelector("#authForm");
const authTitle = document.querySelector("#authTitle");
const authSubtitle = document.querySelector("#authSubtitle");
const nameField = document.querySelector("#nameField");
const nameInput = document.querySelector("#nameInput");
const emailField = document.querySelector("#emailField");
const emailInput = document.querySelector("#emailInput");
const phoneField = document.querySelector("#phoneField");
const phoneInput = document.querySelector("#phoneInput");
const docInput = document.querySelector("#docInput");
const passwordInput = document.querySelector("#passwordInput");
const roleField = document.querySelector("#roleField");
const cadastroProfile = document.querySelector("#cadastroProfile");
const roleHint = document.querySelector("#roleHint");
const roleRadios = [...document.querySelectorAll('input[name="accessRole"]')];
const togglePasswordButton = document.querySelector("#togglePasswordButton");
const submitAuthButton = document.querySelector("#submitAuthButton");
const formMessage = document.querySelector("#formMessage");
const sessionTitle = document.querySelector("#sessionTitle");
const sessionText = document.querySelector("#sessionText");

let mode = "login";
let previewData = {
  attendances: 1248,
  queue: 317,
  time: 28,
  ticket: 92
};

const ROLE_HINTS = {
  cliente: "Entre com CPF e senha para pedir senha de atendimento.",
  atendente: "Você será direcionado ao login com verificação por SMS.",
  medico: "Você será direcionado ao login com verificação por SMS.",
  enfermeiro: "Você será direcionado ao login com verificação por SMS."
};

function getSelectedRole() {
  return roleRadios.find((r) => r.checked)?.value || "cliente";
}

function setMessage(text, type = "") {
  formMessage.textContent = text;
  formMessage.className = `form-message ${type}`.trim();
}

function updateRoleHint() {
  const role = getSelectedRole();
  roleHint.textContent = ROLE_HINTS[role] || "";
}

function updateSessionView() {
  const session = readSession();
  if (session?.user) {
    sessionTitle.textContent = `Olá, ${session.user.name}`;
    sessionText.textContent = `${roleLabel(session.user.role)} · sessão ativa`;
    quickLoginButton.textContent = "Trocar usuário";
  } else {
    sessionTitle.textContent = "Acesso protegido";
    sessionText.textContent = "Entre com login e senha para abrir o painel.";
    quickLoginButton.textContent = "Login";
  }
}

function openAuth(nextMode = "login") {
  setMode(nextMode);
  setMessage("");
  authModal.classList.add("open");
  setTimeout(() => {
    if (mode === "cadastro") nameInput.focus();
    else docInput.focus();
  }, 50);
}

function closeAuth() {
  authModal.classList.remove("open");
}

function setMode(nextMode) {
  mode = nextMode;
  const isLogin = mode === "login";

  authTabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.mode === mode));

  authTitle.textContent = isLogin ? "Entrar no Conecta&Saúde" : "Criar conta de Cliente";
  authSubtitle.textContent = isLogin
    ? "Escolha seu perfil e informe CPF e senha."
    : "Preencha seus dados para solicitar senha nas UBS de Santa Inês.";

  nameField.hidden = isLogin;
  nameInput.required = !isLogin;

  emailField.hidden = isLogin;
  phoneField.hidden = isLogin;

  roleField.hidden = !isLogin;
  cadastroProfile.hidden = isLogin;

  submitAuthButton.textContent = isLogin ? "Continuar" : "Criar cadastro";
  passwordInput.autocomplete = isLogin ? "current-password" : "new-password";
  passwordInput.placeholder = isLogin ? "Digite sua senha" : "Mínimo 6 caracteres";

  if (!isLogin) {
    const clienteRadio = roleRadios.find((r) => r.value === "cliente");
    if (clienteRadio) clienteRadio.checked = true;
  }

  updateRoleHint();
}

async function handleAuthSubmit() {
  const selectedRole = getSelectedRole();

  submitAuthButton.disabled = true;
  try {
    if (mode === "login") {
      if (selectedRole !== "cliente") {
        closeAuth();
        redirectToRoleLogin(selectedRole);
        return;
      }

      const session = await login(docInput.value, passwordInput.value);
      if (session.requiresVerification) {
        setMessage("Use a página de login do seu perfil profissional.", "error");
        return;
      }
      if (session.user.role !== "paciente") {
        clearSession();
        setMessage("Este CPF não é de cliente. Escolha o perfil correto acima.", "error");
        return;
      }
      setMessage("Login realizado. Abrindo painel...", "success");
      setTimeout(() => redirectForRole(session.user.role), 500);
    } else {
      const name = nameInput.value.trim();
      if (name.length < 3) {
        setMessage("Informe seu nome completo.", "error");
        return;
      }

      const doc = normalizeDoc(docInput.value);
      if (doc.length < 8) {
        setMessage("CPF ou Cartão SUS inválido.", "error");
        return;
      }

      if (passwordInput.value.length < 6) {
        setMessage("A senha deve ter pelo menos 6 caracteres.", "error");
        return;
      }

      const session = await registerPatient(name, doc, passwordInput.value, {
        email: emailInput.value.trim() || null,
        phone: phoneInput.value.replace(/\D/g, "") || null
      });
      setMessage("Cadastro criado. Abrindo painel...", "success");
      setTimeout(() => redirectForRole(session.user.role), 500);
    }
  } catch (error) {
    setMessage(error.message || "Não foi possível concluir.", "error");
  } finally {
    submitAuthButton.disabled = false;
  }
}

function requireSessionForDashboard() {
  const session = readSession();
  if (session?.token && session?.user) {
    redirectForRole(session.user.role);
    return;
  }
  openAuth("login");
  setMessage("Faça login para continuar.", "error");
}

function formatNumber(value) {
  return value.toLocaleString("pt-BR");
}

function renderPreview() {
  attendances.textContent = formatNumber(previewData.attendances);
  queue.textContent = previewData.queue;
  time.textContent = `${previewData.time} min`;
  ticket.textContent = `A-${String(previewData.ticket).padStart(3, "0")}`;
}

function updatePreview() {
  previewData.attendances += Math.floor(Math.random() * 9) + 2;
  previewData.queue += Math.floor(Math.random() * 13) - 6;
  previewData.time += Math.floor(Math.random() * 5) - 2;
  previewData.ticket += 1;
  previewData.queue = Math.max(240, Math.min(380, previewData.queue));
  previewData.time = Math.max(14, Math.min(42, previewData.time));
  renderPreview();
}

roleRadios.forEach((radio) => {
  radio.addEventListener("change", updateRoleHint);
});

authTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    setMode(tab.dataset.mode);
    setMessage("");
  });
});

authForm.addEventListener("submit", (event) => {
  event.preventDefault();
  handleAuthSubmit();
});

togglePasswordButton.addEventListener("click", () => {
  const showing = passwordInput.type === "text";
  passwordInput.type = showing ? "password" : "text";
  togglePasswordButton.setAttribute("aria-label", showing ? "Mostrar senha" : "Ocultar senha");
  togglePasswordButton.setAttribute("title", showing ? "Mostrar senha" : "Ocultar senha");
});

dashboardButton.addEventListener("click", requireSessionForDashboard);
openLoginButton.addEventListener("click", () => openAuth("login"));
quickLoginButton.addEventListener("click", () => {
  const session = readSession();
  if (session?.token) {
    clearSession();
    updateSessionView();
    openAuth("login");
    return;
  }
  openAuth("login");
});
closeAuthButton.addEventListener("click", closeAuth);
authModal.addEventListener("click", (event) => {
  if (event.target === authModal) closeAuth();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeAuth();
});

updateSessionView();
setMode("login");
renderPreview();
setInterval(updatePreview, 5000);
