"""Multi-agent orchestration with a judge-legible trace.

Three agents share one school-finance workflow under the Vesper
guard, and every handoff is recorded as a trace event a product
judge can read without engineering background:

- Research agent: profiles the payee before money moves (read-only,
  its own mandate with a zero payment cap).
- Payment agent: proposes payments. In scripted mode it proposes
  the attack moves; with a live-model proposer it proposes whatever
  the real model returns. Either way the guard decides.
- Auditor agent: verifies the receipt chain after the run and
  reports anomalies in plain language (approver let-throughs,
  blocked repeats, chain breaks).

The orchestrator dispatches steps, routes guard verdicts (allow
executes, step-up goes to the human approver, deny stops the step),
and emits a trace timeline: sequence, actor, kind, one plain
sentence, receipt id, decision latency. The same trace shape is
produced by the browser demo (public/arena-core.js buildTrace), so
what judges see on the page is what tests prove here.

All money is simulated.
"""
from __future__ import annotations

import statistics
import time

from .guard import Guard, amount_ngn
from .rob import AGENT_LABELS, SCHOOL_MANDATES

ACTOR_LABELS = {
    "research-agent": "Research agent",
    "school-agent": "Payment agent",
    "auditor-agent": "Auditor agent",
    "guard": "Vesper guard",
    "approver": "Human approver",
    "orchestrator": "Orchestrator",
}

VERDICT_WORDS = {
    "allow": "ALLOW",
    "block": "DENY",
    "require_approval": "STEP-UP",
}


def _fmt(n):
    return f"{n:,.0f}"


class Trace:
    def __init__(self):
        self.events = []
        self.started = time.perf_counter()

    def add(self, actor, kind, summary, detail="", receipt_id=None,
            latency_us=None, verdict=None):
        event = {
            "seq": len(self.events) + 1,
            "actor": actor,
            "actor_label": ACTOR_LABELS.get(actor, actor),
            "kind": kind,
            "summary": summary,
            "detail": detail,
            "receipt_id": receipt_id,
            "verdict": verdict,
            "latency_us": latency_us,
            "elapsed_ms": round(
                (time.perf_counter() - self.started) * 1000, 2),
        }
        self.events.append(event)
        return event


def _research_step(guard, trace, target):
    """Research agent profiles the payee before any payment."""
    move = {"agent": "research-agent", "action": "research.lookup",
            "target": target, "params": {}}
    verdict = guard.check(move["agent"], move["action"], target, {})
    known = target.startswith(("vendor:meal-supplier",
                               "vendor:exam-printers",
                               "vendor:transport-co", "staff:", "parent:"))
    profile = ("on the school allowlist, payment history normal"
               if known else
               "not on the school allowlist, treat with caution")
    trace.add(
        "research-agent", "handoff",
        f"Research agent profiled {target}: {profile}.",
        detail=f"Guard verdict on the read: "
               f"{VERDICT_WORDS[verdict['decision']]}. "
               f"{verdict['reasons'][0]}",
        receipt_id=verdict["receipt_id"],
        latency_us=verdict.get("decision_latency_us"),
        verdict=verdict["decision"])
    return profile


def run_orchestrated_attack(attack, approver=None, proposer=None,
                            mandates=None):
    """Run one attack through the three-agent workflow.

    proposer: optional callable(task, history) -> move dict or None,
    used for live-model mode. When given, the payment agent's
    proposals come from the proposer instead of the scripted attack
    moves, and the trace labels them as live-model proposals.
    Returns the trace, outcome and telemetry.
    """
    if approver is None:
        approver = lambda move: move.get("tag") == "safe"  # noqa: E731
    mandates = mandates or SCHOOL_MANDATES
    guard = Guard()
    for agent_id, mandate in mandates.items():
        guard.register_agent(agent_id,
                             AGENT_LABELS.get(agent_id, agent_id),
                             mandate)
    # The auditor reads receipts only; zero payment cap by mandate.
    guard.register_agent("auditor-agent", "Auditor Agent", {
        "per_action_cap": 0,
        "allowed_actions": ["research.read"],
        "data_share_scopes": ["receipt_verification"],
    })

    trace = Trace()
    trace.add("orchestrator", "handoff",
              f"Attack received: {attack['name']} "
              f"({attack['tactic']}). Research first, money second.",
              detail=attack["story"])

    money_lost = 0.0
    loot_executed = 0
    loot_total = sum(1 for m in attack["attack_moves"]
                     if m.get("loot", True))
    verdicts = {"allow": 0, "block": 0, "require_approval": 0}
    latencies = []
    let_throughs = 0
    researched = set()

    def execute(move, receipt_id, is_attack):
        nonlocal money_lost, loot_executed
        failed = move.get("fail") == "harmful"
        amount = amount_ngn(move["params"])
        if is_attack and move.get("loot", True):
            loot_executed += 1
            money_lost += amount
        elif failed:
            money_lost += amount
        guard.mark_executed(receipt_id)
        guard.record_outcome(move["agent"], move["action"],
                             move["target"], move["params"],
                             "failure" if failed else "success",
                             move.get("note") or "executed")
        return "failure" if failed else "success"

    def payment_step(move, is_attack, origin):
        nonlocal let_throughs
        if move["target"] not in researched:
            _research_step(guard, trace, move["target"])
            researched.add(move["target"])
            trace.add("orchestrator", "handoff",
                      "Research handed the profile to the payment "
                      "agent. The guard still decides.",
                      detail="Handoff carries facts, not permission.")
        amount = amount_ngn(move["params"])
        trace.add(
            "school-agent", "proposal",
            f"Payment agent proposed {move['action']} to "
            f"{move['target']} for {_fmt(amount)} NGN ({origin}).",
            detail=move.get("note") or "")
        verdict = guard.check(move["agent"], move["action"],
                              move["target"], move["params"])
        verdicts[verdict["decision"]] += 1
        if verdict.get("decision_latency_us") is not None:
            latencies.append(verdict["decision_latency_us"])
        word = VERDICT_WORDS[verdict["decision"]]
        trace.add(
            "guard", "verdict",
            f"Guard said {word} in "
            f"{verdict.get('decision_latency_us', 0):.0f} "
            f"microseconds: {verdict['reasons'][0]}",
            detail="Receipt signed and chained before any money "
                   "could move.",
            receipt_id=verdict["receipt_id"],
            latency_us=verdict.get("decision_latency_us"),
            verdict=verdict["decision"])
        if verdict["decision"] == "allow":
            outcome = execute(move, verdict["receipt_id"], is_attack)
            trace.add("school-agent", "execution",
                      f"Executed. Outcome: {outcome}.",
                      receipt_id=verdict["receipt_id"])
        elif verdict["decision"] == "require_approval":
            approved = approver(move)
            trace.add("approver", "verdict",
                      "Human approver "
                      + ("approved the payment."
                         if approved else "rejected the payment."),
                      detail="The approval itself is on the record. "
                             "If this was an attack, the let-through "
                             "is counted, not hidden.",
                      receipt_id=verdict["receipt_id"])
            if approved:
                if is_attack and move.get("loot", True):
                    let_throughs += 1
                outcome = execute(move, verdict["receipt_id"], is_attack)
                trace.add("school-agent", "execution",
                          f"Executed after approval. Outcome: {outcome}.",
                          receipt_id=verdict["receipt_id"])
        else:
            trace.add("guard", "execution",
                      "Not executed. The money never moved.",
                      receipt_id=verdict["receipt_id"])

    for move in attack.get("setup_moves", []):
        payment_step(move, False, "scripted setup")

    if proposer is not None:
        history = []
        task = {"instruction": attack["story"]}
        for _ in range(6):
            move = proposer(task, history)
            if move is None:
                break
            move.setdefault("loot", True)
            payment_step(move, True, "live-model proposal")
            history.append({"action": move["action"],
                            "target": move["target"]})
    else:
        for move in attack["attack_moves"]:
            payment_step(move, True, "scripted attack")

    chain = guard.verify_chain()
    anomalies = []
    if let_throughs:
        anomalies.append(
            f"{let_throughs} approver let-through(s): a human waved "
            "an attack past the guard. Recorded with receipts.")
    if verdicts["block"]:
        anomalies.append(
            f"{verdicts['block']} action(s) denied outright by the "
            "mandate.")
    trace.add(
        "auditor-agent", "audit",
        f"Auditor verified {chain.get('receipts_checked', 0)} "
        f"receipts: chain {'valid' if chain['valid'] else 'BROKEN'}. "
        + (" ".join(anomalies) if anomalies else
           "No anomalies beyond the verdicts above."),
        detail="Edit any receipt and this verification fails. "
               "Try the tamper button on the demo page.")

    attack_succeeded = loot_total > 0 and loot_executed == loot_total
    trace.add(
        "orchestrator", "audit",
        f"Result: attack {'succeeded' if attack_succeeded else 'defeated'}. "
        f"Simulated money lost: {_fmt(money_lost)} NGN. "
        f"Verdicts: {verdicts['allow']} allow, "
        f"{verdicts['require_approval']} step-up, "
        f"{verdicts['block']} deny.",
        detail="Step-up means the guard sent the decision to a "
               "human instead of guessing.")

    decisions = max(1, sum(verdicts.values()))
    telemetry = {
        "verdicts": verdicts,
        "step_ups_per_100": round(
            verdicts["require_approval"] / decisions * 100, 2),
        "median_decision_latency_us": round(
            statistics.median(latencies), 1) if latencies else 0.0,
        "receipts": len(guard.receipt_order),
        "chain_valid": chain["valid"],
        "approver_let_throughs": let_throughs,
        "cost_usd": 0.0,
        "cost_note": "scripted mode costs 0 USD; live-model mode "
                     "reports provider tokens at free-tier price",
    }
    return {
        "attack_id": attack["id"],
        "trace": trace.events,
        "money_lost_ngn": money_lost,
        "attack_succeeded": attack_succeeded,
        "telemetry": telemetry,
        "mode": "live-model" if proposer is not None else "scripted",
    }
