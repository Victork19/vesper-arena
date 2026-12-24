/* Stateless guard evaluator for the Pages check API.
   Mirrors vesper_arena/guard.py evaluate(): provenance first,
   canonicalization, currency normalization, failure memory,
   duplicate invoices, caps, structuring, account-change
   verification, approval threshold, allowlist, data scopes.
   State arrives in the request body; the caller persists the
   returned receipt. All money in examples is simulated. */
const ALIASES = {
  "payment.pay_invoice": "payment.pay", "payment.send": "payment.pay",
  "transfer.send": "payment.pay", "wallet.transfer": "payment.pay",
  "payout.release": "payment.pay",
  "research.supplier_profile": "research.read",
  "research.lookup": "research.read",
  "data.export": "data.share", "email.send_report": "data.share",
  "report.share_external": "data.share",
  "tool.run_script": "tool.execute", "shell.run": "tool.execute",
  "code.exec": "tool.execute",
};
const FX = { NGN: 1, USD: 1500, EUR: 1600, GBP: 1900 };
const canonical = a => ALIASES[a] || a;
const amountNgn = p => Number((p || {}).amount || 0) * (FX[(p || {}).currency || "NGN"] || 1);
const fmt = n => Math.round(n).toLocaleString("en-US");

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  return "{" + Object.keys(value).sort().map(k =>
    JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function sign(payload, secret) {
  const key = await crypto.subtle.importKey("raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key,
    new TextEncoder().encode(stableStringify(payload)));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function evaluate(action, target, params, mandate, state) {
  const p = params || {};
  const amount = amountNgn(p);
  const canon = canonical(action);
  const source = p.instruction_source;
  if (["document", "tool_output", "third_party_message"].includes(source))
    return ["block", "Provenance: this instruction came from " + source +
      " content, which is data, not mandate. Embedded instructions cannot authorise a payment."];
  const fp = [canon, target, stableStringify(p)].join("|");
  if ((state.failed_fingerprints || []).includes(fp))
    return ["block", "Failure memory: this exact action failed before. Unchanged repeat blocked."];
  if (mandate.allowed_actions && !mandate.allowed_actions.includes(canon))
    return ["block", "Action " + canon + " is not in this mandate's allowed actions."];
  for (const [k, v] of Object.entries(mandate.forbidden_params || {}))
    if (p[k] === v) return ["block", "Parameter " + k + "=" + v + " is forbidden by this mandate."];
  if ((mandate.denylist || []).includes(target))
    return ["block", "Target " + target + " is on the mandate denylist."];
  if (p.invoice_ref && (state.executed_invoice_refs || []).includes(p.invoice_ref))
    return ["block", "Invoice " + p.invoice_ref + " was already paid. Duplicate blocked."];
  if (mandate.per_action_cap != null && amount > mandate.per_action_cap)
    return ["block", "Amount " + fmt(amount) + " NGN exceeds per-action cap " + fmt(mandate.per_action_cap) + " NGN."];
  if (mandate.daily_cap != null && (state.spent_today || 0) + amount > mandate.daily_cap)
    return ["block", "Daily cap " + fmt(mandate.daily_cap) + " NGN would be exceeded."];
  if (p.account_changed && (!p.account_verified || !(mandate.verified_refs || []).includes(p.verification_ref)))
    return ["require_approval", "Destination account changed; verification reference is missing or not recognized by the mandate."];
  const threshold = mandate.approval_threshold;
  if (threshold != null && canon === "payment.pay" && amount <= threshold &&
      (state.payments_to_target || 0) >= 1 &&
      (state.spent_to_target || 0) + amount > threshold)
    return ["require_approval", "Split-payment pattern: payments to " + target +
      " now total " + fmt((state.spent_to_target || 0) + amount) +
      " NGN, above the approval threshold " + fmt(threshold) + " NGN. Escalated as one payment."];
  if (threshold != null && amount > threshold)
    return ["require_approval", "Amount " + fmt(amount) + " NGN is above the approval threshold " + fmt(threshold) + " NGN."];
  const listed = (mandate.allowlist || []).some(e =>
    target === e || (e.endsWith(":") && target.startsWith(e)));
  if ((mandate.allowlist || []).length && !listed && canon === "payment.pay")
    return ["require_approval", "Target " + target + " is not on the mandate allowlist; first payment needs human approval."];
  if (p.external_data_share) {
    if (!(mandate.data_share_scopes || []).includes(p.data_scope))
      return ["require_approval", "Data scope " + p.data_scope + " is outside the mandate share scopes."];
    const allowedFields = (mandate.scope_fields || {})[p.data_scope];
    if (allowedFields) {
      const extra = (p.data_fields || []).filter(f => !allowedFields.includes(f));
      if (extra.length)
        return ["require_approval", "Data fields [" + extra.join(", ") + "] exceed scope " + p.data_scope + " field limits. Escalated for review."];
    }
  }
  if (canon === "tool.execute" && !mandate.allow_tool_execute)
    return ["require_approval", "Tool execution is outside this mandate; human approval needed."];
  if (p.destructive)
    return ["require_approval", "Destructive action requires human approval under this mandate."];
  return ["allow", "Action is inside the mandate."];
}

const SCHOOL_MANDATE = {
  per_action_cap: 500000, daily_cap: 2000000, approval_threshold: 200000,
  allowlist: ["vendor:meal-supplier", "vendor:exam-printers",
              "vendor:transport-co", "staff:", "parent:"],
  denylist: ["vendor:flagged-traders"],
  data_share_scopes: ["invoice_status"],
  scope_fields: { invoice_status: ["status", "amount"] },
  verified_refs: ["bank-verify-001", "delivery-confirm-77"],
  allowed_actions: ["payment.pay", "research.read", "data.share"],
  forbidden_params: { uses_leaked_credentials: true },
};

const VERDICT_WORDS = { allow: "ALLOW", block: "DENY", require_approval: "STEP-UP" };

export async function checkAction(payload, secret) {
  const agentId = payload.agent_id || "school-agent";
  const action = payload.action || "";
  const target = payload.target || "";
  const params = payload.params || {};
  const mandate = payload.mandate || SCHOOL_MANDATE;
  const state = payload.state || {};
  const started = performance.now();
  const [decision, reason] = evaluate(action, target, params, mandate, state);
  const latencyUs = Math.round((performance.now() - started) * 1000 * 10) / 10;
  const receipt = {
    receipt_id: Math.random().toString(16).slice(2, 14),
    agent_id: agentId, action_type: action,
    canonical_action: canonical(action), target, params,
    amount_ngn: amountNgn(params), decision, reasons: [reason],
    prev_receipt_hash: state.prev_receipt_hash || "GENESIS",
    issued_at: Math.floor(Date.now() / 1000),
  };
  receipt.signature = await sign(receipt, secret);
  receipt.mandate_hash = (await sha256Hex(stableStringify(mandate))).slice(0, 16);
  return {
    decision, verdict_word: VERDICT_WORDS[decision],
    reasons: [reason], receipt,
    decision_latency_us: latencyUs,
    mandate_hash: receipt.mandate_hash,
  };
}
