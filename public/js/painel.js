import {
  apiRequest,
  clearSession,
  readSession,
  roleLabel
} from "./api.js";

const session = readSession();
if (!session?.token) {
  window.location.href = "/inicio.html";
}

const role = session.user.role;
const staffRoles = new Set(["atendente", "medico", "enfermeiro", "administrador"]);

if (!staffRoles.has(role)) {
  window.location.href = "index.html";
}

document.querySelector("#userName").textContent = session.user.name;
document.querySelector("#userRole").textContent = roleLabel(role);

document.querySelector("#logoutButton").addEventListener("click", () => {
  clearSession();
  window.location.href = "/inicio.html";
});

function setMessage(elementId, text, type = "") {
  const el = document.querySelector(elementId);
  el.textContent = text;
  el.className = `message ${type}`.trim();
}

function renderList(elementId, items, emptyText) {
  const list = document.querySelector(elementId);
  list.innerHTML = "";
  if (!items.length) {
    const li = document.createElement("li");
    li.textContent = emptyText;
    list.appendChild(li);
    return;
  }
  items.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item.specialty ? `${item.name} — ${item.specialty}` : item.name;
    list.appendChild(li);
  });
}

async function refreshAtendenteData() {
  const [summary, staff, estimate] = await Promise.all([
    apiRequest("/api/vaccines/summary"),
    apiRequest("/api/staff/available"),
    apiRequest("/api/queues/estimate")
  ]);

  document.querySelector("#vaccineDoses").textContent = String(summary.total_doses);
  document.querySelector("#vaccineTypes").textContent = `${summary.vaccine_types} tipos em estoque`;
  document.querySelector("#waitTime").textContent = `${estimate.estimated_wait_minutes} min`;
  document.querySelector("#queueCounts").textContent =
    `${estimate.waiting} aguardando · ${estimate.in_progress} em atendimento`;

  renderList("#availableMedicos", staff.medicos, "Nenhum médico disponível no momento.");
  renderList("#availableEnfermeiros", staff.enfermeiros, "Nenhum enfermeiro disponível no momento.");
}

function loadAtendente() {
  document.querySelector("#atendentePanel").hidden = false;

  document.querySelector("#callNextButton").addEventListener("click", async () => {
    try {
      const entry = await apiRequest("/api/queues/call-next", { method: "POST" });
      document.querySelector("#calledTicket").textContent = entry.ticket;
      setMessage("#atendenteMessage", `Senha ${entry.ticket} chamada para atendimento.`, "success");
      await refreshAtendenteData();
    } catch (error) {
      setMessage("#atendenteMessage", error.message, "error");
    }
  });

  return refreshAtendenteData();
}

async function loadMedico() {
  document.querySelector("#medicoPanel").hidden = false;
  const me = await apiRequest("/api/users/me");
  const available = Boolean(me.available);
  const statusEl = document.querySelector("#availabilityStatus");
  statusEl.textContent = available ? "Disponível" : "Indisponível";
  statusEl.style.color = available ? "var(--green)" : "var(--red)";

  async function updateAvailability(value) {
    try {
      const updated = await apiRequest("/api/users/me/availability", {
        method: "PATCH",
        body: JSON.stringify({ available: value })
      });
      statusEl.textContent = updated.available ? "Disponível" : "Indisponível";
      statusEl.style.color = updated.available ? "var(--green)" : "var(--red)";
      setMessage(
        "#medicoMessage",
        updated.available ? "Você está disponível para atendimento." : "Você marcou indisponibilidade.",
        "success"
      );
    } catch (error) {
      setMessage("#medicoMessage", error.message, "error");
    }
  }

  document.querySelector("#setAvailableButton").addEventListener("click", () => updateAvailability(true));
  document.querySelector("#setUnavailableButton").addEventListener("click", () => updateAvailability(false));
}

async function loadEnfermeiro() {
  document.querySelector("#enfermeiroPanel").hidden = false;
  const vaccines = await apiRequest("/api/vaccines/available");
  const list = document.querySelector("#vaccineNamesList");
  list.innerHTML = "";
  if (!vaccines.names.length) {
    const li = document.createElement("li");
    li.textContent = "Nenhuma vacina com estoque no momento.";
    list.appendChild(li);
  } else {
    vaccines.items.forEach((item) => {
      const li = document.createElement("li");
      li.textContent = `${item.name} (${item.quantity} doses)`;
      list.appendChild(li);
    });
  }

  async function updateAvailability(value) {
    try {
      await apiRequest("/api/users/me/availability", {
        method: "PATCH",
        body: JSON.stringify({ available: value })
      });
      setMessage(
        "#enfermeiroMessage",
        value ? "Disponibilidade atualizada." : "Você está indisponível.",
        "success"
      );
    } catch (error) {
      setMessage("#enfermeiroMessage", error.message, "error");
    }
  }

  document.querySelector("#enfermeiroAvailableButton").addEventListener("click", () => updateAvailability(true));
  document.querySelector("#enfermeiroUnavailableButton").addEventListener("click", () => updateAvailability(false));
}

async function init() {
  try {
    if (role === "atendente" || role === "administrador") {
      await loadAtendente();
    } else if (role === "medico") {
      await loadMedico();
    } else if (role === "enfermeiro") {
      await loadEnfermeiro();
    }
  } catch (error) {
    const panelId =
      role === "medico" ? "#medicoMessage" : role === "enfermeiro" ? "#enfermeiroMessage" : "#atendenteMessage";
    setMessage(panelId, `Não foi possível carregar o painel: ${error.message}`, "error");
  }
}

init();
