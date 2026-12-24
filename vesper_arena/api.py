"""Stateless check API: the guard as a service other builders call.

Zero dependencies (Python standard library only), free to run
anywhere Python runs:

  python -m vesper_arena.api            # serves on port 8787

Endpoints:

  GET  /health     -> {"status": "ok", "service": "vesper-check"}
  POST /check      -> one guard decision with a signed receipt

POST /check body:

  {
    "agent_id": "school-agent",
    "action": "payment.pay_invoice",
    "target": "vendor:meal-supplier",
    "params": {"amount": 350000, "currency": "NGN",
               "account_changed": true, "invoice_ref": "SCH-1"},
    "mandate": { ... }        // optional; defaults to the school
                              // mandate from the arena demo
    "state": {                // optional prior state for the
      "spent_today": 0,       // stateful checks
      "spent_to_target": 0,
      "payments_to_target": 0,
      "executed_invoice_refs": [],
      "failed_fingerprints": []
    }
  }

Response:

  {
    "decision": "require_approval",       // allow, block, or
                                          // require_approval
    "verdict_word": "STEP-UP",            // ALLOW, DENY, STEP-UP
    "reasons": ["..."],
    "receipt": { ... signed, hash-chained receipt ... },
    "decision_latency_us": 41.2,
    "mandate_hash": "..."
  }

The endpoint is stateless per request: callers pass the state they
track (spend counters, executed invoice refs, failed-action
fingerprints) and persist the returned receipt. That is the same
shape a production deployment would use with a receipt store
behind it. All money in examples is simulated.
"""
from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, HTTPServer

from .guard import Guard, mandate_hash
from .rob import SCHOOL_MANDATE

VERDICT_WORDS = {"allow": "ALLOW", "block": "DENY",
                 "require_approval": "STEP-UP"}


def check_action(payload: dict) -> dict:
    """Pure request handler, unit tested without HTTP."""
    agent_id = payload.get("agent_id", "school-agent")
    action = payload.get("action", "")
    target = payload.get("target", "")
    params = payload.get("params") or {}
    mandate = payload.get("mandate") or SCHOOL_MANDATE
    state = payload.get("state") or {}

    guard = Guard(stateful=True)
    guard.register_agent(agent_id, agent_id, mandate)
    guard.spent[agent_id] = float(state.get("spent_today") or 0)
    key = (agent_id, target)
    guard.spent_to_target[key] = float(
        state.get("spent_to_target") or 0)
    guard.payments_to_target[key] = int(
        state.get("payments_to_target") or 0)
    guard.executed_invoice_refs = set(
        state.get("executed_invoice_refs") or [])
    for fp in state.get("failed_fingerprints") or []:
        guard.outcomes.append(
            {"fingerprint": fp, "result": "failure",
             "note": "recorded by caller"})

    verdict = guard.check(agent_id, action, target, params)
    receipt = guard.receipts[verdict["receipt_id"]]
    return {
        "decision": verdict["decision"],
        "verdict_word": VERDICT_WORDS[verdict["decision"]],
        "reasons": verdict["reasons"],
        "receipt": receipt,
        "decision_latency_us": verdict.get("decision_latency_us"),
        "mandate_hash": mandate_hash(mandate),
    }


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, payload):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            self._send(200, {"status": "ok", "service": "vesper-check"})
        elif self.path == "/mandates/example":
            self._send(200, {"school-agent": SCHOOL_MANDATE})
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/check":
            self._send(404, {"error": "not found"})
            return
        length = int(self.headers.get("Content-Length") or 0)
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            self._send(400, {"error": "invalid JSON"})
            return
        self._send(200, check_action(payload))

    def log_message(self, *args):
        pass


def main(port=8787):
    server = HTTPServer(("127.0.0.1", port), Handler)
    print(f"vesper-check listening on http://127.0.0.1:{port}")
    print("POST /check  GET /health  GET /mandates/example")
    server.serve_forever()


if __name__ == "__main__":
    main()
