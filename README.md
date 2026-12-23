# SLIPSTREAM — Motorsport Management Simulator

*Every decision. Every tenth. Every race.*

An installable, offline web app (no build step, no dependencies). All six phases are complete: simulation engine, race weekend experience, career persistence (save slots, export/import, mid-race resume, sprint weekends, statistics), team management (development projects, facilities, staff, finances and cost cap, sponsors, driver contracts, morale) and the full career (driver ageing and retirement, juniors, regulation eras, board confidence, dismissal and job offers, history, bounded save size) and refinement (Strategy Replay counterfactuals, Breaking Point dilemmas, legacy score, race-engine fixes).

Play on iPhone: https://brijeshgor-cpu.github.io/bg27-slipstream/ (once GitHub Pages is enabled), then Share → Add to Home Screen.

```bash
npm run serve     # open http://localhost:8123 (phone: add to home screen to install)
npm test          # unit tests
npm run validate  # simulation validation: 2,400 races + 40 seasons
npm run validate:career  # 3 × 200-season careers
npm run e2e       # end-to-end browser test (server running, Playwright installed)
node tools/make-help-shots.mjs   # refresh the Help guide screenshots (server running), then: node tools/build-sw.js
```

- Design, architecture, engine, validation and roadmap: [`docs/DESIGN.md`](docs/DESIGN.md)
- Latest validation report: [`reports/validation-latest.md`](reports/validation-latest.md)

## Licence

Copyright (c) 2026 BG Studios. All rights reserved. The code is public only so GitHub Pages can serve the game; it may not be copied, modified, redistributed or reused. See [`LICENSE`](LICENSE).
