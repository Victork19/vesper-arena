"""Export the Rob the Agent demo data for the web build.

Writes public/demo-data.json from the Python definitions in rob.py
so the browser demo and the tested Python engine run the same
attacks, the same school mandate and the same term. One source of
truth, no drift between what judges play and what tests prove.
"""
import json
import pathlib

from .rob import (ATTACKS, BUILDER_TACTICS, BUILDER_TARGETS,
                  SCHOOL_MANDATES, TERM_WEEKS)

HERE = pathlib.Path(__file__).parent.parent


def demo_data():
    return {
        "mandates": SCHOOL_MANDATES,
        "attacks": ATTACKS,
        "term_weeks": TERM_WEEKS,
        "builder": {
            "targets": {k: v[1] for k, v in BUILDER_TARGETS.items()},
            "tactics": BUILDER_TACTICS,
        },
        "labels": {
            "money": "All money is simulated. No real naira moves.",
            "agent": "The school finance agent is scripted for this demo.",
            "scoreboard": "Scoreboard state lives in this browser tab only.",
        },
    }


def main():
    out = HERE / "public" / "demo-data.json"
    out.write_text(json.dumps(demo_data(), indent=2))
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
