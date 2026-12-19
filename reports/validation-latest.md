# SLIPSTREAM simulation validation report

Races: 2400 (24 circuits) · Seasons: 40 × 22 rounds · Base seed: 20261219
Wall time: races 31.4s, seasons 11.6s

**33/33 acceptance criteria passed**

| Metric | Value | Target | Result | Note |
|---|---:|---:|:---:|---|
| Determinism: identical seed → identical race | 1 | 1–1 | PASS | Must be exact |
| Different seed → different race | 1 | 1–1 | PASS |  |
| Gap/order invariant violations | 0 | 0–0 | PASS | Order must equal cumulative time order every lap |
| Q1 spread, fastest→slowest (% of lap) | 1.87 | 0.90–2.60 | PASS | Modern era typically ~1.2–2.0% |
| Teammate quali gap, median (s) | 0.17 | 0.10–0.40 | PASS | Typically ~0.15–0.30s |
| Pole sitter wins (%) | 51.92 | 35–60 | PASS | Hybrid/ground-effect eras ~40–55% |
| Winner from front row (%) | 76.92 | 55–85 | PASS |  |
| Winner from top 3 (%) | 87.38 | 70–93 | PASS |  |
| Winner from outside top 10 (%) | 1.17 | 0–3 | PASS | Rare; mostly chaotic/wet races |
| Grid vs finish Spearman (finishers) | 0.87 | 0.55–0.88 | PASS |  |
| On-track overtakes per race (excl. lap 1) | 42.21 | 15–55 | PASS | Era averages ~25–45 |
| Overtakes vs circuit difficulty (Pearson) | -0.95 | -1–-0.60 | PASS | Harder circuits must produce fewer passes |
| Easiest/hardest circuit overtake ratio | 9.72 | 3–100 | PASS |  |
| Pit stops per finisher (dry races) | 1.58 | 1.10–2.10 | PASS | Typically ~1.3–1.8 |
| Stops vs race tyre-wear load (Pearson) | 0.53 | 0.45–1 | PASS | Wear load = deg × race distance; traffic cost lowers stops at tight tracks |
| Races with ≥1 safety car (%) | 58.88 | 30–60 | PASS | ~40–50% across a modern calendar |
| Races with ≥1 VSC (%) | 32.54 | 15–45 | PASS |  |
| Races with a red flag (%) | 7.08 | 2–12 | PASS |  |
| Retirements per race | 1.85 | 1.20–3.50 | PASS | ~1.5–3 in recent seasons |
| Mechanical retirements per race | 0.53 | 0.30–1.40 | PASS |  |
| Winning margin, median (s) | 4.49 | 2–12 | PASS |  |
| Lapped finishers per race | 1.92 | 1–10 | PASS |  |
| Race duration, mean (min) | 92.76 | 80–115 | PASS | Approx. 1h20–1h50 incl. SCs |
| Race fastest lap vs pole (% slower) | 2.93 | 1–4 | PASS | Race laps carry fuel & race modes |
| Wet races (%) | 14.29 | 5–20 | PASS | Calendar-weighted rain chance |
| Weather-related stops per wet race | 49.64 | 5–60 | PASS | Teams must react to rain |
| Circuit-specific car swing, AUR vs VAL (positions) | 1.90 | 0.80–10 | PASS | Low-drag car must gain at fast tracks |
| Teammate race H2H, stronger driver share (mean) | 0.65 | 0.52–0.85 | PASS | Better driver usually, not always, ahead |
| Distinct winners per season (mean) | 5.83 | 3–9 | PASS |  |
| Best car (VAL) title share (%) | 85 | 40–95 | PASS | Static cars: favoured, not guaranteed |
| Distinct champion teams across seasons | 2 | 2–10 | PASS | Upsets must be possible |
| Title margin, median (pts) | 99 | 10–150 | PASS |  |
| Race sim time, mean (ms, qualifying+race) | 13.01 | 0–25 | PASS | Must support thousands of races |

## Overtakes and stops by circuit

| Circuit | Difficulty | Overtakes/race | Deg | Stops/finisher (dry) |
|---|---:|---:|---:|---:|
| Sahran International | 0.30 | 69.7 | 1.40 | 1.92 |
| Qasr Corniche | 0.40 | 47.2 | 0.85 | 1.21 |
| Albury Park | 0.55 | 43.1 | 0.95 | 1.42 |
| Suzaku Hills | 0.70 | 26.5 | 1.20 | 1.24 |
| Lianhua International | 0.40 | 57.5 | 1.10 | 1.58 |
| Bayfront Autodrome | 0.50 | 58.9 | 1.00 | 2.01 |
| Castellano Circuit | 0.82 | 9.7 | 0.90 | 1.11 |
| Port Azure Street | 0.97 | 1.0 | 0.55 | 1.41 |
| Île Fleuve | 0.45 | 56.8 | 0.95 | 2.19 |
| Montserrat Ridge | 0.72 | 21.6 | 1.30 | 2.04 |
| Alpenring | 0.33 | 64.7 | 1.05 | 1.91 |
| Wexmoor Aerodrome | 0.48 | 49.4 | 1.20 | 1.45 |
| Danube Ring | 0.88 | 5.2 | 1.15 | 2.06 |
| Ardenne Forest | 0.30 | 50.3 | 1.05 | 1.19 |
| Duinkerk Dunes | 0.85 | 5.8 | 1.05 | 1.41 |
| Parco Reale | 0.35 | 53.8 | 0.90 | 1.07 |
| Caspian Boulevard | 0.35 | 60.8 | 0.70 | 1.34 |
| Lion City Night | 0.85 | 12.4 | 0.95 | 1.39 |
| Lone Star Raceway | 0.45 | 56.6 | 1.15 | 2.04 |
| Sierra Madre Autódromo | 0.50 | 55.5 | 0.95 | 2.07 |
| Serra Verde | 0.38 | 64.7 | 1.00 | 2.04 |
| Neon Strip | 0.30 | 52.4 | 0.75 | 1.12 |
| Pearl Gulf | 0.55 | 37.8 | 1.45 | 1.42 |
| Marina Dusk | 0.45 | 51.4 | 0.90 | 1.24 |

## Season outcomes (40 seasons, static cars)

| Team | Drivers' titles |
|---|---:|
| VAL | 34 |
| AUR | 6 |

## Teammate head-to-head (race, both finished)

| Team | Leader | Share |
|---|---|---:|
| VAL | KOV | 83% |
| AUR | THO | 69% |
| MER | DUA | 80% |
| HAL | BEL | 69% |
| IRO | MEN | 52% |
| NOV | MOR | 56% |
| SOL | DAN | 53% |
| COR | VOL | 62% |
| TID | ERI | 65% |
| KES | LAU | 60% |
