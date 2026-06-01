import crypto from "crypto";

const SECRET = process.env.SAUDE_SECRET || "troque-este-segredo-em-producao";
const TOKEN_TTL = Number(process.env.SAUDE_TOKEN_TTL || 28800);

function b64urlEncode(buffer) {
  return Buffer.from(buffer)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function b64urlDecode(value) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/") + padding, "base64");
}

function sign(data) {
  return b64urlEncode(crypto.createHmac("sha256", SECRET).update(data).digest());
}

export function createToken(user) {
  const payload = {
    sub: user.id,
    role: user.role,
    name: user.name,
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL
  };
  const encoded = b64urlEncode(Buffer.from(JSON.stringify(payload)));
  return `${encoded}.${sign(encoded)}`;
}

export function parseToken(token) {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature || signature !== sign(encoded)) {
    throw Object.assign(new Error("Token inválido"), { status: 401 });
  }
  const payload = JSON.parse(b64urlDecode(encoded).toString("utf8"));
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    throw Object.assign(new Error("Token expirado"), { status: 401 });
  }
  return payload;
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const digest = crypto.pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return `${salt}$${digest}`;
}

export function verifyPassword(password, stored) {
  try {
    const [salt, digest] = stored.split("$");
    const expected = hashPassword(password, salt).split("$")[1];
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(digest));
  } catch {
    return false;
  }
}
