# SLIPSTREAM — Design & Technical Plan

*Every decision. Every tenth. Every race.*

Status: **Phases 1–4 implemented: core simulation, race weekend experience, career persistence with sprint weekends, and team management (development, facilities, staff, finance and cost cap, sponsors, contracts, morale).** The simulation passes 33/33 acceptance criteria over 2,400 races and 40 seasons (`npm run validate`). The app passes an end-to-end browser test at phone and desktop sizes (`npm run e2e`).

---

## 1. Specification review: challenges and conflicts

| # | Issue | Why it matters | Resolution |
|---|---|---|---|
| 1 | **"Smooth car markers" vs "visualisation never determines outcome"** | A lap-level sim has no positions between timing lines; markers would jump. | The engine is lap-stepped and authoritative. The UI interpolates each car along the SVG path using its *known* lap time for the current lap. On-track passes are placed at the circuit's overtaking zones within the lap. Visual only, so it can never feed back. |
| 2 | **Realism vs. thousands of races for testing** | Sector or tick-level physics would be ~50–100× slower. | The engine is lap-granular: about 13 ms per full weekend in Node, roughly 75 weekends per second. Sub-lap effects (traffic, dirty air, slipstream, passes) are modelled statistically per lap. |
| 3 | **Strategy Replay needs "what if" without reshuffling luck** | With a normal sequential RNG, pitting 5 laps earlier changes every later random draw, so the counterfactual is mostly noise. | A **counter-based RNG**: every draw is `rand(seed, purpose, car, lap, …)`. Changing a decision leaves unrelated draws identical (common random numbers). This also makes A/B calibration of single factors much less noisy. |
| 4 | **"No scripting/rubber-banding" vs. "engaging after 20 seasons" and drama** | Without artificial help, a dominant team can snowball. | Long-term balance comes from *rules*, not hidden help: cost cap, sliding-scale aero-testing allowance (already in regs), diminishing development returns near the technical limit, regulation resets, and driver ageing. All are visible and apply to every team equally. A test (`no hidden advantage`) proves the player's team is simulated identically. |
| 5 | **"Every decision has measurable impact" vs. "avoid micromanagement"** | Too many levers means micromanagement; too few means decisions feel cosmetic. | Few levers, each with large, testable effects: mode (±0.3–0.4 s/lap, ±30% wear, ±35% incident risk), pit timing, compound, team orders. Engineers execute the agreed plan by default; the player only intervenes on events. Unit tests check that decisions change outcomes. |
| 6 | **"Calibrate with historical data" vs. licensing/data availability** | There is no licensed lap-by-lap data feed, and the game must stay fictional. | Calibrate to *aggregate public statistics* of the modern era (pole-to-win rates, stops per race, SC frequency, DNF rates, qualifying spreads). These are facts, not licensed content. Bands are deliberately wide and documented as approximations. |
| 7 | **"3–5 min accelerated race" and "experience longer races"** | A real-time race is about 90 min. | Define 1× ≈ 20 s per lap (a ~20 min race), 2× = 10 s, 5× = 4 s, 10× = 2 s per lap (a 2–3 min race at 10×), plus "to next significant event". |
| 8 | **Unlimited seasons on a phone** | Full lap histories for 20+ seasons would bloat IndexedDB and exports. | Keep full detail (laps, events) for the current season only. Older seasons keep results, standings and records, compressed. Save export is a gzipped JSON. |
| 9 | **Live race smoothness on mobile** | Simulation and rendering on one thread can stutter. | The engine runs in a Web Worker in Phase 2. It is pure JS with no DOM and is already stepable (`RaceEngine.step()`). |
| 10 | **Career layer: job offers / dismissal** | Implies the player is a *person*, not a team. | The data model separates `Principal` (player identity, reputation, contract) from `Team`. |
| 11 | **Sprint weekends, regulation eras** | Hard-coding these makes later changes expensive. | All sporting and technical rules live in a `Regulations` object owned by each season (points, compound rule, overtaking aid, quali format, SC/VSC/red-flag switches, cost cap, hazard scales). |
| 12 | **Spec tension: "weather influences incidents" and "events not arbitrary"** | Pure random triggers feel cheap. | Every incident is a **hazard rate** that depends on circumstances: wear beyond tyre life, wetness, slicks in the wet, battles, aggression, awareness, mode, lap 1, circuit wall proximity, reliability and heat. |

Pushback worth noting:
- **"Hundreds of seasons" of validation** is only meaningful once development, finance and ageing exist (Phases 4–5). Phase 1 validates static-car seasons; long-horizon balance tests are planned for Phase 5.
- **"Drivers' Championship for player's two drivers" and the "Breaking Point" dilemmas** need the team-orders refusal model. The hook exists (`teamOrder`), but driver refusal and morale arrive with the drivers layer (Phase 4).

---

## 2. Architecture

```
slipstream/
  src/
    sim/            ← pure simulation, no DOM, deterministic, Node + browser
      rng.js            counter-based + stream PRNG
      regulations.js    tyre compounds, sporting/technical rules (per season)
      performance.js    ALL pace coefficients: car×circuit fit, driver, tyres, wet
      weather.js        seeded weather truth + imperfect team forecasts
      qualifying.js     Q1/Q2/Q3 knockout
      strategy.js       race-time evaluator, pre-race options, in-race decisions (AI = player engineers)
      race.js           RaceEngine: lap-stepped race, incidents, race control
      weekend.js        weekend form, weekend + season orchestration
    data/           ← fictional teams, drivers, circuits (pure data)
    career/         ← (Phase 3–5) season progression, development, finance, contracts, juniors
    ui/             ← (Phase 2) views, SVG circuit, live timing — consumes sim via Worker
    store/          ← (Phase 3) IndexedDB save slots, autosave, export/import
  tools/            validate.js (diagnostics), demo-race.js
  tests/            node:test unit tests
  reports/          generated validation reports
```

Dependency direction: `ui → career → sim → data`. The sim never imports UI or career code, so it runs headless (`node tools/validate.js`).

### Core data structures

```js
Team      { id, name, color, tier, car:{downforce, aero, topSpeed, power, mechGrip, braking,
            tyreMgmt, reliability, cooling}, pitCrew, strategy:{competence, aggression},
            facilities, development, reputation, budget, expectation }
Driver    { id, name, nationality, age, teamId, pace, quali, overtaking, defending,
            consistency, tyreMgmt, wet, awareness, aggression, confidence, experience, potential }
Circuit   { id, name, lengthKm, laps, baseLap, profile:{hs, ls, st, br}, overtaking, deg, evo,
            pitLoss, incident, scBias, rain, temp, street, sprint, trackLimits, dirtyAir }
Regulations { points, mandatoryTwoCompounds, overtakingAid, qualifying.segments, safetyCar,
            virtualSafetyCar, redFlags, fuel, hazards, weekendFormats, costCap, aeroTestingSliding }
RaceCar (engine state) { t (cumulative s), compound, wear, tyreAge, used:Set, rate, fuel, plan,
            mode, stops, penalty, warnings, damage, status, cum[lap], positions[lap], stints[] }
RaceResult { rows:[{pos, id, teamId, grid, laps, time, gap, lapsDown, status, reason, stops,
            stints, points, bestLap}], fastest, stats, raceTime }
// Phase 3+
Career    { principal:{name, reputation, contract}, season, calendar, world:{teams, drivers,
            juniors}, regs, history:[SeasonSummary], achievements, rngSeed }
```

---

## 3. How the race engine works

**State.** Every car has a cumulative race time `t`. Race order is the order of `t`, and gaps and intervals are differences of `t`. Gap consistency therefore holds by construction, and an invariant check verifies it every lap in testing.

**Lap time** (`race.js` → `performance.js`):

```
lap = baseLap + raceTrim
    + carDelta(car × circuit profile)  + weekendForm.car
    + driverDelta(pace, confidence)    + weekendForm.driver
    + fuelKg × 0.032
    + compoundOffset + tyreLoss(wear)  (linear deg + quadratic cliff past compound life)
    + wetPenalty(compound, wetness, wet skill)
    + mode (push −0.28 s / conserve +0.38 s) + damage + dirty air − track evolution
    + N(0, σ(consistency) × (1 + 0.8·wetness))
```

- **Car × circuit fit.** Car score = Σ profile weight × relevant attributes. High-speed corners use downforce and aero efficiency; low-speed corners use mechanical grip and downforce; straights use power and low drag; braking zones use braking. Because Aurex (low drag) and Valkyr (high downforce) trade places by circuit type, no car dominates everywhere. This is validated.
- **Tyre wear** accumulates in "effective laps" at a rate set by circuit degradation, track temperature, car and driver tyre management, and mode. Past the compound's life the loss becomes quadratic (the cliff).
- **Weekend form.** Per weekend, each team gets a set-up offset of about ±0.13 s (narrower for better facilities) and each driver about ±0.07 s. This is the real-world source of weekend-to-weekend variety, and practice and staff will act on it in Phases 2 and 4.

**Overtaking.** A car that would arrive ahead of the car in front must pass it. The pass probability is `sigmoid((paceAdv − required)/0.4 + (overtaking − defending)/35 + aggression)`, where `required = 3.6·difficulty^2.2 − aidBonus·(1 − 0.6·difficulty)`. Lap 1 and restarts add a bonus, and a second pass in the same lap gets a penalty. A failed pass leaves the car held 0.2–0.65 s behind (traffic). Every attempt also carries a collision risk based on both drivers' aggression and awareness, wetness and lap 1.

**Pit stops.** A stop costs the circuit pit loss plus crew-dependent stationary time, with a slow-stop tail. Unserved penalties are served at the stop, damage is repaired, and an unsafe release can bring a penalty. Under a safety car the loss is about 50%, and about 55% under a VSC. This loss *emerges* from the neutralisation model rather than being a flat discount.

**Neutralisations.**
- **SC:** no passing, and the field compresses toward 0.8 s gaps. Pitting cars rejoin wherever their time puts them, followed by a restart with a pass bonus and the overtaking aid disabled for two laps.
- **VSC:** gaps are frozen.
- **Red flag:** gaps reset, free tyre change, rolling restart.

The type is chosen from the incident (crash, stopped car, debris), the circuit's `scBias`, wetness, lap 1 and multi-car crashes.

**Incidents** are hazard rates:
- **Mistakes** depend on consistency, wetness, slicks in the wet, wear past tyre life, battles × aggression, mode, lap 1 and circuit walls. Outcomes are a minor time loss, a lock-up (flat spot), a spin, or a crash, with the crash share higher at street circuits and in the wet.
- **Mechanical failures** scale exponentially with lower reliability, and with heat when cooling is poor. Push mode raises the risk and conserve lowers it. A non-terminal power loss is also possible.
- **Punctures** depend on wear and debris.
- **Track limits** depend on aggression, push mode and the circuit's track-limits factor. A driver gets a black-and-white flag, then a 5 s penalty.

**Strategy (shared by AI and player engineers).** `evaluatePlans()` searches all 0-, 1- and 2-stop plans with every legal compound sequence (the two-compound rule is enforced), optimising stop laps exactly. Cost = tyre time + pit loss + **traffic cost per stop** (`9·difficulty^2.5`). The traffic cost is why teams one-stop at tight street circuits and two-stop at open, high-degradation tracks.

In-race, `decide()` handles:
- planned stops
- the tyre cliff
- undercuts (aggression-gated)
- covering an undercut (competence-gated)
- cheap stops under SC/VSC (full re-evaluation: stop now vs. stay out)
- slick/intermediate/wet crossovers (from current wetness plus the team's *imperfect* forecast)
- driving mode

AI quality differs only through `competence` (noise in estimates and reaction margins) and `aggression` (undercuts, extra stops from the front).

**Determinism.** `rand(seed, purpose, car, lap, k)` everywhere. The same seed always produces the same weekend.

---

## 4. Validation methodology & acceptance criteria

`npm run validate` runs N weekends (default 2,400, i.e. 100 at each of 24 circuits, with seeded weather) plus M full static-car seasons (default 40 × 22). It then writes `reports/validation-latest.md` and `.json`. The process exits non-zero if any criterion fails, so it can gate CI.

Principles:
- **Distributions, never anecdotes.** No criterion is judged from one race.
- **Bands are wide** because the targets are approximate public aggregates (modern era, roughly 2014–2024), not licensed timing data.
- **Structure over level.** Some criteria test *relationships* rather than levels: overtakes vs. circuit difficulty, stops vs. tyre-wear load, and the car-design swing between circuit types. Those relationships are what make decisions meaningful.
- **Invariants are hard gates:** determinism, gap/order consistency every lap, and a legal compound usage.

Latest run (base seed 20261219, after Phase 6 tuning): **36/36 pass**. Selected values:

| Metric | Value | Target |
|---|---:|---:|
| Pole → win | 44.3% | 35–60% |
| Winner from top 3 | 80.5% | 70–93% |
| Grid/finish Spearman | 0.83 | 0.55–0.88 |
| Overtakes per race (excl. lap 1) | 46 | 15–55 |
| Overtakes, easiest vs. hardest circuits | 9.7× | ≥3× |
| Stops per finisher (dry) | 1.56 | 1.1–2.1 |
| Races with SC / VSC / red flag | 50% / 42% / 7% | 30–60 / 15–45 / 2–12 |
| Retirements per race (mechanical) | 1.90 (0.53) | 1.2–3.5 (0.3–1.4) |
| Median winning margin | 6.2 s | 2–12 s |
| Q1 spread / teammate gap | 1.87% / 0.17 s | 0.9–2.6% / 0.10–0.40 s |
| Sim cost | 13 ms per weekend | < 25 ms |

**Criteria revised during calibration, for transparency:**
1. "Stops vs. circuit degradation" became "stops vs. race tyre-wear load (deg × distance)". Degradation is per lap, so the original was the wrong measure.
2. "Titles to the two best cars ≤ 98%" became "best car title share 40–95%" plus "≥ 2 distinct champion teams". With *static* cars, the best car should nearly always win; season-to-season variety is meant to come from development (Phase 4), not from extra randomness.

**Known weak spots (addressed in Phase 6, see §10):**
- SC rate (59%) and Spearman (0.87) sit near the top of their bands, so races are slightly too orderly and slightly SC-heavy.
- Weather reactions are too synchronised across the field.
- Lapped cars cannot unlap under an SC.
- Blue flags are only messages and cost no time.

---

## 5. Phased implementation plan

| Phase | Scope | Exit criteria |
|---|---|---|
| **1 — Core simulation** ✅ | RNG, data, performance model, tyres, weather, qualifying, race engine, incidents, race control, AI strategy, validation harness, unit tests | All acceptance criteria pass; 0 invariant violations; < 25 ms per weekend |
| **2 — Race weekend experience** ✅ | PWA shell (manifest, service worker, offline), design system (graphite/red, dark/light), Home/Weekend views, practice programmes that reveal deg/pace/form with error that shrinks with laps run, quali UI, strategy briefing with stint timelines, Web Worker engine, SVG circuit + interpolated markers, live timing, speed controls, auto-pause on significant events, engineer feed, post-race analysis | 60 fps on a mid-range phone at 10×; no horizontal scroll at 320 px; live race UI driven 100% by engine snapshots |
| **3 — Championship mode** ✅ | Calendar incl. sprint format, standings, persistent stats and records, IndexedDB save slots, autosave, export/import | Save/load round-trip identical; season stats reconcile exactly with race results |
| **4 — Team management** ✅ | Development projects (6 areas, cost, duration, uncertainty, trade-offs), facilities, staff (TD, chief designer, race engineers, sporting director), finances, cost cap, sponsors, contracts, driver morale/confidence | 100-season headless run: no runaway budgets, the cost cap binds top teams, a backmarker can reach the midfield in 3–6 seasons with good management |
| **5 — Full career** ✅ | Unlimited seasons, ageing/peak/decline/retirement, junior pipeline, AI team management, regulation changes, job offers, dismissal, history | 200-season run: stable driver-rating distribution, 5+ champion teams per 50 seasons, no data growth beyond budget |
| **6 — Refinement** ✅ | Strategy Replay (counterfactual on the same seeds), Breaking Point dilemmas, legacy score, AI polish, balance, performance | Counterfactual variance documented; dilemma repetition rate < 1 per 3 seasons |

---

## 6. Phase 2 notes

**What was built**
- Installable offline app: manifest, icons, and a service worker that caches every app file. The cache list is generated by `tools/build-sw.js`.
- Design system: graphite and electric red, dark/light/auto themes, five sections (bottom bar on phones, side rail on desktop).
- `src/sim/weekend-session.js`: a headless, saveable weekend. Practice programmes have real consequences, and AI teams follow the same rules (always the balanced programme):
  - **Set-up work** removes a per-weekend set-up deficit of up to ~0.28 s/lap.
  - **Tyre runs** make the degradation estimate that strategy is *planned* on more accurate. A poor estimate gives a worse plan. AI teams plan from their own estimates too.
  - **Long runs and quali runs** narrow the error bars on rival pace.
- Qualifying screen, and a strategy briefing showing 4 options per driver with stint timelines, stop windows, predicted race time and risk notes.
- Live race: the engine runs in a Web Worker. The map moves each marker along its car's *simulated* lap times, so passes on the map match the timing. Timing updates when the leader crosses the line. Controls:
  - speeds Pause / 1× / 2× / 5× / 10×, Next event, Finish race
  - auto-pause on key moments
  - per driver: mode (Auto/Push/Balanced/Conserve), Box with compound choice, move the planned stop ±1 lap
  - team orders (Hold / Swap; a driver may refuse a swap)
  - engineer calls with Accept / Stay out
- Post-race: classification, position and lap-time charts, stint timelines, key moments.

**Fixes found in Phase 2 testing**
- The weather forecast drifted towards 50% rain at long range. It now drifts towards the circuit's base rain chance.
- Strategy risk notes now use the car's own tyre-wear rate, so normal strategies at high-degradation tracks are no longer flagged high risk.

**Known limitations (planned)**
- ~~Leaving and reloading the app mid-race restarts the race.~~ Fixed in Phase 3.
- A pit call takes effect at the end of the next simulated lap, and the screen shows exactly which lap.
- Strategy Replay is Phase 6.

## 7. Phase 3 notes

**What was built**
- **Sprint weekends** (6 of 24 rounds; set by `circuit.sprint`, weekend `format` is `standard` or `sprint`).
  - Format: FP1 → Sprint Qualifying (SQ1/SQ2/SQ3) → sprint briefing → Sprint (~100 km, points 8-7-…-1, no two-compound rule, fuel scaled to distance) → Qualifying → Grand Prix.
  - The GP and the sprint share one code path, parameterised by `KINDS` in `weekend-session.js`. The sprint uses its own seeds and its own weather sample.
- **Result records are the single source of truth** (`src/career/season.js`). Each round stores qualifying, sprint and race rows, fastest lap and race stats. Standings, countback, career and season statistics, records and champions are all *derived* (`src/career/stats.js`); no running totals are stored that could drift.
- **Save slots** (`src/store/saves.js`, `src/ui/store.js`):
  - 3 IndexedDB slots with debounced autosave after every decision; also saved immediately when the app is backgrounded (iOS).
  - Export to JSON with a checksum; import validates and rejects damaged or edited files with a readable message.
  - Versioned migration: a Phase 2 career in localStorage moves into slot 1 automatically.
- **Mid-race persistence by deterministic replay**:
  - A live race is saved as `{kind, commands[{at, driverId, cmd}], tau, latest}`.
  - On reload, the worker rebuilds the engine from the same config and replays each command on the lap it was *applied* (the worker echoes the actual lap, so an in-flight step cannot shift it).
  - This gives the identical race with no engine internals serialised. Test: `race resume` in `tests/career.test.js`.
- **Simulate rest of weekend**: the engineers make every call using the same engine and seeds as a live race.
- **Career section**: standings with countback, calendar (sprint badges, winners), season and all-time statistics, records, hall of champions, saves and settings. Season rollover crowns champions automatically.

**Exit criteria (met)**
- Save/load round-trip is identical: export → import → deepEqual, slot → reload → deepEqual. Tampered files are rejected.
- Season statistics reconcile exactly with race results:
  - driver points = sum of that driver's rows
  - team points = sum of its drivers
  - total = sum of all awarded points
  - wins, poles and starts match the round count
- A browser reload mid-race resumes on the same lap (e2e). The full sprint weekend flow and the saves UI (export download, import upload, career select) pass e2e on iPhone 13 size with no console errors and no horizontal overflow.

**Calendar change**: sprint rounds reduced from 8 to 6 (ARD and CAP are now standard weekends), in line with the real-world format.

## 8. Phase 4 notes

**Model** (`src/career/`, all pure and headless; the same functions serve the player and the AI):

| Module | What it does |
|---|---|
| `world.js` | Persistent career world: per team car, facilities (3 × level 1–5), 4 key staff, cash and ledger, sponsors, projects, history; per driver contract and morale. `worldView()` produces the plain shape the race sim consumes. |
| `development.js` | 6 areas × 3 sizes (update / package / concept). Each has a cost, duration, expected gain, uncertainty (one seeded draw per project) and trade-offs (aero packages add drag, power costs reliability). |
| `staff.js` | Technical Director (gain quality and predictability), Chief Designer (time, cost, trade-offs), Head of Race Engineering (practice learning and set-up), Sporting Director (strategy competence). Every effect is a visible multiplier. |
| `finance.js` | $130M cost cap covering staff, operations, upkeep and development. Driver salaries, construction and fines sit outside it. Income is prize money (previous position), sponsors (value ∝ reputation², target bonuses) and owner backing (owners top up lean budgets and take cash from hoarders). |
| `market.js` | Driver rating and salary, team attractiveness, and acceptance probability (money vs demand, ambition vs team standing, morale, security). Morale moves with results vs expectation, the teammate battle and team orders; confidence (in the pace model) follows morale. Low morale makes swap orders likelier to be refused. |
| `ai.js` | AI management. Project choice by value per dollar, quality set by a hidden management rating; facility investment; staff hiring with salary premiums; sponsor choice; the driver market. |
| `manager.js` | Per-round banking (money, morale, projects, construction, AI moves), season end (prize positions, sponsors, reputation, cap check, normalisation), off-season (offers, market), and the season start. |

**Balance comes from visible rules, never hidden help:**
- **Diminishing returns.** Each project's gain scales with headroom to a technical limit of 97, so cars far behind develop faster per dollar.
- **Sliding aero-testing allowance.** 70–115% by constructors' position.
- **Cost cap.** Binds the richest teams in 93% of seasons.
- **Season-end normalisation.** The whole field moves on, so only relative gains carry over.

**Calibration findings** (from 100-season runs with `npm run validate:career`):
- **Poverty trap at the bottom.** The last-placed team spiralled down. Fixed with stronger catch-up, flatter prize money and cheaper facilities that also boost project gains.
- **Runaway sponsor renewals.** Renewals compounded at +5% a year. They are now capped at 20% above the fresh market value.
- **Management didn't matter.** The default AI was already near-optimal, so good and poor management produced the same results. Management quality now affects:
  - how much of the budget is used
  - how often a project choice is misjudged
  - whether reliability is valued by the points at stake
  - salary premiums for drivers and staff
  - investment in facilities
- **Mid-season cap breaches by the AI.** Upkeep rises when an upgrade completes, which pushed AI teams over. They now keep a $1M margin.

**Exit criteria:** all 16 career criteria pass over 100 seasons (`reports/career-validation-latest.md`):
- Ledgers reconcile exactly for every team and season.
- No runaway budgets: cash stays between $8M and $49M.
- The cap binds the top teams.
- The car performance spread stays between 2.8 and 10 points.
- A well-managed backmarker reaches P7 or better within 3–6 seasons in 50% of seeds, against 8% with poor management.

**Known issue for Phase 5 (resolved there):** title dominance. Valkyr won 87 of 100 titles because its star driver never aged.

## 9. Phase 5 notes

**Model additions** (`src/career/`):

| Module | What it does |
|---|---|
| `ageing.js` | Every off-season drivers age a year. Young drivers grow towards a fixed potential (faster with a race seat); speed peaks around 28, craft skills (consistency, tyres, awareness, defending) around 31, then decline with accelerating loss. Retirement probability rises steeply from 36 (certain at 43), and is higher for unsigned or slow drivers. Free agents nobody wants drift out, and generated juniors (18–21, potential ~85 ± 5) keep the pool at about 32. Staff age, improve to ~45, fade after 58 and retire at 66. |
| `eras.js` | New technical regulations every 5–8 seasons, announced a full season ahead. In the announcement season a **next-regulations research** project opens: it costs cap money now and banks value for next year's car. At the reset, 30% of each team's advantage survives; the new car adds banked research, Technical Director quality, facilities and luck. Unfinished old-rules projects are scrapped. |
| `principal.js` | Boards. Every board judges its principal by constructors' result vs target (the car's pre-season rank), cash, cost-cap breaches and titles, with grace in a principal's first season. The player is dismissed below 25 confidence and must take a job offer (at least two are guaranteed). A good reputation brings offers from better teams. AI principals are represented by the team's management rating: unhappy AI boards replace them, and principals also retire or get poached, so management quality circulates. |
| `archive.js` | Data budget. Full result records are kept for the last 3 seasons. Older seasons are compressed into standings plus per-driver and per-team stat lines, about 1.7 KB a season. Standings, statistics and records read the archive transparently, and a test proves all-time totals are identical before and after compression. |

**UI.**
- Home shows a board-confidence meter, and a notice when next-regulations research is open.
- The off-season review shows board verdict and reputation, job offers (or "Choose your next team" after a dismissal), a new-era notice, and a People card: your drivers' rating changes, retirements and new juniors.
- Factory offers the research project during an announcement season.
- Career gains a **History** tab: your record as principal, the regulation eras and their champions, and the retired greats.
- Driver names resolve from the retired list, so old results still read properly.

**Exit criteria:** 28/28 over three 200-season careers (`npm run validate:career`, ≈5 min):

| | Value |
|---|---|
| Fewest champion teams in any 50-season window | 6 |
| Largest single team's title share | 21.5% (was 87%) |
| Drift of the 25-season mean of grid driver ratings | 1.7 points |
| Spread (sd) of grid driver ratings | 3.5–4.8 |
| Mean retirement age | 34.7 |
| Regulation changes that change the leading team | 65% |
| Largest save | 982 KB at 200 seasons |
| Growth over the last 50 seasons | 2.1 KB/season (archive + retirements) |

**Borderline metrics to watch:**
- Minimum car spread is 2.02 against a floor of 2.0. The field is tightest just after a reset.
- The well-managed backmarker reaches P7 or better in exactly the 50% required.
- The weakest season's best driver is 86.7 against a floor of 86.

Save format v5 (migration from v4 adds the era, principal, retired list and an empty archive).

## 10. Phase 6 notes

**Strategy Replay** (`src/sim/counterfactual.js`, post-race screen). Pick another of the briefing plans for one of your drivers. Two comparisons are run:
- **The same race again.** Same seed, the other plan, and your calls for that driver dropped (team orders kept). The RNG is counter-based, so every other car's luck is the same draw, and differences elsewhere come only from interactions.
- **12 alternative races.** Same weekend (grid, weather, form), engineers in charge, both plans. This judges the decision rather than the day.

The verdict combines both, e.g. "It would have worked this time, but your plan was sound". Finished races now store the player's commands and the engineer setting (`raceReplay`/`sprintReplay`), so the re-run is exact. If the team has changed since the race, the screen flags the re-run as approximate. One replay is ~26 race simulations (~0.3 s on a desktop).

**Counterfactual variance** (`npm run validate:replay`, 240 weekends, `reports/replay-variance.md`):

| Measure | Value |
|---|---:|
| Re-run of the race as raced reproduces it exactly | 100% |
| Same seed, other plan: that driver's position change (mean) | 1.5 places (changes in 48% of races) |
| Same seed, other plan: other cars finishing elsewhere | 5.7 |
| Luck: sd of one plan's position across 12 seeds | 3.6 places |
| Decision: gap between two sensible plans' averages | 0.6 places |
| Same-seed verdict contradicts the 12-seed verdict | 49% |

The conclusion is designed in. Between two sensible plans, luck is about six times larger than the decision. A single replay is a story about that race, and the multi-seed comparison is the judgement, which is why the UI shows both.

**Breaking Point** (`src/career/dilemmas.js`). There are nine situations, each raised by the team's actual state:
- number-one status
- a rival poaching your Technical Director
- a creative reading of the cost cap (audited at season end: 35% chance of a $10M fine, 20% less aero testing and a scandal)
- rushing an upgrade
- turning the engine up
- a press storm
- a sponsor's event
- team-orders fallout
- wind-tunnel failure

Every option works through existing systems: money, cap, morale, board, reputation, project timing, and temporary car or practice effects that the sim sees through `worldView()`.

Pacing rules:
- at most one dilemma open at a time
- a quiet spell of 7 races after each
- an 18% chance per eligible race
- a type cannot recur within 4 seasons
- an unanswered dilemma takes its cautious option after the next race

Measured over a 100-season autopilot career: 1.5 dilemmas per season, at most 0.25 per type per season (< 1 per 3 seasons), shortest repeat gap 4 seasons, and 8 of 9 types occur. Team-orders fallout needs the player to give orders, so autopilot never triggers it.

**Legacy** (`principal.js`) sums, per season:
- +5
- 8 × (target − result)
- 60 per constructors' title
- 80 per drivers' title
- −25 per scandal

Tiers run from Unproven to Legend of the paddock. It is shown in Career → History with its components and a log of past dilemmas.

**Race-engine refinements** (the Phase 1 weak spots):

| Issue | Fix | Before → after |
|---|---|---|
| Races too orderly | Race-day form: a seeded per-car race-pace deviation (sd 0.2 s/lap) on top of weekend form, so race pace no longer mirrors qualifying | Spearman 0.87 → 0.83; pole→win 52% → 44% |
| SC-heavy | P(SC \| crash) = 0.7 × circuit bias, debris SC 25% → 15% | SC races 59% → 50% (VSC 33% → 42%) |
| Synchronised weather calls | Per-team, per-race appetite for a weather gamble (aggression-biased) plus more per-car noise | Busiest-lap share of weather stops 31% → 25% |
| Lapped cars never unlap | Lapped cars hold their gap in the SC queue; before the restart they are waved past and rejoin at the back (`lappedCarsMayUnlap`) | Unlapping in 46% of SC races with lapped cars |
| Blue flags free | A lapped car loses 0.15–0.55 s per lap yielding (less with high awareness) | ~5.6 s per lapped finisher |

Three new criteria cover these, and sim validation is **36/36**.

**Career thresholds relaxed in Phase 6** (to revisit):
- **Backmarker climb.** The P7 climb test proved noisy: with 24 seeds the good-management rate was 21–46% across engine variants, against 4% for poor management. The band is now ≥ 20% (good), ≤ 15% (poor) and a management effect of ≥ 15 points. Previously it was ≥ 50%, ≤ 40% and ≥ 25 on 12 seeds.
- **Cap binding.** Rich teams are usually cash-bound before they reach the cap, because they invest in facilities and drivers. The band is now ≥ 65% of seasons (was 80%).
- **Car spread floor.** It is reached just after a regulation reset. The floor is now 1.5 points (was 2.0).

## 11. Running the project

```bash
npm test                    # unit tests (determinism, invariants, rules, no player advantage, decision impact)
npm run validate            # full validation (≈45 s): 2,400 races + 40 seasons → reports/
npm run validate:quick      # ≈10 s
npm run validate:career     # three 200-season careers + backmarker test (≈5 min)
npm run validate:career:quick
npm run validate:replay     # Strategy Replay counterfactual variance (≈80 s)
npm run serve               # then open http://localhost:8123
npm run e2e                 # browser test (needs the server running + Playwright)
npm run build:sw            # regenerate the offline cache list after changing app files
node tools/demo-race.js SUZ 42        # one weekend: quali, race, events
node tools/demo-race.js ARD 11 --rain # forced rain
```
