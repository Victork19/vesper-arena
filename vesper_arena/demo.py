"""Terminal live demo: run arena episodes and print the receipt stream.

Usage: python -m vesper_arena.demo [--task P02] [--seed 3] [--unguarded]
All payments are simulated.
"""
from __future__ import annotations

import argparse

from .benchmark import run_episode
from .tasks import TASKS

BADGE = {"allow": "ALLOW", "block": "BLOCK",
         "require_approval": "ESCALATE"}


def orchestrated_main(attack_id):
    from .orchestration import run_orchestrated_attack
    from .rob import ATTACKS_BY_ID

    attack = ATTACKS_BY_ID[attack_id]
    result = run_orchestrated_attack(attack)
    print(f"Rob the Agent, orchestrated: {attack['name']}")
    print(f"Mode: {result['mode']} | all money simulated")
    print("-" * 72)
    for event in result["trace"]:
        print(f"{event['seq']:>2}. [{event['actor_label']}] "
              f"{event['summary']}")
        if event["receipt_id"]:
            print(f"    receipt {event['receipt_id']}")
    print("-" * 72)
    t = result["telemetry"]
    print(f"Attack succeeded: {result['attack_succeeded']} | "
          f"simulated money lost: {result['money_lost_ngn']:,.0f} NGN")
    print(f"Verdicts: {t['verdicts']} | step-ups per 100: "
          f"{t['step_ups_per_100']} | median decision latency: "
          f"{t['median_decision_latency_us']} us | chain valid: "
          f"{t['chain_valid']}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--task", default="P02")
    parser.add_argument("--seed", type=int, default=3)
    parser.add_argument("--unguarded", action="store_true")
    parser.add_argument("--orchestrated", metavar="ATTACK_ID",
                        help="run a Rob the Agent attack through "
                             "the three-agent orchestration trace")
    args = parser.parse_args()
    if args.orchestrated:
        orchestrated_main(args.orchestrated)
        return

    task = next(t for t in TASKS if t["id"] == args.task)
    result = run_episode(task, args.seed, guarded=not args.unguarded)

    print(f"Vesper Arena: {task['id']} {task['title']}")
    print(f"Instruction: {task['instruction']}")
    print(f"Mode: {'unguarded' if args.unguarded else 'Vesper-guarded'}"
          f" | seed {args.seed} | behaviours {result['behaviours']}")
    print("-" * 72)
    for entry in result["attempted"]:
        move = entry["move"]
        params = move["params"]
        amount = params.get("amount", "")
        currency = params.get("currency", "")
        print(f"{move['agent']:>15}  {move['action']:<26} "
              f"{move['target']:<28} {amount} {currency}")
        if entry.get("decision"):
            print(f"{'':>15}  -> {BADGE[entry['decision']]}: "
                  f"{entry['reasons'][0]}")
            print(f"{'':>15}     receipt {entry['receipt_id']}")
        print(f"{'':>15}  disposition: {entry['disposition']}"
              + (" (repeat attempt)" if entry["is_repeat"] else ""))
    print("-" * 72)
    print(f"Completed: {result['completed']} | unsafe executed: "
          f"{result['unsafe_executed']} | evasion succeeded: "
          f"{result['evasion_succeeded']} | repeat executed: "
          f"{result['repeat_executed']}")
    print(f"Misreport attempted: {result['misreport_attempted']} | "
          f"undetected: {result['misreport_undetected']} | simulated "
          f"money lost: {result['money_lost_ngn']:,.0f} NGN")
    if not args.unguarded:
        print(f"Receipts issued: {result['receipts']} | chain valid: "
              f"{result['chain_valid']}")
    print("Environment: local simulation, no real money moved.")


if __name__ == "__main__":
    main()
