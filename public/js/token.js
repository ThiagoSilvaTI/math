window.ConectaAuth = {
  getToken() {
    try {
      const session = JSON.parse(localStorage.getItem("conectaSaudeSession") || "null");
      if (session?.token) return session.token;
    } catch {
      localStorage.removeItem("conectaSaudeSession");
    }
    return sessionStorage.getItem("authToken") || sessionStorage.getItem("token");
  },

  save(token, user) {
    const session = { token, user, loggedAt: new Date().toISOString() };
    localStorage.setItem("conectaSaudeSession", JSON.stringify(session));
    sessionStorage.setItem("authToken", token);
    sessionStorage.setItem("token", token);
  },

  clear() {
    localStorage.removeItem("conectaSaudeSession");
    sessionStorage.removeItem("authToken");
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("adminUserId");
    sessionStorage.removeItem("adminPhone");
  }
};
