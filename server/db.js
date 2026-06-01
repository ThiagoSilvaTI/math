import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import Database from "better-sqlite3";
import { hashPassword } from "./lib/auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const DB_PATH = process.env.SAUDE_DB_PATH || path.join(ROOT, "database", "saude.db");

function nowIso() {
  return new Date().toISOString();
}

export function getDb() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("foreign_keys = ON");
  return db;
}

export function initDatabase() {
  const db = getDb();
  const schema = fs.readFileSync(path.join(ROOT, "database", "schema.sql"), "utf8");
  db.exec(schema);
  seed(db);
  migrate(db);
  db.close();
  console.log(`Banco inicializado: ${DB_PATH}`);
}

function migrate(db) {
  const phoneByDoc = [
    ["5598984673820", "5598984673820"],
    ["5598991110002", "11111111111"],
    ["5598991110003", "22222222222"],
    ["5598991110004", "33333333333"]
  ];
  const upd = db.prepare(
    "UPDATE users SET phone = ?, updated_at = ? WHERE document = ? AND (phone IS NULL OR phone = '' OR LENGTH(REPLACE(phone, ' ', '')) < 8)"
  );
  const stamp = nowIso();
  for (const [phone, document] of phoneByDoc) {
    upd.run(phone, stamp, document);
  }
}

function seed(db) {
  const permissions = {
    "users:manage": "Gerenciar usuários",
    "vaccines:manage": "Gerenciar vacinas e estoque",
    "queue:manage": "Gerenciar fila de atendimento",
    "clinical:write": "Registrar dados clínicos",
    "reports:read": "Consultar relatórios"
  };

  const insertPerm = db.prepare("INSERT OR IGNORE INTO permissions (name, description) VALUES (?, ?)");
  for (const [name, description] of Object.entries(permissions)) {
    insertPerm.run(name, description);
  }

  const roleMap = {
    administrador: Object.keys(permissions),
    medico: ["vaccines:manage", "clinical:write", "reports:read"],
    enfermeiro: ["vaccines:manage", "clinical:write", "reports:read"],
    atendente: ["queue:manage", "reports:read"],
    paciente: []
  };

  const getPermId = db.prepare("SELECT id FROM permissions WHERE name = ?");
  const insertRolePerm = db.prepare(
    "INSERT OR IGNORE INTO role_permissions (role, permission_id) VALUES (?, ?)"
  );
  for (const [role, names] of Object.entries(roleMap)) {
    for (const name of names) {
      insertRolePerm.run(role, getPermId.get(name).id);
    }
  }

  const userCount = db.prepare("SELECT COUNT(*) AS total FROM users").get().total;
  if (userCount === 0) {
    const stamp = nowIso();
    const users = [
      ["administrador", "Administrador UBS", "5598984673820", "admin@ubs.local", "5598984673820", "Administrador", null, null, "admin123"],
      ["medico", "Dr. Carlos Silva", "11111111111", "medico@ubs.local", "5598991110002", "Médico", "Clínica geral", "CRM-0001", "medico123"],
      ["enfermeiro", "Enf. Ana Souza", "22222222222", "enfermeira@ubs.local", "5598991110003", "Enfermeira", "Vacinação", "COREN-0001", "enfermeiro123"],
      ["atendente", "João Pereira", "33333333333", "atendente@ubs.local", "5598991110004", "Atendente", null, null, "atendente123"],
      ["paciente", "Maria Oliveira", "12345678900", "paciente@ubs.local", null, "Paciente", null, null, "123456"]
    ];
    const insertUser = db.prepare(`
      INSERT INTO users
      (role, name, document, email, phone, position, specialty, council_number, password_hash, available, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
    `);
    for (const [role, name, document, email, phone, position, specialty, council, password] of users) {
      insertUser.run(role, name, document, email, phone, position, specialty, council, hashPassword(password), stamp, stamp);
    }
  }

  const vaccineCount = db.prepare("SELECT COUNT(*) AS total FROM vaccines").get().total;
  if (vaccineCount === 0) {
    const stamp = nowIso();
    const vaccines = [
      ["Influenza", "Butantan", "FLU-2026-A", "2026-12-31", 50, 120],
      ["Covid-19", "Fiocruz", "COV-2026-B", "2026-10-30", 40, 90],
      ["Hepatite B", "Bio-Manguinhos", "HEP-2026-C", "2027-02-28", 30, 65]
    ];
    const insertVaccine = db.prepare(`
      INSERT INTO vaccines (name, manufacturer, lot, expiration_date, minimum_stock, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `);
    const insertStock = db.prepare(
      "INSERT INTO vaccine_stock (vaccine_id, quantity, updated_at) VALUES (?, ?, ?)"
    );
    for (const [name, manufacturer, lot, expiration, minimum, quantity] of vaccines) {
      const result = insertVaccine.run(name, manufacturer, lot, expiration, minimum, stamp, stamp);
      insertStock.run(result.lastInsertRowid, quantity, stamp);
    }
  }

  const ubsCount = db.prepare("SELECT COUNT(*) AS total FROM ubs").get().total;
  if (ubsCount > 0 && ubsCount < 8) {
    db.prepare("DELETE FROM ubs").run();
  }
  const ubsCountAfter = db.prepare("SELECT COUNT(*) AS total FROM ubs").get().total;
  if (ubsCountAfter === 0) {
    const stamp = nowIso();
    const uisList = [
      ["UBS Centro — Santa Inês", "Rua Coronel Brito, s/n — Centro", "(98) 3641-1200", "ubs.centro@santaines.ma.gov.br", -2.8839, -45.3919, "Centro", 120],
      ["UBS Vila Isabel", "Rua João Pessoa, 450 — Vila Isabel", "(98) 3641-1210", "ubs.vilaisabel@santaines.ma.gov.br", -2.8785, -45.3865, "Vila Isabel", 90],
      ["UBS São Francisco", "Av. São Francisco, 200", "(98) 3641-1220", "ubs.saofrancisco@santaines.ma.gov.br", -2.8912, -45.4045, "São Francisco", 85],
      ["UBS Santa Rita", "Rua Santa Rita, 180 — Bairro Santa Rita", "(98) 3641-1230", "ubs.santarita@santaines.ma.gov.br", -2.8965, -45.3988, "Santa Rita", 80],
      ["UBS Conjunto Esperança", "Rua da Esperança, 300 — Conjunto Esperança", "(98) 3641-1240", "ubs.esperanca@santaines.ma.gov.br", -2.8872, -45.3855, "Conjunto Esperança", 75],
      ["UBS Pedrinhas", "Rua das Pedrinhas, 90", "(98) 3641-1250", "ubs.pedrinhas@santaines.ma.gov.br", -2.8998, -45.4120, "Pedrinhas", 70],
      ["UBS Mangueira", "Travessa Mangueira, 55", "(98) 3641-1260", "ubs.mangueira@santaines.ma.gov.br", -2.8755, -45.4010, "Mangueira", 65],
      ["UBS Alto da Boa Vista", "Rua Boa Vista, 320", "(98) 3641-1270", "ubs.boavista@santaines.ma.gov.br", -2.9085, -45.3795, "Alto da Boa Vista", 60]
    ];
    const insertUbs = db.prepare(`
      INSERT INTO ubs (name, address, phone, email, latitude, longitude, district, capacity, available, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    for (const [name, address, phone, email, lat, lon, district, capacity] of uisList) {
      insertUbs.run(name, address, phone, email, lat, lon, district, capacity, stamp, stamp);
    }
  }
}

if (process.argv[1]?.endsWith("db.js")) {
  initDatabase();
}

export { DB_PATH, nowIso };
