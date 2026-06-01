import { parseToken } from "./lib/auth.js";
import { getDb } from "./db.js";

export function publicUser(row) {
  const user = { ...row };
  delete user.password_hash;
  return user;
}

export function ok(res, data, status = 200) {
  res.status(status).json({ success: true, data });
}

export function fail(res, status, message, details = null) {
  res.status(status).json({ success: false, error: message, details });
}

export function requireAuth(roles = null) {
  return (req, res, next) => {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      return fail(res, 401, "Token de acesso obrigatório");
    }
    try {
      const payload = parseToken(header.slice(7).trim());
      const db = getDb();
      const row = db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(payload.sub);
      db.close();
      if (!row) return fail(res, 401, "Usuário inativo ou inexistente");
      req.user = publicUser(row);
      if (roles && !roles.includes(req.user.role)) {
        return fail(res, 403, "Acesso negado para este perfil");
      }
      next();
    } catch (error) {
      return fail(res, error.status || 401, error.message || "Token inválido");
    }
  };
}
