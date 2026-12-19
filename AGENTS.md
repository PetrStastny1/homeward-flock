# Homeward Flock (prototype)

Use the user's development rules. Standalone TypeScript + Vite + three.js HTML5 game, no backend, accounts or database. This is the 3-day PROTOTYPE of one day on the pasture (spec: /home/claude/research/pastyr-posudek.md, designer section and critic conditions). State: docs/STATUS.md, decisions: docs/LOG.md.

## Structure

- `src/game/logic/`: pure deterministic rules: valley generation (`valley.ts`), flock boids (`flock.ts`), dog (`dog.ts`), wolves (`wolves.ts`), the day (`day.ts`), economy (`economy.ts`), the one-thumb bot (`bot.ts`), tuning (`config.ts`). No DOM, no `Date.now()`, no `Math.random()`, no storage. Fixed 60 Hz step.
- `src/game/render3d/`: three.js valley (`pasture.ts`), low-poly procedural models (`models.ts`, `rigs.ts`) and the animated glTF characters (`characters.ts`, files in `public/models/`, CC0, see THIRD_PARTY_NOTICES.md). Reads the day state, never changes it.
- `src/game/storage/`: versioned save in localStorage. `src/game/feedback/`: synthesised Web Audio.
- `src/ui/`: HUD and DOM screens. `src/i18n/en.json`, `cs.json`: player-facing text, English default.
- `src/styles/tokens.css`: the only source of colours, type, spacing and motion.
- `tools/sim.ts`: logic-only kill-criteria simulation. `tools/capture/`: in-browser thumb player, screenshots, video, CPU perf.

Run npm run lint, npm run typecheck, npm test, npm run build and npm run test:e2e before handoff. E2E port comes from `E2E_PORT` (default 48217); Chrome from `CHROME_PATH` (default /usr/bin/google-chrome).
