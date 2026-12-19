# SLIPSTREAM — Design & Technical Plan

*Every decision. Every tenth. Every race.*

Status: **Phase 1 (core simulation) and Phase 2 (race weekend experience) implemented.** The simulation passes 33/33 acceptance criteria over 2,400 races and 40 seasons (`npm run validate`). The app passes an end-to-end browser test at phone and desktop sizes (`npm run e2e`).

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

Latest run (base seed 20261219): **33/33 pass**. Selected values:

| Metric | Value | Target |
|---|---:|---:|
| Pole → win | 51.9% | 35–60% |
| Winner from top 3 | 87.4% | 70–93% |
| Grid/finish Spearman | 0.87 | 0.55–0.88 |
| Overtakes per race (excl. lap 1) | 42 | 15–55 |
| Overtakes, easiest vs. hardest circuits | 9.7× | ≥3× |
| Stops per finisher (dry) | 1.58 | 1.1–2.1 |
| Races with SC / VSC / red flag | 59% / 33% / 7% | 30–60 / 15–45 / 2–12 |
| Retirements per race (mechanical) | 1.85 (0.53) | 1.2–3.5 (0.3–1.4) |
| Median winning margin | 4.5 s | 2–12 s |
| Q1 spread / teammate gap | 1.87% / 0.17 s | 0.9–2.6% / 0.10–0.40 s |
| Sim cost | 13 ms per weekend | < 25 ms |

**Criteria revised during calibration, for transparency:**
1. "Stops vs. circuit degradation" became "stops vs. race tyre-wear load (deg × distance)". Degradation is per lap, so the original was the wrong measure.
2. "Titles to the two best cars ≤ 98%" became "best car title share 40–95%" plus "≥ 2 distinct champion teams". With *static* cars, the best car should nearly always win; season-to-season variety is meant to come from development (Phase 4), not from extra randomness.

**Known weak spots (to tune in Phase 6):**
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
| **3 — Championship mode** | Calendar incl. sprint format, standings, persistent stats and records, IndexedDB save slots, autosave, export/import | Save/load round-trip identical; season stats reconcile exactly with race results |
| **4 — Team management** | Development projects (6 areas, cost, duration, uncertainty, trade-offs), facilities, staff (TD, chief designer, race engineers, sporting director), finances, cost cap, sponsors, contracts, driver morale/confidence | 100-season headless run: no runaway budgets, the cost cap binds top teams, a backmarker can reach the midfield in 3–6 seasons with good management |
| **5 — Full career** | Unlimited seasons, ageing/peak/decline/retirement, junior pipeline, AI team management, regulation changes, job offers, dismissal, history | 200-season run: stable driver-rating distribution, 5+ champion teams per 50 seasons, no data growth beyond budget |
| **6 — Refinement** | Strategy Replay (counterfactual on the same seeds), Breaking Point dilemmas, legacy score, AI polish, balance, performance | Counterfactual variance documented; dilemma repetition rate < 1 per 3 seasons |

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
- Leaving and reloading the app mid-race restarts the race. Live race persistence comes in Phase 3, along with save slots, export/import and sprint weekends.
- A pit call takes effect at the end of the next simulated lap, and the screen shows exactly which lap.
- Strategy Replay is Phase 6.

## 7. Running the project

```bash
npm test                    # unit tests (determinism, invariants, rules, no player advantage, decision impact)
npm run validate            # full validation (≈45 s): 2,400 races + 40 seasons → reports/
npm run validate:quick      # ≈10 s
npm run serve               # then open http://localhost:8123
npm run e2e                 # browser test (needs the server running + Playwright)
npm run build:sw            # regenerate the offline cache list after changing app files
node tools/demo-race.js SUZ 42        # one weekend: quali, race, events
node tools/demo-race.js ARD 11 --rain # forced rain
```
