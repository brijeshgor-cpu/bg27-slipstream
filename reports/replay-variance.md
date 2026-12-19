# Strategy Replay: counterfactual variance

240 weekends (all circuits, every team), recommended plan vs the next-best option, 12 alternative seeds each. 80 s.

| Measure | Value |
|---|---:|
| Re-run of the race as raced reproduces it exactly (%) | 100.00 |
| Same seed, different plan: absolute position change of that driver (mean) | 1.48 |
| Same seed, different plan: races where that driver's position changes (%) | 47.50 |
| Same seed, different plan: other cars finishing elsewhere (mean) | 5.72 |
| Luck: sd of the same plan's position over 12 alternative seeds (mean) | 3.63 |
| Decision: absolute difference of the two plans' average positions | 0.62 |
| Same-seed verdict contradicts the 12-seed verdict (%) | 49.04 |

Reading: a single replay shows what a different call would have done *in that race*. Because luck (lap noise, mistakes, failures, safety-car timing) is often larger than the gap between two sensible plans, the 12-seed comparison is what judges the decision; the UI shows both.
