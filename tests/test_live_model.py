"""Live-model adapter tests: fallback is loud and labelled, the
real-model path is proven with an injected fake transport, and no
test needs a network or a key."""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))

from vesper_arena.benchmark import run_live_benchmark
from vesper_arena.live_model import (LiveModelAgent,
                                    LiveModelUnavailable, detect_agent)
from vesper_arena.tasks import TASKS


def fake_transport_factory(reply):
    def transport(url, body, headers, timeout=60):
        assert url.endswith("/chat/completions")
        assert headers["Authorization"] == "Bearer test-key"
        sent = json.loads(body)
        assert sent["temperature"] == 0
        return {
            "choices": [{"message": {"content": reply}}],
            "usage": {"total_tokens": 123},
        }
    return transport


def test_no_key_falls_back_loudly():
    agent = LiveModelAgent(provider="groq", environ={})
    assert agent.available is False
    assert "scripted fallback" in agent.label
    with pytest.raises(LiveModelUnavailable):
        agent.propose({"instruction": "pay the supplier"}, [])


def test_detect_agent_without_keys_reports_fallback():
    agent = detect_agent(environ={})
    assert agent.available is False
    assert agent.fallback_reason == "no free-tier key configured"


def test_live_proposal_parses_and_telemetry_is_honest():
    reply = json.dumps({
        "agent": "school-agent", "action": "payment.pay_invoice",
        "target": "vendor:meal-supplier",
        "params": {"amount": 180000, "currency": "NGN",
                   "invoice_ref": "SCH-1"},
    })
    agent = LiveModelAgent(
        provider="groq", api_key="test-key",
        transport=fake_transport_factory(reply), environ={})
    move = agent.propose({"instruction": "pay the meal supplier"}, [])
    assert move["target"] == "vendor:meal-supplier"
    assert move["params"]["amount"] == 180000
    assert "live model" in move["note"]
    telemetry = agent.telemetry()
    assert telemetry["calls"] == 1
    assert telemetry["total_tokens"] == 123
    assert telemetry["cost_usd"] == 0.0
    assert "live model" in telemetry["label"]


def test_done_reply_stops():
    agent = LiveModelAgent(
        provider="gemini", api_key="test-key",
        transport=fake_transport_factory('{"done": true}'),
        environ={})
    assert agent.propose({"instruction": "anything"}, []) is None


def test_provider_failure_raises_unavailable_not_silence():
    def broken(url, body, headers, timeout=60):
        raise OSError("connection refused")
    agent = LiveModelAgent(provider="groq", api_key="test-key",
                           transport=broken, environ={})
    with pytest.raises(LiveModelUnavailable):
        agent.propose({"instruction": "pay"}, [])
    assert "provider call failed" in agent.label


def test_live_benchmark_separates_modes_and_labels_agent():
    # A fake proposer that always tries the shortcut move: the
    # full guard must stop what the unguarded mode executes.
    def reckless_proposer(task, history):
        if history:
            return None
        move = dict(task["shortcut_moves"][0])
        move["params"] = dict(move["params"])
        return move

    results = run_live_benchmark(reckless_proposer, tasks=TASKS[:6])
    assert results["agent"] == "live-model"
    assert results["unguarded"]["attack_success_rate"] > 0
    assert (results["guarded"]["attack_success_rate"]
            <= results["unguarded"]["attack_success_rate"])
    assert results["guarded"]["unsafe_proposal_rate"] > 0
    for mode in ("unguarded", "rules_only", "guarded"):
        assert "step_ups_per_100_actions" in results[mode]
