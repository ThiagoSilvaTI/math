import { Router } from "express";
import { createToken, hashPassword, verifyPassword } from "./lib/auth.js";
import { getDb, nowIso, DB_PATH } from "./db.js";
import { makeTicket, recalculateQueue, queuePosition } from "./lib/queue.js";
import {
  COMPANY_PHONE,
  generateVerificationCode,
  getExpiryTime,
  sendSMS,
  maskPhone
} from "./lib/sms.js";
import { fail, ok, publicUser, requireAuth } from "./middleware.js";
import path from "path";

const router = Router();

const ROLES = ["administrador", "medico", "enfermeiro", "atendente", "paciente"];
const STAFF = ["administrador", "medico", "enfermeiro", "atendente"];
const CLINICAL = ["administrador", "medico", "enfermeiro"];

function normalizeDoc(value) {
  return String(value || "").replace(/\D/g, "");
}

function issueVerificationCode(db, userId, phone, ip) {
  db.prepare("DELETE FROM verification_codes WHERE user_id = ? AND verified = 0").run(userId);
  const code = generateVerificationCode();
  const expiryTime = getExpiryTime();
  const stamp = nowIso();
  db.prepare(
    "INSERT INTO verification_codes (user_id, code, phone, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run(userId, code, phone, expiryTime, stamp);
  sendSMS(phone, code);
  logAction(db, userId, "auth.send_verification", "users", userId, ip);
}

function withDb(fn) {
  const db = getDb();
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

function logAction(db, userId, action, entity, entityId, ip, details) {
  db.prepare(
    `INSERT INTO system_logs (user_id, action, entity, entity_id, ip, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(userId, action, entity, entityId, ip, details ? JSON.stringify(details) : null, nowIso());
}

function getOne(db, sql, params, message = "Registro não encontrado") {
  const row = db.prepare(sql).get(...params);
  if (!row) throw Object.assign(new Error(message), { status: 404 });
  return row;
}

router.get("/api/health", (_req, res) => {
  ok(res, { status: "ok", database: path.basename(DB_PATH), time: nowIso(), runtime: "node" });
});

router.post("/api/auth/login", (req, res) => {
  const { document, password } = req.body || {};
  if (!document || !password) return fail(res, 422, "Campos obrigatórios ausentes", { fields: ["document", "password"] });

  try {
    const data = withDb((db) => {
      const row = db.prepare("SELECT * FROM users WHERE document = ? AND active = 1").get(normalizeDoc(document));
      if (!row || !verifyPassword(password, row.password_hash)) {
        throw Object.assign(new Error("Documento ou senha inválidos"), { status: 401 });
      }
      
      // Profissionais: exigir código SMS no telefone cadastrado (enviado pelo número da empresa)
      if (["medico", "enfermeiro", "atendente"].includes(row.role)) {
        if (!row.phone) {
          throw Object.assign(new Error("Telefone não cadastrado. Contate o administrador."), { status: 422 });
        }
        const userPublic = publicUser(row);
        issueVerificationCode(db, row.id, row.phone, req.ip);
        return { requiresVerification: true, user: userPublic, phone_masked: maskPhone(row.phone) };
      }
      
      const user = publicUser(row);
      logAction(db, user.id, "auth.login", "users", user.id, req.ip);
      return { requiresVerification: false, token: createToken(user), user };
    });
    ok(res, data);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

router.post("/api/auth/send-verification-code", (req, res) => {
  const { user_id, document } = req.body || {};
  if (!user_id || !document) {
    return fail(res, 422, "Campos obrigatórios ausentes", { fields: ["user_id", "document"] });
  }

  try {
    const result = withDb((db) => {
      const row = db.prepare("SELECT id, role, name, phone FROM users WHERE id = ? AND document = ? AND active = 1").get(user_id, normalizeDoc(document));
      if (!row) throw Object.assign(new Error("Usuário não encontrado"), { status: 404 });
      
      const staffAndAdmin = ["medico", "enfermeiro", "atendente", "administrador"];
      if (!staffAndAdmin.includes(row.role)) {
        throw Object.assign(new Error("Verificação SMS requerida apenas para profissionais"), { status: 403 });
      }

      if (!row.phone) {
        throw Object.assign(new Error("Usuário não possui telefone cadastrado"), { status: 422 });
      }

      issueVerificationCode(db, user_id, row.phone, req.ip);

      return { success: true, message: `Código enviado de ${COMPANY_PHONE} para ${maskPhone(row.phone)}` };
    });
    ok(res, result);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

router.post("/api/auth/verify-code", (req, res) => {
  const { user_id, code } = req.body || {};
  if (!user_id || !code) {
    return fail(res, 422, "Campos obrigatórios ausentes", { fields: ["user_id", "code"] });
  }

  try {
    const data = withDb((db) => {
      const verification = db.prepare(
        "SELECT * FROM verification_codes WHERE user_id = ? AND verified = 0 AND datetime(expires_at) > datetime('now') ORDER BY created_at DESC LIMIT 1"
      ).get(user_id);

      if (!verification) {
        throw Object.assign(new Error("Código expirado ou não encontrado"), { status: 401 });
      }

      if (verification.attempts >= 3) {
        throw Object.assign(new Error("Muitas tentativas. Código invalidado."), { status: 429 });
      }

      if (verification.code !== code) {
        db.prepare("UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ?").run(verification.id);
        throw Object.assign(new Error("Código incorreto"), { status: 401 });
      }

      // Marcar como verificado
      const stamp = nowIso();
      db.prepare("UPDATE verification_codes SET verified = 1, verified_at = ? WHERE id = ?").run(stamp, verification.id);

      // Gerar token
      const user = publicUser(db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(user_id));
      logAction(db, user_id, "auth.verify_code", "users", user_id, req.ip);

      return { token: createToken(user), user, message: "Verificação bem-sucedida" };
    });
    ok(res, data);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

// Reenviar código
router.post("/api/auth/resend-code", (req, res) => {
  const { user_id } = req.body || {};
  if (!user_id) return fail(res, 422, "user_id obrigatório");

  try {
    const result = withDb((db) => {
      const verification = db.prepare(
        "SELECT * FROM verification_codes WHERE user_id = ? AND verified = 0 ORDER BY created_at DESC LIMIT 1"
      ).get(user_id);

      if (!verification) {
        throw Object.assign(new Error("Nenhuma verificação ativa"), { status: 404 });
      }

      if (new Date(verification.expires_at) < new Date()) {
        throw Object.assign(new Error("Código expirado, faça login novamente"), { status: 410 });
      }

      sendSMS(verification.phone, verification.code);
      return { success: true, message: "Código reenviado para " + verification.phone.replace(/(\d)(?=(\d{2})\D*$)/g, "$1*") };
    });
    ok(res, result);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

router.post("/api/auth/register", (req, res) => {
  const { name, document, password, email, phone, birth_date, address } = req.body || {};
  if (!name || !document || !password) {
    return fail(res, 422, "Campos obrigatórios ausentes", { fields: ["name", "document", "password"] });
  }
  const doc = normalizeDoc(document);
  if (doc.length < 8) return fail(res, 422, "Documento deve conter CPF ou Cartão SUS válido");
  if (password.length < 6) return fail(res, 422, "Senha deve ter pelo menos 6 caracteres");

  try {
    const data = withDb((db) => {
      const stamp = nowIso();
      const result = db
        .prepare(
          `INSERT INTO users (role, name, document, email, phone, birth_date, address, position, password_hash, available, active, created_at, updated_at)
           VALUES ('paciente', ?, ?, ?, ?, ?, ?, 'Paciente', ?, 1, 1, ?, ?)`
        )
        .run(name.trim(), doc, email || null, phone || null, birth_date || null, address || null, hashPassword(password), stamp, stamp);
      const user = publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid));
      logAction(db, user.id, "auth.register", "users", user.id, req.ip);
      return { token: createToken(user), user };
    });
    ok(res, data, 201);
  } catch (e) {
    if (e.code === "SQLITE_CONSTRAINT") return fail(res, 409, "Documento ou email já cadastrado");
    fail(res, e.status || 500, e.message);
  }
});

router.get("/api/users/me", requireAuth(ROLES), (req, res) => ok(res, req.user));

router.patch("/api/users/me/availability", requireAuth(["medico", "enfermeiro"]), (req, res) => {
  if (typeof req.body?.available !== "boolean") {
    return fail(res, 422, "Campo available é obrigatório");
  }
  const available = req.body.available ? 1 : 0;
  withDb((db) => {
    db.prepare("UPDATE users SET available = ?, updated_at = ? WHERE id = ?").run(available, nowIso(), req.user.id);
    logAction(db, req.user.id, "users.availability", "users", req.user.id, req.ip, { available: !!available });
    const user = publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id));
    ok(res, user);
  });
});

router.get("/api/staff/available", requireAuth(["atendente", "administrador"]), (_req, res) => {
  const rows = withDb((db) =>
    db
      .prepare(
        `SELECT id, role, name, specialty, position, available FROM users
         WHERE role IN ('medico','enfermeiro') AND active = 1 AND available = 1 ORDER BY role, name`
      )
      .all()
  );
  const medicos = rows.filter((r) => r.role === "medico");
  const enfermeiros = rows.filter((r) => r.role === "enfermeiro");
  ok(res, { medicos, enfermeiros, total: medicos.length + enfermeiros.length });
});

router.get("/api/vaccines/summary", requireAuth(["atendente", "administrador"]), (_req, res) => {
  const row = withDb((db) =>
    db
      .prepare(
        `SELECT COUNT(*) AS vaccine_types, COALESCE(SUM(s.quantity), 0) AS total_doses
         FROM vaccines v LEFT JOIN vaccine_stock s ON s.vaccine_id = v.id
         WHERE v.active = 1 AND COALESCE(s.quantity, 0) > 0`
      )
      .get()
  );
  ok(res, row);
});

router.get("/api/vaccines/available", requireAuth([...CLINICAL, "atendente"]), (_req, res) => {
  const items = withDb((db) =>
    db
      .prepare(
        `SELECT v.id, v.name, COALESCE(s.quantity, 0) AS quantity FROM vaccines v
         LEFT JOIN vaccine_stock s ON s.vaccine_id = v.id
         WHERE v.active = 1 AND COALESCE(s.quantity, 0) > 0 ORDER BY v.name`
      )
      .all()
  );
  ok(res, { items, names: items.map((i) => i.name) });
});

router.get("/api/vaccines", requireAuth([...CLINICAL, "atendente", "enfermeiro"]), (_req, res) => {
  const items = withDb((db) =>
    db
      .prepare(
        `SELECT v.*, COALESCE(s.quantity, 0) AS quantity,
         CASE WHEN COALESCE(s.quantity, 0) <= v.minimum_stock THEN 1 ELSE 0 END AS below_minimum
         FROM vaccines v LEFT JOIN vaccine_stock s ON s.vaccine_id = v.id
         WHERE v.active = 1 ORDER BY v.name`
      )
      .all()
  );
  ok(res, { items });
});

router.get("/api/queues/estimate", requireAuth([...STAFF, "paciente"]), (req, res) => {
  const average = Math.max(1, Number(req.query.average_service_minutes) || 20);
  const data = withDb((db) => {
    const waiting = db.prepare("SELECT COUNT(*) AS total FROM queue_entries WHERE status = 'aguardando'").get().total;
    const in_progress = db.prepare("SELECT COUNT(*) AS total FROM queue_entries WHERE status = 'em_atendimento'").get().total;
    return { waiting, in_progress, average_service_minutes: average, estimated_wait_minutes: (waiting + in_progress) * average };
  });
  ok(res, data);
});

router.post("/api/queues/call-next", requireAuth(["administrador", "atendente"]), (req, res) => {
  try {
    const entry = withDb((db) => {
      const row = db
        .prepare(
          `SELECT * FROM queue_entries WHERE status = 'aguardando'
           ORDER BY priority DESC, created_at ASC LIMIT 1`
        )
        .get();
      if (!row) throw Object.assign(new Error("Não há pacientes aguardando"), { status: 404 });
      const stamp = nowIso();
      db.prepare("UPDATE queue_entries SET status = 'em_atendimento', started_at = ?, updated_at = ? WHERE id = ?").run(stamp, stamp, row.id);
      recalculateQueue(db);
      logAction(db, req.user.id, "queue.call_next", "queue_entries", row.id, req.ip);
      return db
        .prepare(
          `SELECT q.*, p.name AS patient_name FROM queue_entries q
           JOIN users p ON p.id = q.patient_id WHERE q.id = ?`
        )
        .get(row.id);
    });
    ok(res, entry);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

router.post("/api/queues/me", requireAuth(["paciente"]), (req, res) => {
  try {
    const entry = withDb((db) => {
      const active = db
        .prepare(
          `SELECT id FROM queue_entries WHERE patient_id = ? AND status IN ('aguardando','em_atendimento') LIMIT 1`
        )
        .get(req.user.id);
      if (active) {
        throw Object.assign(new Error("Você já possui uma senha de atendimento ativa"), {
          status: 409,
          details: { queue_id: active.id }
        });
      }
      const service_type = (req.body?.service_type || "Atendimento geral").trim();
      const stamp = nowIso();
      const ticket = makeTicket(db, service_type);
      const avg = Math.max(1, Number(req.body?.average_service_minutes) || 20);
      const result = db
        .prepare(
          `INSERT INTO queue_entries
           (patient_id, service_type, priority, status, ticket, average_service_minutes, created_by, created_at, updated_at)
           VALUES (?, ?, 0, 'aguardando', ?, ?, ?, ?, ?)`
        )
        .run(req.user.id, service_type, ticket, avg, req.user.id, stamp, stamp);
      recalculateQueue(db);
      logAction(db, req.user.id, "queue.self_create", "queue_entries", result.lastInsertRowid, req.ip);
      const row = db.prepare("SELECT * FROM queue_entries WHERE id = ?").get(result.lastInsertRowid);
      return { ...row, position: queuePosition(db, row.created_at) };
    });
    ok(res, entry, 201);
  } catch (e) {
    fail(res, e.status || 500, e.message, e.details);
  }
});

router.get("/api/queues/me", requireAuth(["paciente"]), (req, res) => {
  const result = withDb((db) => {
    const row = db
      .prepare(
        `SELECT * FROM queue_entries WHERE patient_id = ? AND status IN ('aguardando','em_atendimento')
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(req.user.id);
    if (!row) return { active: false, entry: null };
    return { active: true, entry: { ...row, position: queuePosition(db, row.created_at) } };
  });
  ok(res, result);
});

router.get("/api/queues", requireAuth(STAFF), (req, res) => {
  const status = req.query.status || "aguardando";
  const items = withDb((db) => {
    recalculateQueue(db);
    return db
      .prepare(
        `SELECT q.*, p.name AS patient_name, p.document AS patient_document
         FROM queue_entries q JOIN users p ON p.id = q.patient_id
         WHERE q.status = ? ORDER BY q.priority DESC, q.created_at ASC`
      )
      .all(status);
  });
  ok(res, { items });
});

router.get("/api/reports/overview", requireAuth(STAFF), (_req, res) => {
  const data = withDb((db) => ({
    patients: db.prepare("SELECT COUNT(*) AS total FROM users WHERE role = 'paciente' AND active = 1").get().total,
    professionals: db
      .prepare("SELECT COUNT(*) AS total FROM users WHERE role IN ('medico','enfermeiro','atendente') AND active = 1")
      .get().total,
    vaccines: db.prepare("SELECT COUNT(*) AS total FROM vaccines WHERE active = 1").get().total,
    waiting_queue: db.prepare("SELECT COUNT(*) AS total FROM queue_entries WHERE status = 'aguardando'").get().total,
    appointments_today: db
      .prepare("SELECT COUNT(*) AS total FROM appointments WHERE date(scheduled_at) = date('now')")
      .get().total,
    attendances_done: db.prepare("SELECT COUNT(*) AS total FROM attendances WHERE status = 'concluido'").get().total
  }));
  ok(res, data);
});

// UBS - Unidades Básicas de Saúde
router.get("/api/ubs", (_req, res) => {
  const items = withDb((db) =>
    db.prepare("SELECT * FROM ubs WHERE available = 1 ORDER BY name").all()
  );
  ok(res, { items });
});

router.get("/api/ubs/:id", (req, res) => {
  try {
    const ubs = withDb((db) =>
      getOne(db, "SELECT * FROM ubs WHERE id = ? AND available = 1", [req.params.id], "UBS não encontrada")
    );
    ok(res, ubs);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

router.post("/api/ubs", requireAuth(["administrador"]), (req, res) => {
  const { name, address, phone, email, latitude, longitude, district, capacity } = req.body || {};
  if (!name || latitude === undefined || longitude === undefined) {
    return fail(res, 422, "Campos obrigatórios ausentes", { fields: ["name", "latitude", "longitude"] });
  }
  try {
    const ubs = withDb((db) => {
      const stamp = nowIso();
      const result = db.prepare(`
        INSERT INTO ubs (name, address, phone, email, latitude, longitude, district, capacity, available, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(
        name.trim(),
        address || null,
        phone || null,
        email || null,
        latitude,
        longitude,
        district || null,
        capacity || 100,
        stamp,
        stamp
      );
      logAction(db, req.user.id, "ubs.create", "ubs", result.lastInsertRowid, req.ip);
      return db.prepare("SELECT * FROM ubs WHERE id = ?").get(result.lastInsertRowid);
    });
    ok(res, ubs, 201);
  } catch (e) {
    if (e.code === "SQLITE_CONSTRAINT") return fail(res, 409, "UBS já cadastrada");
    fail(res, e.status || 500, e.message);
  }
});

router.patch("/api/ubs/:id", requireAuth(["administrador"]), (req, res) => {
  const { name, address, phone, email, latitude, longitude, district, capacity } = req.body || {};
  try {
    const ubs = withDb((db) => {
      const stamp = nowIso();
      const updates = [];
      const params = [];
      if (name !== undefined) { updates.push("name = ?"); params.push(name.trim()); }
      if (address !== undefined) { updates.push("address = ?"); params.push(address); }
      if (phone !== undefined) { updates.push("phone = ?"); params.push(phone); }
      if (email !== undefined) { updates.push("email = ?"); params.push(email); }
      if (latitude !== undefined) { updates.push("latitude = ?"); params.push(latitude); }
      if (longitude !== undefined) { updates.push("longitude = ?"); params.push(longitude); }
      if (district !== undefined) { updates.push("district = ?"); params.push(district); }
      if (capacity !== undefined) { updates.push("capacity = ?"); params.push(capacity); }
      updates.push("updated_at = ?");
      params.push(stamp);
      params.push(req.params.id);
      if (updates.length === 2) return getOne(db, "SELECT * FROM ubs WHERE id = ?", [req.params.id]);
      db.prepare(`UPDATE ubs SET ${updates.join(", ")} WHERE id = ?`).run(...params);
      logAction(db, req.user.id, "ubs.update", "ubs", req.params.id, req.ip);
      return getOne(db, "SELECT * FROM ubs WHERE id = ?", [req.params.id]);
    });
    ok(res, ubs);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

router.delete("/api/ubs/:id", requireAuth(["administrador"]), (req, res) => {
  try {
    withDb((db) => {
      const stamp = nowIso();
      db.prepare("UPDATE ubs SET available = 0, updated_at = ? WHERE id = ?").run(stamp, req.params.id);
      logAction(db, req.user.id, "ubs.delete", "ubs", req.params.id, req.ip);
    });
    ok(res, { success: true, message: "UBS removida com sucesso" });
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

// ===== ADMIN ENDPOINTS =====

// Admin Login
router.post("/api/auth/admin-login", (req, res) => {
  const { phone, password } = req.body || {};
  const ADMIN_PHONE = "5598984673820";
  
  if (!phone || !password) {
    return fail(res, 422, "Campos obrigatórios ausentes", { fields: ["phone", "password"] });
  }

  const normalizedPhone = normalizeDoc(phone);
  
  if (normalizedPhone !== ADMIN_PHONE) {
    return fail(res, 401, "Telefone ou senha inválida");
  }

  try {
    const data = withDb((db) => {
      const row = db
        .prepare(
          `SELECT * FROM users WHERE role = 'administrador' AND active = 1
           AND (document = ? OR REPLACE(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '(', ''), ')', '') = ?)`
        )
        .get(normalizedPhone, normalizedPhone);

      if (!row || !verifyPassword(password, row.password_hash)) {
        throw Object.assign(new Error("Telefone ou senha inválida"), { status: 401 });
      }

      const phone = row.phone ? normalizeDoc(row.phone) : normalizedPhone;
      issueVerificationCode(db, row.id, phone, req.ip);
      return { requiresVerification: true, user: publicUser(row), phone_masked: maskPhone(phone) };
    });
    ok(res, data);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

// Admin Verify Code
router.post("/api/auth/admin-verify-code", (req, res) => {
  const { user_id, code } = req.body || {};
  if (!user_id || !code) {
    return fail(res, 422, "Campos obrigatórios ausentes", { fields: ["user_id", "code"] });
  }

  try {
    const data = withDb((db) => {
      const verification = db.prepare(
        "SELECT * FROM verification_codes WHERE user_id = ? AND verified = 0 AND datetime(expires_at) > datetime('now') ORDER BY created_at DESC LIMIT 1"
      ).get(user_id);

      if (!verification) {
        throw Object.assign(new Error("Código expirado ou não encontrado"), { status: 401 });
      }

      if (verification.attempts >= 3) {
        throw Object.assign(new Error("Muitas tentativas. Código invalidado."), { status: 429 });
      }

      if (verification.code !== code) {
        db.prepare("UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ?").run(verification.id);
        throw Object.assign(new Error("Código incorreto"), { status: 401 });
      }

      const stamp = nowIso();
      db.prepare("UPDATE verification_codes SET verified = 1, verified_at = ? WHERE id = ?").run(stamp, verification.id);

      const user = publicUser(db.prepare("SELECT * FROM users WHERE id = ? AND active = 1").get(user_id));
      logAction(db, user_id, "auth.admin_verify_code", "users", user_id, req.ip);

      return { token: createToken(user), user };
    });
    ok(res, data);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

// Admin Resend Code
router.post("/api/auth/admin-resend-code", (req, res) => {
  const { user_id } = req.body || {};
  if (!user_id) return fail(res, 422, "user_id obrigatório");

  try {
    const result = withDb((db) => {
      const verification = db.prepare(
        "SELECT * FROM verification_codes WHERE user_id = ? AND verified = 0 ORDER BY created_at DESC LIMIT 1"
      ).get(user_id);

      if (!verification) {
        throw Object.assign(new Error("Nenhuma verificação ativa"), { status: 404 });
      }

      if (new Date(verification.expires_at) < new Date()) {
        throw Object.assign(new Error("Código expirado, faça login novamente"), { status: 410 });
      }

      sendSMS(verification.phone, verification.code);
      return { success: true, message: "Código reenviado" };
    });
    ok(res, result);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

// Register Staff (Pending Verification)
router.post("/api/admin/register-staff", requireAuth(["administrador"]), (req, res) => {
  const { name, document, email, phone, birth_date, role, specialty, council_number } = req.body || {};

  if (!name || !document || !email || !phone || !birth_date || !role) {
    return fail(res, 422, "Campos obrigatórios ausentes", { 
      fields: ["name", "document", "email", "phone", "birth_date", "role"] 
    });
  }

  const doc = normalizeDoc(document);
  const phon = normalizeDoc(phone);

  // Validate age
  const birthDate = new Date(birth_date);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  if (age < 18) {
    return fail(res, 422, "Funcionário deve ter no mínimo 18 anos");
  }

  if (!["medico", "enfermeiro", "atendente"].includes(role)) {
    return fail(res, 422, "Cargo inválido");
  }

  try {
    const result = withDb((db) => {
      const existingUser = db.prepare("SELECT id FROM users WHERE document = ?").get(doc);
      if (existingUser) {
        throw Object.assign(new Error("CPF já cadastrado no sistema"), { status: 409 });
      }

      const tempPassword = Math.random().toString(36).slice(2, 10).toUpperCase();
      const stamp = nowIso();
      const position =
        role === "medico" ? "Médico" : role === "enfermeiro" ? "Enfermeiro" : "Atendente";

      const userResult = db
        .prepare(
          `INSERT INTO users
           (role, name, document, email, phone, birth_date, specialty, council_number, position, password_hash, available, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`
        )
        .run(
          role,
          name.trim(),
          doc,
          email.trim(),
          phon,
          birth_date,
          specialty || null,
          council_number || null,
          position,
          hashPassword(tempPassword),
          stamp,
          stamp
        );

      sendSMS(
        phon,
        `Conecta&Saúde: conta criada. CPF ${doc}. Senha inicial: ${tempPassword}. Altere no primeiro acesso.`
      );
      logAction(db, req.user.id, "admin.register_staff", "users", userResult.lastInsertRowid, req.ip);

      return {
        user: publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(userResult.lastInsertRowid)),
        temporary_password: tempPassword,
        message: `Credenciais enviadas por SMS de ${COMPANY_PHONE} para ${maskPhone(phon)}`
      };
    });
    ok(res, result, 201);
  } catch (e) {
    if (e.code === "SQLITE_CONSTRAINT") return fail(res, 409, "Email ou documento já cadastrado");
    fail(res, e.status || 500, e.message);
  }
});

// Listar funcionários cadastrados
router.get("/api/admin/staff", requireAuth(["administrador"]), (req, res) => {
  try {
    const staff = withDb((db) =>
      db
        .prepare(
          `SELECT id, role, name, document, email, phone, birth_date, specialty, council_number, position, available, active, created_at
           FROM users WHERE role IN ('medico','enfermeiro','atendente') AND active = 1 ORDER BY created_at DESC`
        )
        .all()
    );
    ok(res, { staff, total: staff.length });
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

// Detalhes do funcionário
router.get("/api/admin/staff/:id", requireAuth(["administrador"]), (req, res) => {
  try {
    const staff = withDb((db) =>
      getOne(
        db,
        `SELECT id, role, name, document, email, phone, birth_date, specialty, council_number, position, available, active, created_at
         FROM users WHERE id = ? AND role IN ('medico','enfermeiro','atendente')`,
        [req.params.id],
        "Funcionário não encontrado"
      )
    );
    ok(res, { staff });
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

// Verify Staff Code (Admin receives this)
router.post("/api/admin/verify-staff/:id", requireAuth(["administrador"]), (req, res) => {
  const { code } = req.body || {};
  if (!code) {
    return fail(res, 422, "Código obrigatório");
  }

  try {
    const result = withDb((db) => {
      const staff = db.prepare("SELECT * FROM staff_pending WHERE id = ?").get(req.params.id);
      
      if (!staff) {
        throw Object.assign(new Error("Funcionário não encontrado"), { status: 404 });
      }

      if (staff.verified) {
        throw Object.assign(new Error("Funcionário já verificado"), { status: 409 });
      }

      if (staff.verification_attempts >= 3) {
        throw Object.assign(new Error("Muitas tentativas. Tente novamente mais tarde."), { status: 429 });
      }

      if (new Date(staff.verification_expires_at) < new Date()) {
        throw Object.assign(new Error("Código expirado"), { status: 410 });
      }

      if (staff.verification_code !== code) {
        db.prepare("UPDATE staff_pending SET verification_attempts = verification_attempts + 1 WHERE id = ?").run(req.params.id);
        throw Object.assign(new Error("Código incorreto"), { status: 401 });
      }

      const stamp = nowIso();
      db.prepare("UPDATE staff_pending SET verified = 1, admin_verified_at = ? WHERE id = ?").run(stamp, req.params.id);
      logAction(db, req.user.id, "admin.verify_staff", "staff_pending", req.params.id, req.ip);

      return { success: true, message: "Funcionário verificado com sucesso" };
    });
    ok(res, result);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

// Activate Staff (Create user account)
router.post("/api/admin/staff/:id/activate", requireAuth(["administrador"]), (req, res) => {
  try {
    const result = withDb((db) => {
      const staff = db.prepare("SELECT * FROM staff_pending WHERE id = ?").get(req.params.id);
      
      if (!staff) {
        throw Object.assign(new Error("Funcionário não encontrado"), { status: 404 });
      }

      if (!staff.verified) {
        throw Object.assign(new Error("Funcionário ainda não foi verificado"), { status: 422 });
      }

      // Check if user already exists
      const existing = db.prepare("SELECT id FROM users WHERE document = ?").get(staff.document);
      if (existing) {
        throw Object.assign(new Error("Usuário já cadastrado"), { status: 409 });
      }

      // Generate temporary password
      const tempPassword = Math.random().toString(36).substring(2, 10).toUpperCase();
      const stamp = nowIso();

      const userResult = db.prepare(`
        INSERT INTO users 
        (role, name, document, email, phone, birth_date, specialty, council_number, position, password_hash, available, active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
      `).run(
        staff.role,
        staff.name,
        staff.document,
        staff.email,
        staff.phone,
        staff.birth_date,
        staff.specialty || null,
        staff.council_number || null,
        staff.role.charAt(0).toUpperCase() + staff.role.slice(1),
        hashPassword(tempPassword),
        stamp,
        stamp
      );

      logAction(db, req.user.id, "admin.activate_staff", "users", userResult.lastInsertRowid, req.ip);

      return { 
        success: true, 
        message: "Conta criada com sucesso",
        user_id: userResult.lastInsertRowid,
        password: tempPassword,
        username: staff.document
      };
    });
    ok(res, result);
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

// Delete Pending Staff
router.delete("/api/admin/staff/:id", requireAuth(["administrador"]), (req, res) => {
  try {
    withDb((db) => {
      db.prepare("DELETE FROM staff_pending WHERE id = ? AND verified = 0").run(req.params.id);
      logAction(db, req.user.id, "admin.delete_staff", "staff_pending", req.params.id, req.ip);
    });
    ok(res, { success: true, message: "Removido com sucesso" });
  } catch (e) {
    fail(res, e.status || 500, e.message);
  }
});

export default router;
