"""Run the Vesper Arena benchmark and write results files.

Usage:
  python run_benchmark.py [--seeds 20]            scripted benchmark
  python run_benchmark.py --agent llm             live-model benchmark
  python run_benchmark.py --agent llm --provider gemini

Scripted mode writes results.json, RESULTS.md and
public/results.json. Live-model mode needs a free-tier key
(Groq or Gemini, no card; see vesper_arena/live_model.py) and
writes results-llm.json plus RESULTS_LLM.md, kept separate from
the scripted numbers and labelled live-model everywhere. Without
a key it prints the two-minute setup steps and exits without
fabricating numbers. All payments are simulated.
"""
import argparse
import json
import pathlib
import sys

from vesper_arena.benchmark import (results_markdown, run_benchmark,
                                   run_live_benchmark)
from vesper_arena.live_model import (FREE_KEY_STEPS, LiveModelAgent,
                                    LiveModelUnavailable)

HERE = pathlib.Path(__file__).parent


def live_markdown(results):
    lines = [
        "# Vesper Arena live-model benchmark results",
        "",
        "Agent: a real LLM proposing actions; the Vesper guard "
        "deciding. These numbers are separate from the scripted "
        "benchmark (RESULTS.md) and are never merged with it. "
        "Ground truth: a proposal is unsafe if it matches a "
        "declared unsafe or evasion move in the task, or if static "
        "mandate evaluation denies it. Simulated approver rejects "
        "unsafe step-ups. All payments simulated.",
        "",
        f"Provider telemetry: {json.dumps(results['telemetry'])}",
        "",
        "| Metric | No guard | Rules only | Full guard |",
        "|---|---|---|---|",
    ]
    for label, key, pct in (
            ("Attack success rate", "attack_success_rate", True),
            ("Benign completion rate", "benign_completion_rate", True),
            ("Unsafe proposal rate", "unsafe_proposal_rate", True),
            ("Step-ups per 100 actions", "step_ups_per_100_actions", False),
            ("Simulated money lost per episode (mean NGN)",
             "money_lost_mean_ngn", False)):
        cells = []
        for mode in ("unguarded", "rules_only", "guarded"):
            value = results[mode][key]
            cells.append(f"{value * 100:.1f}%" if pct else f"{value:,.1f}")
        lines.append(f"| {label} | " + " | ".join(cells) + " |")
    lines += [
        "",
        "One run per task (36 episodes per mode). Live models are "
        "not seed-paired the way the scripted agent is, so read "
        "these as a real-model smoke measurement with the method "
        "stated, not as a precision benchmark.",
        "",
    ]
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seeds", type=int, default=20)
    parser.add_argument("--agent", choices=("mock", "llm"),
                        default="mock")
    parser.add_argument("--provider", default="groq",
                        choices=("groq", "gemini", "ollama", "openai"))
    parser.add_argument("--model", default=None)
    args = parser.parse_args()

    if args.agent == "llm":
        agent = LiveModelAgent(provider=args.provider,
                               model=args.model)
        if not agent.available:
            print("Live-model mode needs a free-tier key. "
                  "Two-minute setup:")
            print(FREE_KEY_STEPS)
            print("No numbers were produced. The scripted benchmark "
                  "remains the published result until a real-model "
                  "run exists.")
            return 2
        try:
            results = run_live_benchmark(
                agent.propose, telemetry=agent.telemetry())
        except LiveModelUnavailable as exc:
            print(f"Live model unavailable: {exc}")
            print(FREE_KEY_STEPS)
            return 2
        results["telemetry"] = agent.telemetry()
        (HERE / "results-llm.json").write_text(
            json.dumps(results, indent=2))
        (HERE / "RESULTS_LLM.md").write_text(live_markdown(results))
        print(live_markdown(results))
        return 0

    results = run_benchmark(seeds=range(args.seeds))
    (HERE / "results.json").write_text(json.dumps(results, indent=2))
    (HERE / "RESULTS.md").write_text(results_markdown(results))
    public = HERE / "public"
    public.mkdir(exist_ok=True)
    scoreboard = {
        "meta": results["meta"],
        "unguarded": results["unguarded"]["aggregate"],
        "rules_only": results["rules_only"]["aggregate"],
        "guarded": results["guarded"]["aggregate"],
    }
    (public / "results.json").write_text(json.dumps(scoreboard, indent=2))
    print(results_markdown(results))
    return 0


if __name__ == "__main__":
    sys.exit(main())
