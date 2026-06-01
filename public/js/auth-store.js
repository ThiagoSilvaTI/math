const SESSION_KEY = "conectaSaudeSession";

export function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    localStorage.removeItem(SESSION_KEY);
  }
  const token = sessionStorage.getItem("authToken") || sessionStorage.getItem("token");
  if (!token) return null;
  return { token, user: null };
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
  sessionStorage.removeItem("adminUserId");
  sessionStorage.removeItem("adminPhone");
}

export function getToken() {
  return readSession()?.token || null;
}

export function requireToken(loginUrl) {
  const token = getToken();
  if (!token) {
    window.location.href = loginUrl;
    return null;
  }
  return token;
}
