import { apiRequest, clearSession, readSession, login, redirectForRole } from "./api.js";

const session = readSession();
if (!session?.token) {
  window.location.href = "/inicio.html";
}

if (session.user.role !== "paciente") {
  redirectForRole(session.user.role);
}

window.conectaSession = session;

async function fetchMyTicket() {
  return apiRequest("/api/queues/me");
}

async function requestTicket(serviceType) {
  return apiRequest("/api/queues/me", {
    method: "POST",
    body: JSON.stringify({ service_type: serviceType })
  });
}

async function fetchWaitEstimate() {
  return apiRequest("/api/queues/estimate");
}

window.conectaApi = {
  apiRequest,
  clearSession,
  readSession,
  login,
  fetchMyTicket,
  requestTicket,
  fetchWaitEstimate
};
