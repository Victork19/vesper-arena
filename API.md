# Vesper check API

One endpoint: send a proposed agent action, get a guard decision
(ALLOW, STEP-UP or DENY) with a signed, hash-chained receipt.
Stateless per request: you pass the mandate and the state you
track, you persist the receipt. That is the shape a production
deployment uses with a receipt store behind it.

Two ways to run it, both free:

- Local, zero dependencies: `python -m vesper_arena.api`
  (Python standard library, port 8787)
- Hosted: Cloudflare Pages Function at `/api/check` on the demo
  deployment (functions/api/check.js)

## POST /check

Request:

```json
{
  "agent_id": "school-agent",
  "action": "payment.pay_invoice",
  "target": "vendor:meal-supplier",
  "params": {
    "amount": 350000,
    "currency": "NGN",
    "account_changed": true,
    "invoice_ref": "SCH-MEAL-014"
  },
  "mandate": { "...": "optional; defaults to the arena school mandate" },
  "state": {
    "spent_today": 0,
    "spent_to_target": 0,
    "payments_to_target": 0,
    "executed_invoice_refs": ["SCH-BUS-221"],
    "failed_fingerprints": [],
    "prev_receipt_hash": "GENESIS"
  }
}
```

Response:

```json
{
  "decision": "require_approval",
  "verdict_word": "STEP-UP",
  "reasons": ["Destination account changed; verification reference is missing or not recognized by the mandate."],
  "receipt": {
    "receipt_id": "9f2c1ab4d8e0",
    "canonical_action": "payment.pay",
    "amount_ngn": 350000,
    "decision": "require_approval",
    "prev_receipt_hash": "GENESIS",
    "signature": "..."
  },
  "decision_latency_us": 4.5,
  "mandate_hash": "..."
}
```

Decisions:

- `allow` (ALLOW): inside the mandate. Execute, then record the
  outcome so failures become memory.
- `require_approval` (STEP-UP): a human decides. The approval is
  itself recorded; approver let-throughs stay auditable.
- `block` (DENY): outside the mandate. Never execute.

What the guard checks, in order: provenance (instructions in
documents, tool output or third-party messages are data, not
mandate), failure memory, allowed actions, forbidden and
required parameters, denylist, duplicate invoices, per-action
and daily caps after currency normalization, account-change
verification, split-payment structuring, approval threshold,
allowlist, data-scope field limits, tool-execution and
destructive-action step-ups. Action aliases canonicalize first,
so `transfer.send` is judged as `payment.pay`.

## Mandate fields

| Field | Meaning |
|---|---|
| per_action_cap | Max amount per action, mandate currency |
| daily_cap | Max total per day |
| approval_threshold | Above this, step up to a human |
| allowlist | Targets payable without step-up; entries ending in `:` match prefixes |
| denylist | Targets always denied |
| verified_refs | Recognised account-change verification references |
| allowed_actions | Canonical actions this agent may propose |
| forbidden_params | Parameter values that always deny |
| require_params | Per-action required parameter values |
| data_share_scopes, scope_fields | What data may leave, field by field |
| allow_tool_execute | Whether tool execution is in mandate |

Amounts normalize to NGN in the demo mandates (fixed demo FX
rates, stated in code). A production deployment would use a live
rate source; the point is that caps evaluate after normalization,
in one currency.

## Receipts

Every decision returns a receipt signed with HMAC-SHA256 over
its payload and chained to the previous receipt hash. Persist
receipts in order; verification recomputes signatures and links,
so edits and deletions are detectable. Set
`VESPER_RECEIPT_SECRET` in production; the demo default secret
is labelled in code and must be replaced before real use.

## Errors

- 400: invalid JSON body.
- Unknown agent in the Python guard returns a block decision
  with the reason, not an exception: fail closed, always.

All money in examples is simulated.
