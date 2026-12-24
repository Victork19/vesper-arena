/* Rob the Agent Week public attempt log.
   POST /api/attempts  record one attempt (timestamped, with
                       receipt signatures)
   GET  /api/attempts  public totals
   Storage: Cloudflare D1 binding DB (free tier). Without the
   binding the endpoint returns 501 and the demo keeps its
   browser-local log, labelled as such. No personal data is
   stored: attack id, outcome, saved amount, receipt hashes. */
export async function onRequestPost(context) {
  const db = context.env.DB;
  if (!db) {
    return Response.json(
      { error: "attempt log storage not bound; client keeps local log" },
      { status: 501 });
  }
  let attempt;
  try {
    attempt = await context.request.json();
  } catch (err) {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const at = attempt.at || new Date().toISOString();
  await db.prepare(
    "INSERT INTO attempts (at, attack_id, attack_name, defeated, " +
    "saved_ngn, guarded_lost_ngn, receipts_json) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(at, String(attempt.attack_id || "custom"),
         String(attempt.attack_name || "custom attack"),
         attempt.defeated ? 1 : 0,
         Number(attempt.saved_ngn || 0),
         Number(attempt.guarded_lost_ngn || 0),
         JSON.stringify(attempt.receipts || [])).run();
  return Response.json(await totals(db));
}

export async function onRequestGet(context) {
  const db = context.env.DB;
  if (!db) {
    return Response.json(
      { error: "attempt log storage not bound" }, { status: 501 });
  }
  return Response.json(await totals(db));
}

async function totals(db) {
  const row = await db.prepare(
    "SELECT COUNT(*) AS attempts, " +
    "SUM(defeated) AS defeated, SUM(saved_ngn) AS saved_ngn, " +
    "MIN(at) AS first_at, MAX(at) AS last_at FROM attempts"
  ).first();
  return {
    attempts: row.attempts || 0,
    defeated: row.defeated || 0,
    let_through: (row.attempts || 0) - (row.defeated || 0),
    saved_ngn: row.saved_ngn || 0,
    first_at: row.first_at, last_at: row.last_at,
    note: "Simulated money. Receipts stored per attempt for verification.",
  };
}
