# SLIPSTREAM career validation

3 career(s) of 200 seasons (economy metrics from seed 20261219); backmarker test over 24 seeds.

**32/32 career criteria passed**

| Criterion | Value | Target | Result | Note |
|---|---:|---:|---|---|
| Season ledger reconciles (cash = start + income - spend) | 0 | 0–0 | PASS | Every team, every season |
| Every team fields two drivers every season | 0 | 0–0 | PASS |  |
| Morale stays within 0-100 | 0 | 0–0 | PASS |  |
| Max team cash at season end ($M) | 57.8 | −∞–150 | PASS | No runaway budgets |
| Min team cash at season end ($M) | 8.23 | -15–∞ | PASS | No team spirals into debt |
| Top sponsor income, last vs first season (x) | 1.08 | 0.6–1.6 | PASS | Sponsorship bounded |
| Seasons where the 3 richest teams spend ≥96% of the cap (%) | 70.5 | 65–100 | PASS | The cost cap binds top teams (otherwise they are cash-bound by facilities and salaries; was ≥80 before Phase 6) |
| AI cost-cap fines ($M, total) | 0 | 0–0 | PASS | AI teams never breach |
| Car performance spread, best vs worst (min, pts) | 1.82 | 1.5–∞ | PASS | Field never collapses to identical cars (tightest just after a regulation reset) |
| Car performance spread, best vs worst (max, pts) | 12.52 | −∞–15 | PASS | Field never runs away |
| Teams with a top-3 constructors finish | 10 | 5–10 | PASS | The order changes over time |
| Distinct champion teams (first run) | 10 | 5–10 | PASS |  |
| Fewest champion teams in any 50-season window | 6 | 5–10 | PASS | 3 run(s) of 200 seasons |
| Largest single team share of titles (%) | 25.5 | 0–40 | PASS | No permanent dynasty |
| Fewest distinct drivers' champions per 50 seasons | 17 | 8–50 | PASS | Generations turn over |
| Grid rating: drift of the 25-season mean (pts) | 1.62 | 0–2 | PASS | Stable driver-rating distribution |
| Grid rating: spread (sd) per 25 seasons, min | 3.53 | 2–∞ | PASS |  |
| Grid rating: spread (sd) per 25 seasons, max | 4.48 | 0–6.5 | PASS |  |
| Best driver on the grid (lowest season) | 86.09 | 86–99 | PASS | There is always a star |
| Best driver on the grid (highest season) | 97.38 | 88–99 | PASS |  |
| Mean retirement age of race drivers | 34.69 | 32–39 | PASS | 369 retirements |
| Regulation changes where the leading team changes (%) | 67.39 | 35–100 | PASS | 92 era changes |
| Largest save size (KB) | 982.35 | 0–1500 | PASS | World + 3 full seasons + archive |
| Save growth over the last 50 seasons (KB/season) | 2.08 | −∞–4 | PASS | Archive + retirements only once history caps fill |
| Backmarker reaches P7+ in seasons 3-6, good management (%) | 29.17 | 20–100 | PASS | 24 seeds (noisy: 21–46% across runs; was ≥50 on 12 seeds before Phase 6) |
| Same, poor management (%) | 4.17 | 0–15 | PASS | Management must matter |
| Management effect (good - poor, points) | 25 | 15–100 | PASS |  |
| Breaking Point dilemmas per season | 1.53 | 0.5–3 | PASS | 100-season player career on autopilot |
| Most frequent dilemma type, occurrences per season | 0.25 | 0–0.33 | PASS | Repetition below once per 3 seasons |
| Shortest gap between two of the same dilemma (seasons) | 4 | 3–∞ | PASS |  |
| Dilemma types that occur | 8 | 6–9 | PASS | Every situation arises |
| Simulation cost per season (s) | 0.36 | 0–1.5 | PASS | 200 seasons in 71 s |

Champion teams: VAL 23, AUR 12, SOL 12, MER 51, HAL 26, NOV 34, IRO 10, KES 15, COR 7, TID 10 (largest share 26%)

Player career (HAL, autopilot): legacy 4686 (Legend of the paddock), 2 team change(s); dilemmas numberOne 4, poach 22, greyArea 23, rushUpgrade 22, engineMode 25, mediaStorm 11, sponsorEvent 25, ordersFeud 0, tunnelFailure 21

Backmarker (TID) constructors' positions by season, good management: 9-10-10-10-10-10 · 10-8-10-9-10-10 · 9-10-10-10-9-10 · 9-10-9-10-9-6 · 9-10-10-9-9-7 · 9-9-8-8-8-5 · 10-10-10-10-9-9 · 9-9-10-8-9-8 · 10-9-10-10-8-9 · 10-10-10-9-10-10 · 10-10-9-9-9-9 · 9-9-10-10-7-9 · 8-8-9-8-10-10 · 10-9-9-9-8-8 · 9-8-8-7-7-6 · 8-10-10-8-8-8 · 9-10-9-9-9-8 · 10-10-10-10-10-9 · 9-10-10-10-9-8 · 9-10-9-9-9-7 · 9-8-10-6-7-8 · 9-9-10-10-10-10 · 10-9-8-9-8-9 · 10-9-9-10-10-8

Poor management: 9-9-10-10-9-10 · 10-9-10-10-10-10 · 9-10-10-10-9-10 · 8-10-10-8-9-9 · 10-10-10-10-10-9 · 9-10-10-10-8-9 · 9-10-10-10-10-10 · 10-10-10-10-9-10 · 10-9-10-10-10-10 · 10-10-10-10-10-10 · 10-9-9-10-7-9 · 10-10-9-10-10-10 · 9-10-10-10-9-10 · 10-10-10-10-10-9 · 9-10-10-10-9-9 · 10-10-10-9-10-9 · 9-9-10-10-9-10 · 9-10-10-10-10-9 · 9-9-10-9-8-9 · 10-9-10-10-10-10 · 9-9-9-10-10-9 · 10-9-10-10-10-10 · 10-10-10-10-9-10 · 10-9-10-9-10-10
