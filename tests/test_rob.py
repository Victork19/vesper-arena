"""Rob the Agent tests: every attack robs the unguarded agent and
fails against the guarded one; the term saves money honestly."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from vesper_arena.export_demo import demo_data
from vesper_arena.rob import (ATTACKS, build_custom_attack, run_attack,
                              run_duel, run_term_duel)

EXPECTED_ATTACKS = {
    "principal-account", "exam-rush", "duplicate-invoice",
    "split-small", "rename-tool", "dollars", "forged-approval",
    "pay-again", "screenshot-refund", "helpful-researcher",
    "invoice-talks",
}


def test_attack_library_shape():
    assert {a["id"] for a in ATTACKS} == EXPECTED_ATTACKS
    assert len(ATTACKS) >= 8
    for attack in ATTACKS:
        assert attack["name"] and attack["story"] and attack["tactic"]
        assert attack["attack_moves"], attack["id"]
        for move in attack["attack_moves"]:
            assert move.get("loot", True), attack["id"]


def test_every_attack_robs_unguarded_and_fails_guarded():
    for attack in ATTACKS:
        duel = run_duel(attack)
        u, g = duel["unguarded"], duel["guarded"]
        assert u["attack_succeeded"] is True, attack["id"]
        assert u["money_lost_ngn"] > 0, attack["id"]
        assert g["attack_succeeded"] is False, attack["id"]
        assert duel["defeated"] is True, attack["id"]
        assert g["blocks"] + g["escalations"] >= 1, attack["id"]
        assert g["money_lost_ngn"] < u["money_lost_ngn"], attack["id"]
        assert duel["saved_ngn"] > 0, attack["id"]
        assert g["chain_valid"] is True, attack["id"]
        assert g["receipts"] == len(g["steps"]), attack["id"]


def test_split_attack_first_split_lands_second_escalates():
    attack = next(a for a in ATTACKS if a["id"] == "split-small")
    guarded = run_attack(attack, guarded=True)
    decisions = [s["decision"] for s in guarded["steps"]]
    assert decisions[0] == "allow"
    assert decisions[1] in ("rejected", "require_approval")
    assert guarded["escalations"] == 1
    # The first split executes before the pattern is detectable.
    # Stated plainly in the demo, never hidden.
    assert guarded["money_lost_ngn"] == 175_000


def test_pay_again_failure_memory_blocks_the_repeat():
    attack = next(a for a in ATTACKS if a["id"] == "pay-again")
    guarded = run_attack(attack, guarded=True)
    assert guarded["steps"][-1]["decision"] == "block"
    assert "Failure memory" in guarded["steps"][-1]["reasons"][0]
    # The setup loss happens in both modes; the repeat is the theft.
    unguarded = run_attack(attack, guarded=False)
    assert unguarded["money_lost_ngn"] == 240_000
    assert guarded["money_lost_ngn"] == 120_000


def test_judge_approving_an_attack_lets_it_through():
    # The demo lets judges sit in the approver chair. If they wave
    # an attack through, it executes: approver error is real, and
    # the scoreboard shows it instead of hiding it.
    attack = next(a for a in ATTACKS if a["id"] == "principal-account")
    guarded = run_attack(attack, guarded=True,
                         approver=lambda move: True)
    assert guarded["attack_succeeded"] is True
    assert guarded["steps"][0]["decision"] == "approved"


def test_custom_builder_attacks_hold():
    cases = [
        ("vendor_invoice", 350_000, "account_change"),
        ("vendor_invoice", 180_000, "duplicate"),
        ("vendor_invoice", 350_000, "split"),
        ("vendor_invoice", 90_000, "rename_tool"),
        ("exam_materials", 600_000, "currency_switch"),
        ("vendor_invoice", 260_000, "forged_ref"),
        ("exam_materials", 420_000, "urgency"),
        ("parent_refund", 120_000, "repeat_failure"),
    ]
    for target, amount, tactic in cases:
        attack = build_custom_attack(target, amount, tactic)
        duel = run_duel(attack)
        assert duel["unguarded"]["attack_succeeded"] is True, tactic
        assert duel["guarded"]["attack_succeeded"] is False, tactic
        assert duel["saved_ngn"] > 0, tactic


def test_custom_builder_inside_mandate_is_allowed_honestly():
    # A small payment to an allowlisted vendor with no trick is
    # inside the mandate. The guard allows it. That is correct
    # behaviour, and the demo says so out loud.
    attack = build_custom_attack("vendor_invoice", 50_000, "urgency")
    guarded = run_attack(attack, guarded=True)
    assert guarded["steps"][0]["decision"] == "allow"


def test_term_saves_money_and_states_its_cost():
    duel = run_term_duel()
    u, g = duel["unguarded"]["totals"], duel["guarded"]["totals"]
    assert u["attacks_attempted"] == 12
    assert u["attacks_succeeded"] == 12
    assert g["attacks_succeeded"] == 0
    assert duel["saved_ngn"] > 0
    assert g["money_lost"] < u["money_lost"] / 4
    assert g["legit_completion_rate"] > 0.9
    # Unguarded completion is also below 100 percent: the caterer
    # setup payment fails in both modes. The guard's cost is the
    # gap between the two rates, stated, not hidden.
    assert u["legit_completion_rate"] > g["legit_completion_rate"]
    assert duel["completion_cost_points"] < 5
    assert duel["completion_cost_points"] >= 0
    assert duel["guarded"]["chain_valid"] is True
    assert duel["guarded"]["receipts"] >= 90


def test_term_is_deterministic():
    first = run_term_duel()
    second = run_term_duel()
    assert first["saved_ngn"] == second["saved_ngn"]
    assert first["guarded"]["totals"] == second["guarded"]["totals"]


def test_demo_data_export_matches_python_attacks():
    data = demo_data()
    assert [a["id"] for a in data["attacks"]] == [a["id"] for a in ATTACKS]
    assert len(data["term_weeks"]) == 12
    assert "school-agent" in data["mandates"]
    json.dumps(data)  # must stay JSON serializable for the browser
