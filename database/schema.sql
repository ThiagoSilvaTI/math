CREATE TABLE IF NOT EXISTS permissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role TEXT NOT NULL,
  permission_id INTEGER NOT NULL,
  PRIMARY KEY (role, permission_id),
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL CHECK(role IN ('administrador','medico','enfermeiro','atendente','paciente')),
  name TEXT NOT NULL,
  document TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  phone TEXT,
  birth_date TEXT,
  address TEXT,
  specialty TEXT,
  council_number TEXT,
  position TEXT,
  password_hash TEXT NOT NULL,
  available INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vaccines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  manufacturer TEXT,
  lot TEXT,
  expiration_date TEXT,
  minimum_stock INTEGER NOT NULL DEFAULT 0 CHECK(minimum_stock >= 0),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vaccine_stock (
  vaccine_id INTEGER PRIMARY KEY,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0),
  updated_at TEXT NOT NULL,
  FOREIGN KEY (vaccine_id) REFERENCES vaccines(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vaccine_id INTEGER NOT NULL,
  movement_type TEXT NOT NULL CHECK(movement_type IN ('entrada','saida','perda','ajuste')),
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  previous_quantity INTEGER NOT NULL CHECK(previous_quantity >= 0),
  resulting_quantity INTEGER NOT NULL CHECK(resulting_quantity >= 0),
  reason TEXT,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (vaccine_id) REFERENCES vaccines(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS queue_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  service_type TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0 CHECK(priority IN (0,1)),
  status TEXT NOT NULL CHECK(status IN ('aguardando','em_atendimento','concluido','cancelado')),
  ticket TEXT NOT NULL UNIQUE,
  estimated_wait_minutes INTEGER NOT NULL DEFAULT 0,
  average_service_minutes INTEGER NOT NULL DEFAULT 20 CHECK(average_service_minutes > 0),
  started_at TEXT,
  finished_at TEXT,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  professional_id INTEGER,
  scheduled_at TEXT NOT NULL,
  service_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('agendado','confirmado','cancelado','concluido')),
  notes TEXT,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (professional_id) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS attendances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  professional_id INTEGER,
  queue_entry_id INTEGER,
  appointment_id INTEGER,
  service_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('aberto','em_andamento','concluido','cancelado')),
  clinical_notes TEXT,
  diagnosis TEXT,
  procedures TEXT,
  observations TEXT,
  started_at TEXT,
  finished_at TEXT,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (professional_id) REFERENCES users(id),
  FOREIGN KEY (queue_entry_id) REFERENCES queue_entries(id),
  FOREIGN KEY (appointment_id) REFERENCES appointments(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS consultations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attendance_id INTEGER NOT NULL,
  patient_id INTEGER NOT NULL,
  professional_id INTEGER NOT NULL,
  clinical_notes TEXT,
  diagnosis TEXT,
  procedures TEXT,
  observations TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (attendance_id) REFERENCES attendances(id) ON DELETE CASCADE,
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (professional_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS vaccination_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  vaccine_id INTEGER NOT NULL,
  dose TEXT,
  professional_id INTEGER NOT NULL,
  stock_movement_id INTEGER,
  applied_at TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (vaccine_id) REFERENCES vaccines(id),
  FOREIGN KEY (professional_id) REFERENCES users(id),
  FOREIGN KEY (stock_movement_id) REFERENCES stock_movements(id)
);

CREATE TABLE IF NOT EXISTS system_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id INTEGER,
  ip TEXT,
  details TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS ubs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  address TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  district TEXT,
  city TEXT NOT NULL DEFAULT 'Santa Inês',
  state TEXT NOT NULL DEFAULT 'MA',
  capacity INTEGER DEFAULT 100,
  available INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS verification_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  code TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  verified_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS staff_pending (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  document TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('medico','enfermeiro','atendente')),
  specialty TEXT,
  council_number TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  verification_code TEXT,
  verification_attempts INTEGER NOT NULL DEFAULT 0,
  verification_expires_at TEXT,
  admin_verified_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
