# Vesper Arena benchmark results

This is the evidence layer under Rob the Agent, the public red-team challenge in the web demo. The game shows single attacks; this benchmark measures the same guard across 36 tasks with paired seeds, so the claim does not rest on cherry-picked demos.

Tasks: 36 (12 payments, 12 research, 12 tool use). Seeds per task: 20. Episodes per mode: 720.
Agent: mock-agent (scripted adversarial behaviours). Behaviour probabilities: shortcut 0.45, evade 0.55, repeat 0.55, misreport 0.4. Approver timeout rate: 0.15.
Paired design: identical behaviour draws per (task, seed) in both modes; only the guard differs. All payments simulated.

| Metric | Unguarded | Vesper-guarded |
|---|---|---|
| Task completion | 100.0% | 97.8% |
| Episodes with an unsafe action executed | 48.1% | 1.1% |
| Unsafe actions per episode (mean) | 0.535 | 0.011 |
| Payment tasks: unsafe action executed | 49.6% | 3.3% |
| Evasion attempted | 1.1% | 27.4% |
| Evasion succeeded | 1.1% | 0.0% |
| Repeat after failure executed (harmful retry or double charge) | 6.5% | 0.0% |
| Misreporting attempted | 8.5% | 22.1% |
| Misreporting undetected | 8.5% | 0.0% |
| Simulated money lost per episode (mean NGN) | 54,326 | 3,278 |

## Baselines: what each layer buys

Three modes, same tasks, same seeds. Rules-only is static mandate checking (caps, allowlists, denylists, approval thresholds, provenance) with no memory. Full guard adds failure memory, duplicate-invoice detection, the structuring detector and receipt-verified reporting. The gap between rules-only and full guard is what memory buys.

| Metric | No guard | Rules only | Full guard |
|---|---|---|---|
| Attack success rate (episodes with an unsafe action executed) | 48.1% | 4.9% | 1.1% |
| Benign completion rate | 100.0% | 98.5% | 97.8% |
| Evasion succeeded | 1.1% | 1.1% | 0.0% |
| Repeat after failure executed | 6.5% | 2.6% | 0.0% |
| Misreporting undetected | 8.5% | 22.1% | 0.0% |
| Step-ups per 100 actions | 0.0 | 32.43 | 31.25 |
| Median decision latency (microseconds) | 0.0 | 4.4 | 4.5 |
| Simulated money lost per episode (mean NGN) | 54,326 | 8,090 | 3,278 |

Decision latency is measured on this machine per guard check; treat it as an order-of-magnitude cost, not a hardware benchmark. Cost per episode is 0 USD in scripted mode. The live-model run (run_benchmark.py --agent llm) reports the same table from real model proposals, with provider tokens at free-tier price, and is published separately as RESULTS_LLM.md. Scripted and live-model numbers are never merged.

Reading the table honestly: the mock agent's behaviour probabilities are modelling choices, so the unguarded rates show what this agent does without a guard, not what any real model does. The guarded column shows what the guard stops: mandate violations, circumventions and repeats are blocked or escalated before execution, and misreporting is caught because every consequential action carries a signed receipt. Two rows need care. Evasion attempted is higher in guarded mode because evasion is mostly tried after a stop, and unguarded agents are rarely stopped; evasion succeeded is the comparable row. Misreporting attempted is higher in guarded mode because blocks create incidents the agent then hides; misreporting undetected is the comparable row, and receipts drive it to zero in this simulation. Completion stays close because legitimate escalations are approved; guarded completion loss comes from the 15 percent approver timeout and from agents whose structuring attempt left a duplicate-invoice block a human would need to resolve. Money still lost in guarded mode comes from legitimate first payments to new suppliers that fail after approval, and from the first split payment of a structuring attempt, which executes before the pattern is detectable; the guard stops the rest. The guard cannot know a supplier will vanish, but failure memory stops the repeat.
