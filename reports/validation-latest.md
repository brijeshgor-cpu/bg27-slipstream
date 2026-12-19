# SLIPSTREAM simulation validation report

Races: 2400 (24 circuits) · Seasons: 40 × 22 rounds · Base seed: 20261219
Wall time: races 25.8s, seasons 11.2s

**36/36 acceptance criteria passed**

| Metric | Value | Target | Result | Note |
|---|---:|---:|:---:|---|
| Determinism: identical seed → identical race | 1 | 1–1 | PASS | Must be exact |
| Different seed → different race | 1 | 1–1 | PASS |  |
| Gap/order invariant violations | 0 | 0–0 | PASS | Order must equal cumulative time order every lap |
| Q1 spread, fastest→slowest (% of lap) | 1.87 | 0.90–2.60 | PASS | Modern era typically ~1.2–2.0% |
| Teammate quali gap, median (s) | 0.17 | 0.10–0.40 | PASS | Typically ~0.15–0.30s |
| Pole sitter wins (%) | 44.33 | 35–60 | PASS | Hybrid/ground-effect eras ~40–55% |
| Winner from front row (%) | 68.71 | 55–85 | PASS |  |
| Winner from top 3 (%) | 80.50 | 70–93 | PASS |  |
| Winner from outside top 10 (%) | 2.04 | 0–3 | PASS | Rare; mostly chaotic/wet races |
| Grid vs finish Spearman (finishers) | 0.83 | 0.55–0.88 | PASS |  |
| On-track overtakes per race (excl. lap 1) | 45.58 | 15–55 | PASS | Era averages ~25–45 |
| Overtakes vs circuit difficulty (Pearson) | -0.95 | -1–-0.60 | PASS | Harder circuits must produce fewer passes |
| Easiest/hardest circuit overtake ratio | 7.12 | 3–100 | PASS |  |
| Pit stops per finisher (dry races) | 1.56 | 1.10–2.10 | PASS | Typically ~1.3–1.8 |
| Stops vs race tyre-wear load (Pearson) | 0.55 | 0.45–1 | PASS | Wear load = deg × race distance; traffic cost lowers stops at tight tracks |
| Races with ≥1 safety car (%) | 49.88 | 30–60 | PASS | ~40–50% across a modern calendar |
| Races with ≥1 VSC (%) | 42.04 | 15–45 | PASS |  |
| Races with a red flag (%) | 7.17 | 2–12 | PASS |  |
| Retirements per race | 1.90 | 1.20–3.50 | PASS | ~1.5–3 in recent seasons |
| Mechanical retirements per race | 0.53 | 0.30–1.40 | PASS |  |
| Winning margin, median (s) | 6.20 | 2–12 | PASS |  |
| Lapped finishers per race | 3 | 1–10 | PASS |  |
| Race duration, mean (min) | 92.34 | 80–115 | PASS | Approx. 1h20–1h50 incl. SCs |
| Race fastest lap vs pole (% slower) | 2.85 | 1–4 | PASS | Race laps carry fuel & race modes |
| Wet races (%) | 14.29 | 5–20 | PASS | Calendar-weighted rain chance |
| Weather-related stops per wet race | 49.44 | 5–60 | PASS | Teams must react to rain |
| Weather stops on the busiest lap (% of the race's weather stops, median) | 25 | 10–40 | PASS | Teams must not all react on the same lap |
| SC races with lapped cars where cars unlap (%) | 45.62 | 30–100 | PASS | Lapped cars are waved past before restarts |
| Blue-flag time lost per lapped finisher (s) | 5.56 | 1–30 | PASS | Being lapped costs time |
| Circuit-specific car swing, AUR vs VAL (positions) | 1.83 | 0.80–10 | PASS | Low-drag car must gain at fast tracks |
| Teammate race H2H, stronger driver share (mean) | 0.60 | 0.52–0.85 | PASS | Better driver usually, not always, ahead |
| Distinct winners per season (mean) | 6.55 | 3–9 | PASS |  |
| Best car (VAL) title share (%) | 85 | 40–95 | PASS | Static cars: favoured, not guaranteed |
| Distinct champion teams across seasons | 2 | 2–10 | PASS | Upsets must be possible |
| Title margin, median (pts) | 68.50 | 10–150 | PASS |  |
| Race sim time, mean (ms, qualifying+race) | 10.71 | 0–25 | PASS | Must support thousands of races |

## Overtakes and stops by circuit

| Circuit | Difficulty | Overtakes/race | Deg | Stops/finisher (dry) |
|---|---:|---:|---:|---:|
| Sahran International | 0.30 | 68.4 | 1.40 | 1.88 |
| Qasr Corniche | 0.40 | 50.0 | 0.85 | 1.21 |
| Albury Park | 0.55 | 48.1 | 0.95 | 1.39 |
| Suzaku Hills | 0.70 | 29.0 | 1.20 | 1.22 |
| Lianhua International | 0.40 | 64.5 | 1.10 | 1.60 |
| Bayfront Autodrome | 0.50 | 59.7 | 1.00 | 1.94 |
| Castellano Circuit | 0.82 | 11.4 | 0.90 | 1.09 |
| Port Azure Street | 0.97 | 2.0 | 0.55 | 1.37 |
| Île Fleuve | 0.45 | 61.9 | 0.95 | 2.10 |
| Montserrat Ridge | 0.72 | 24.6 | 1.30 | 2.05 |
| Alpenring | 0.33 | 70.9 | 1.05 | 1.87 |
| Wexmoor Aerodrome | 0.48 | 52.2 | 1.20 | 1.45 |
| Danube Ring | 0.88 | 6.5 | 1.15 | 2.06 |
| Ardenne Forest | 0.30 | 56.9 | 1.05 | 1.15 |
| Duinkerk Dunes | 0.85 | 11.7 | 1.05 | 1.43 |
| Parco Reale | 0.35 | 58.6 | 0.90 | 1.07 |
| Caspian Boulevard | 0.35 | 59.8 | 0.70 | 1.29 |
| Lion City Night | 0.85 | 15.1 | 0.95 | 1.33 |
| Lone Star Raceway | 0.45 | 59.3 | 1.15 | 2.01 |
| Sierra Madre Autódromo | 0.50 | 60.8 | 0.95 | 2.05 |
| Serra Verde | 0.38 | 69.9 | 1.00 | 2.06 |
| Neon Strip | 0.30 | 55.1 | 0.75 | 1.10 |
| Pearl Gulf | 0.55 | 42.3 | 1.45 | 1.43 |
| Marina Dusk | 0.45 | 55.1 | 0.90 | 1.22 |

## Season outcomes (40 seasons, static cars)

| Team | Drivers' titles |
|---|---:|
| VAL | 34 |
| AUR | 6 |

## Teammate head-to-head (race, both finished)

| Team | Leader | Share |
|---|---|---:|
| VAL | KOV | 75% |
| AUR | THO | 62% |
| MER | DUA | 72% |
| HAL | BEL | 62% |
| NOV | MOR | 53% |
| IRO | MEN | 52% |
| SOL | DAN | 52% |
| COR | VOL | 59% |
| TID | ERI | 60% |
| KES | LAU | 55% |
