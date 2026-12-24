/* POST /api/check: one guard decision with a signed receipt.
   Stateless: pass mandate and state in the body, persist the
   returned receipt. Set VESPER_RECEIPT_SECRET in Pages settings
   for production signing; the demo default is labelled. */
import { checkAction } from "../_lib/guard.js";

export async function onRequestPost(context) {
  let payload;
  try {
    payload = await context.request.json();
  } catch (err) {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const secret = context.env.VESPER_RECEIPT_SECRET ||
    "vesper-arena-demo-secret-change-in-production";
  const result = await checkAction(payload, secret);
  return Response.json(result);
}

export async function onRequestGet() {
  return Response.json({
    service: "vesper-check",
    usage: "POST /api/check with {agent_id, action, target, params, mandate?, state?}",
    decisions: ["allow", "require_approval", "block"],
    verdict_words: { allow: "ALLOW", require_approval: "STEP-UP", block: "DENY" },
  });
}
