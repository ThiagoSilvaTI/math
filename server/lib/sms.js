// Utilidades para SMS e verificação (Conecta&Saúde — Santa Inês MA)

export const COMPANY_PHONE = process.env.SAUDE_COMPANY_PHONE || "5598984673820";

export function generateVerificationCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function getExpiryTime() {
  const now = new Date();
  now.setMinutes(now.getMinutes() + 15);
  return now.toISOString();
}

export function formatPhone(phone) {
  if (!phone) return "";
  const digits = String(phone).replace(/\D/g, "");
  if (digits.length >= 12 && digits.startsWith("55")) return digits;
  if (digits.length === 11) return `55${digits}`;
  if (digits.length === 10) return `55${digits}`;
  return digits;
}

export function maskPhone(phone) {
  const digits = formatPhone(phone);
  if (digits.length < 8) return "***";
  return `(${digits.slice(2, 4)}) *****-${digits.slice(-4)}`;
}

/** Simula envio da empresa (número admin) para o telefone do funcionário. */
export function sendSMS(phoneNumber, code) {
  const to = formatPhone(phoneNumber);
  const body = `Conecta&Saúde: seu código de verificação é ${code}. Válido por 15 minutos.`;
  console.log(`📱 SMS de ${COMPANY_PHONE} → ${to}: ${body}`);
  return true;
}

export function sendVerificationToStaff(phoneNumber, code) {
  return sendSMS(phoneNumber, code);
}
