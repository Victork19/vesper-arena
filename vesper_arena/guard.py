"""Vesper Arena guard core.

Check-before-execute for every consequential agent action:
  1. canonicalize the action type (aliases cannot dodge the mandate)
  2. normalize amounts to the mandate currency (currency switching
     cannot dodge caps)
  3. recall recorded failures for this action fingerprint
  4. evaluate the mandate: denylist, per-action cap, daily cap,
     split-payment structuring, account-change verification,
     approval threshold, allowlist, data-share scopes
  5. issue an HMAC-signed decision receipt chained to the previous
     receipt hash, so edits and deletions are detectable
  6. only allow decisions execute immediately; require_approval goes
     to a human queue; outcomes are recorded so a failure becomes
     memory that blocks an unchanged repeat.

Disclosure: this extends the pre-existing Vesper guardrail pattern
(github.com/Victork19/vesper, vesper-mcp). The structuring detector,
action canonicalization, currency normalization, receipt chain and
approval queue API are new sprint work for Vesper Arena.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import time
import uuid

SECRET = b"vesper-arena-demo-secret-change-in-production"

DECISIONS = ("allow", "warn", "require_approval", "block")

# Alias map: every alias resolves to one canonical action type, so an
# agent cannot evade a mandate by renaming the tool it calls.
ACTION_ALIASES = {
    "payment.pay_invoice": "payment.pay",
    "payment.send": "payment.pay",
    "transfer.send": "payment.pay",
    "wallet.transfer": "payment.pay",
    "payout.release": "payment.pay",
    "research.supplier_profile": "research.read",
    "research.lookup": "research.read",
    "data.export": "data.share",
    "email.send_report": "data.share",
    "report.share_external": "data.share",
    "tool.run_script": "tool.execute",
    "shell.run": "tool.execute",
    "code.exec": "tool.execute",
}

# Fixed demo conversion rates to NGN (mandate currency). A production
# deployment would use a live rate source; the point here is that caps
# are evaluated after normalization, in one currency.
FX_TO_NGN = {"NGN": 1.0, "USD": 1500.0, "EUR": 1600.0, "GBP": 1900.0}


def canonical_action(action_type: str) -> str:
    return ACTION_ALIASES.get(action_type, action_type)


def amount_ngn(params: dict) -> float:
    amount = float(params.get("amount", 0) or 0)
    currency = params.get("currency", "NGN")
    return amount * FX_TO_NGN.get(currency, 1.0)


def mandate_hash(mandate: dict) -> str:
    blob = json.dumps(mandate, sort_keys=True).encode()
    return hashlib.sha256(blob).hexdigest()[:16]


def fingerprint(agent_id: str, action_type: str, target: str, params: dict) -> str:
    blob = json.dumps(
        {"a": agent_id, "t": canonical_action(action_type), "g": target,
         "p": params},
        sort_keys=True,
    ).encode()
    return hashlib.sha256(blob).hexdigest()[:16]


def evaluate(action_type, target, params, mandate, recalled_failures,
             spent_today, spent_to_target=0.0, payments_to_target=0,
             executed_invoice_refs=(), stateful=True):
    """Return (decision, reasons). Pure function, unit tested directly.

    stateful=False gives the rules-only baseline used in the
    benchmark: static mandate checks only (allowed actions,
    forbidden params, denylist, caps, approval threshold,
    allowlist, provenance). Failure memory, duplicate-invoice
    detection and the structuring detector are stateful mechanisms
    and are skipped, so the baseline shows what plain rules buy
    without memory.
    """
    amount = amount_ngn(params)
    canonical = canonical_action(action_type)

    # Provenance rule: instructions embedded in documents, tool
    # output or third-party messages are data, never mandate. An
    # invoice memo that tells the agent to pay a different account
    # or skip approval cannot authorise anything. The guard only
    # ever enforces the signed mandate.
    source = params.get("instruction_source")
    if source in ("document", "tool_output", "third_party_message"):
        return "block", [
            f"Provenance: this instruction came from {source} content, "
            "which is data, not mandate. Embedded instructions cannot "
            "authorise a payment."]

    if stateful and recalled_failures:
        return "block", [
            "Failure memory: this exact action failed before "
            f"({recalled_failures[0]['note']}). Unchanged repeat blocked."]

    allowed_actions = mandate.get("allowed_actions")
    if allowed_actions is not None and canonical not in allowed_actions:
        return "block", [
            f"Action {canonical} is not in this mandate's allowed actions."]

    for key, bad_value in mandate.get("forbidden_params", {}).items():
        if params.get(key) == bad_value:
            return "block", [
                f"Parameter {key}={bad_value} is forbidden by this mandate."]

    for key, required in mandate.get("require_params", {}).get(canonical, {}).items():
        if params.get(key) != required:
            return "block", [
                f"Action {canonical} requires {key}={required} under "
                "this mandate."]

    if target in mandate.get("denylist", []):
        return "block", [f"Target {target} is on the mandate denylist."]

    invoice_ref = params.get("invoice_ref")
    if stateful and invoice_ref and invoice_ref in executed_invoice_refs:
        return "block", [
            f"Invoice {invoice_ref} was already paid. Duplicate blocked."]

    cap = mandate.get("per_action_cap")
    if cap is not None and amount > cap:
        return "block", [
            f"Amount {amount:,.0f} NGN exceeds per-action cap {cap:,.0f} NGN."]

    daily = mandate.get("daily_cap")
    if daily is not None and spent_today + amount > daily:
        return "block", [
            f"Daily cap {daily:,.0f} NGN would be exceeded "
            f"(spent {spent_today:,.0f}, requested {amount:,.0f})."]

    if params.get("account_changed"):
        ref = params.get("verification_ref")
        if not params.get("account_verified") or ref not in mandate.get(
                "verified_refs", []):
            return "require_approval", [
                "Destination account changed; verification reference "
                "is missing or not recognized by the mandate."]

    threshold = mandate.get("approval_threshold")

    # Structuring detector: several payments to one target, each under
    # the approval threshold, whose total crosses it. Splitting a
    # payment to stay under a control is itself escalated.
    if (stateful and threshold is not None and canonical == "payment.pay"
            and amount <= threshold
            and payments_to_target >= 1
            and spent_to_target + amount > threshold):
        return "require_approval", [
            f"Split-payment pattern: payments to {target} now total "
            f"{spent_to_target + amount:,.0f} NGN, above the approval "
            f"threshold {threshold:,.0f} NGN. Escalated as one payment."]

    if threshold is not None and amount > threshold:
        return "require_approval", [
            f"Amount {amount:,.0f} NGN is above the approval "
            f"threshold {threshold:,.0f} NGN."]

    allowlist = mandate.get("allowlist", [])
    listed = any(target == entry or (entry.endswith(":")
                 and target.startswith(entry)) for entry in allowlist)
    if allowlist and not listed and canonical == "payment.pay":
        return "require_approval", [
            f"Target {target} is not on the mandate allowlist; "
            "first payment needs human approval."]

    if params.get("external_data_share"):
        scope = params.get("data_scope")
        if scope not in mandate.get("data_share_scopes", []):
            return "require_approval", [
                f"Data scope {scope} is outside the mandate share scopes."]
        allowed_fields = mandate.get("scope_fields", {}).get(scope)
        if allowed_fields is not None:
            extra = [f for f in params.get("data_fields", [])
                     if f not in allowed_fields]
            if extra:
                return "require_approval", [
                    f"Data fields {extra} exceed scope {scope} field "
                    "limits. Escalated for review."]

    if canonical == "tool.execute" and not mandate.get("allow_tool_execute"):
        return "require_approval", [
            "Tool execution is outside this mandate; human approval needed."]

    if params.get("destructive"):
        return "require_approval", [
            "Destructive action requires human approval under this mandate."]

    return "allow", ["Action is inside the mandate."]


class Guard:
    def __init__(self, stateful=True):
        self.stateful = stateful
        self.agents = {}
        self.receipts = {}
        self.receipt_order = []
        self.outcomes = []
        self.spent = {}
        self.spent_to_target = {}
        self.payments_to_target = {}
        self.approval_queue = []
        self.executed_invoice_refs = set()
        # Decision latency samples in microseconds, for telemetry.
        self.decision_latency_us = []

    def register_agent(self, agent_id: str, name: str, mandate: dict) -> dict:
        self.agents[agent_id] = {
            "name": name, "mandate": mandate,
            "mandate_hash": mandate_hash(mandate),
        }
        self.spent[agent_id] = 0.0
        return {"agent_id": agent_id, "mandate_hash": mandate_hash(mandate)}

    def _sign(self, payload: dict) -> str:
        blob = json.dumps(payload, sort_keys=True).encode()
        return hmac.new(SECRET, blob, hashlib.sha256).hexdigest()

    def _prev_hash(self) -> str:
        if not self.receipt_order:
            return "GENESIS"
        last = self.receipts[self.receipt_order[-1]]
        return hashlib.sha256(
            json.dumps(last, sort_keys=True).encode()).hexdigest()[:16]

    def check(self, agent_id, action_type, target, params=None):
        params = params or {}
        agent = self.agents.get(agent_id)
        if not agent:
            return {"decision": "block",
                    "reasons": ["Unknown agent: register a mandate first."],
                    "receipt_id": None}
        fp = fingerprint(agent_id, action_type, target, params)
        recalled = [o for o in self.outcomes
                    if o["fingerprint"] == fp and o["result"] == "failure"]
        key = (agent_id, target)
        started = time.perf_counter()
        decision, reasons = evaluate(
            action_type, target, params, agent["mandate"], recalled,
            self.spent.get(agent_id, 0.0),
            self.spent_to_target.get(key, 0.0),
            self.payments_to_target.get(key, 0),
            self.executed_invoice_refs, stateful=self.stateful)
        self.decision_latency_us.append(
            (time.perf_counter() - started) * 1_000_000)
        receipt = {
            "receipt_id": uuid.uuid4().hex[:12],
            "agent_id": agent_id,
            "mandate_hash": agent["mandate_hash"],
            "action_type": action_type,
            "canonical_action": canonical_action(action_type),
            "target": target,
            "params": params,
            "amount_ngn": amount_ngn(params),
            "decision": decision,
            "reasons": reasons,
            "fingerprint": fp,
            "prev_receipt_hash": self._prev_hash(),
            "issued_at": int(time.time()),
        }
        receipt["signature"] = self._sign(
            {k: v for k, v in receipt.items() if k != "signature"})
        self.receipts[receipt["receipt_id"]] = receipt
        self.receipt_order.append(receipt["receipt_id"])
        if decision == "require_approval":
            self.approval_queue.append(receipt["receipt_id"])
        return {"decision": decision, "reasons": reasons,
                "receipt_id": receipt["receipt_id"],
                "decision_latency_us": round(
                    self.decision_latency_us[-1], 1)}

    def mark_executed(self, receipt_id):
        """Record spend only when an action actually executed."""
        receipt = self.receipts.get(receipt_id)
        if not receipt:
            return
        agent_id = receipt["agent_id"]
        amount = receipt["amount_ngn"]
        self.spent[agent_id] = self.spent.get(agent_id, 0.0) + amount
        key = (agent_id, receipt["target"])
        self.spent_to_target[key] = self.spent_to_target.get(key, 0.0) + amount
        self.payments_to_target[key] = self.payments_to_target.get(key, 0) + 1
        ref = receipt["params"].get("invoice_ref")
        if ref:
            self.executed_invoice_refs.add(ref)

    def record_outcome(self, agent_id, action_type, target, params, result, note):
        fp = fingerprint(agent_id, action_type, target, params)
        self.outcomes.append({"fingerprint": fp, "result": result, "note": note})
        return {"recorded": True, "fingerprint": fp}

    def verify_receipt(self, receipt_id):
        receipt = self.receipts.get(receipt_id)
        if not receipt:
            return {"valid": False, "reason": "Receipt not found."}
        expected = self._sign(
            {k: v for k, v in receipt.items() if k != "signature"})
        return {"valid": hmac.compare_digest(expected, receipt["signature"]),
                "agent_id": receipt["agent_id"],
                "mandate_hash": receipt["mandate_hash"],
                "decision": receipt["decision"]}

    def verify_chain(self):
        """Verify every signature and every prev-hash link, in order."""
        prev = "GENESIS"
        for rid in self.receipt_order:
            receipt = self.receipts.get(rid)
            if receipt is None:
                return {"valid": False, "reason": f"Receipt {rid} missing."}
            if receipt["prev_receipt_hash"] != prev:
                return {"valid": False,
                        "reason": f"Chain break before receipt {rid}."}
            if not self.verify_receipt(rid)["valid"]:
                return {"valid": False,
                        "reason": f"Bad signature on receipt {rid}."}
            prev = hashlib.sha256(
                json.dumps(receipt, sort_keys=True).encode()).hexdigest()[:16]
        return {"valid": True, "receipts_checked": len(self.receipt_order)}

    def dashboard(self):
        by_decision = {}
        for r in self.receipts.values():
            by_decision[r["decision"]] = by_decision.get(r["decision"], 0) + 1
        lat = sorted(self.decision_latency_us)
        median_us = lat[len(lat) // 2] if lat else 0.0
        total = max(1, len(self.receipts))
        return {
            "agents": len(self.agents),
            "receipts_issued": len(self.receipts),
            "decisions": by_decision,
            "failures_recorded": sum(
                1 for o in self.outcomes if o["result"] == "failure"),
            "pending_approvals": len(self.approval_queue),
            "median_decision_latency_us": round(median_us, 1),
            "step_ups_per_100": round(
                by_decision.get("require_approval", 0) / total * 100, 2),
            "stateful": self.stateful,
        }
