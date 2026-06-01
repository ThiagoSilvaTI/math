const API_BASE = window.CONECTA_API_BASE ?? "";
const SESSION_KEY = "conectaSaudeSession";

export function readSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  if (session?.token) {
    sessionStorage.setItem("authToken", session.token);
    sessionStorage.setItem("token", session.token);
  }
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem("authToken");
  sessionStorage.removeItem("token");
}

export function normalizeDoc(value) {
  return String(value || "").replace(/\D/g, "");
}

export function roleLabel(role) {
  const labels = {
    paciente: "Cliente",
    atendente: "Atendente",
    medico: "Médico",
    enfermeiro: "Enfermeiro",
    administrador: "Administrador"
  };
  return labels[role] || role;
}

const ROLE_PANELS = {
  paciente: "/painel-cliente.html",
  atendente: "/painel-atendente.html",
  medico: "/painel-medico.html",
  enfermeiro: "/painel-enfermeiro.html",
  administrador: "/painel-admin.html"
};

const ROLE_LOGIN_PAGES = {
  paciente: null,
  atendente: "/login-atendente.html",
  medico: "/login-profissional.html",
  enfermeiro: "/login-profissional.html",
  administrador: "/login-admin.html"
};

export function redirectForRole(role) {
  window.location.href = ROLE_PANELS[role] || "/inicio.html";
}

export function redirectToRoleLogin(roleKey) {
  const map = {
    cliente: null,
    atendente: "/login-atendente.html",
    medico: "/login-profissional.html",
    enfermeiro: "/login-profissional.html"
  };
  const url = map[roleKey];
  if (url) window.location.href = url;
}

export async function apiRequest(path, options = {}) {
  const session = readSession();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  if (session?.token && !options.skipAuth) {
    headers.Authorization = `Bearer ${session.token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = { success: false, error: "Resposta inválida do servidor" };
  }

  if (!response.ok || payload.success === false) {
    const message = payload?.error || `Erro ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.details = payload?.details;
    throw error;
  }

  return payload.data;
}

export async function login(document, password) {
  const data = await apiRequest("/api/auth/login", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({
      document: normalizeDoc(document),
      password
    })
  });

  if (data.requiresVerification) {
    return {
      requiresVerification: true,
      user: data.user,
      phone_masked: data.phone_masked
    };
  }

  const session = {
    token: data.token,
    user: data.user,
    loggedAt: new Date().toISOString()
  };
  saveSession(session);
  return session;
}

export async function sendVerificationCode(userId, document) {
  return apiRequest("/api/auth/send-verification-code", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ user_id: userId, document: normalizeDoc(document) })
  });
}

export async function verifyLoginCode(userId, code) {
  const data = await apiRequest("/api/auth/verify-code", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ user_id: userId, code })
  });
  const session = {
    token: data.token,
    user: data.user,
    loggedAt: new Date().toISOString()
  };
  saveSession(session);
  return session;
}

export async function registerPatient(name, document, password, extras = {}) {
  const data = await apiRequest("/api/auth/register", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({
      name: name.trim(),
      document: normalizeDoc(document),
      password,
      email: extras.email || null,
      phone: extras.phone || null
    })
  });

  const session = {
    token: data.token,
    user: data.user,
    loggedAt: new Date().toISOString()
  };
  saveSession(session);
  return session;
}
