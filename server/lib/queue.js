export function makeTicket(db, serviceType) {
  const prefix = (serviceType || "A").replace(/[^a-z]/gi, "").toUpperCase().slice(0, 1) || "A";
  const row = db
    .prepare("SELECT COUNT(*) AS total FROM queue_entries WHERE date(created_at) = date('now')")
    .get();
  return `${prefix}-${String(row.total + 1).padStart(3, "0")}`;
}

export function recalculateQueue(db) {
  const waiting = db
    .prepare(
      `SELECT id, average_service_minutes FROM queue_entries
       WHERE status = 'aguardando' ORDER BY priority DESC, created_at ASC`
    )
    .all();
  const inProgress = db
    .prepare("SELECT COUNT(*) AS total FROM queue_entries WHERE status = 'em_atendimento'")
    .get().total;
  const stamp = new Date().toISOString();
  const update = db.prepare(
    "UPDATE queue_entries SET estimated_wait_minutes = ?, updated_at = ? WHERE id = ?"
  );
  waiting.forEach((row, index) => {
    const avg = row.average_service_minutes || 20;
    update.run((index + inProgress) * avg, stamp, row.id);
  });
}

export function queuePosition(db, createdAt) {
  return db
    .prepare(
      "SELECT COUNT(*) AS total FROM queue_entries WHERE status = 'aguardando' AND created_at <= ?"
    )
    .get(createdAt).total;
}
