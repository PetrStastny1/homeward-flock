# Status: Homeward Flock prototype

Updated 2026-12-19.

- **Goal:** a 2–3 day prototype of one day on the pasture, to decide go/kill against the critic's conditions in /home/claude/research/pastyr-posudek.md (section B.6, point 7).
- **Repo:** local only, /home/claude/homeward-flock. `main` holds the initial commit; the prototype is on branch `prototype`. No remote, no push, no deploy.
- **Run:** `npm run dev`, then open the printed URL. `?lang=cs|en`, `?sheep=40` (flock size override), `?test` (hooks for tools), `?manual` (stepped clock for captures).

## Done

- One valley, days 1–3 (20 → 26 → 32 sheep with lambs overnight; 1 → 2 → 3 wolves; the flower meadow moves farther from the pen and closer to the forest). Day 4+ repeats day 3.
- Flock: boids (separation, cohesion, alignment) plus following the shepherd with a leash and hysteresis, a bell ewe the others drift after, stragglers greedy for grass, scattered tufts that pull single sheep off the line. Sheep grow wool while grazing (wool ∝ quality², so far meadows pay), and get visibly fatter.
- Grass is a tile grid (2 m tiles): a 240×400 data texture plus one instanced tuft per good tile; tiles turn straw-yellow and tufts shrink as they are eaten.
- Shepherd: hold anywhere and he walks toward the finger (analogue speed), camera follows him with a lean toward the flock and keeps him above the thumb. Desktop: hold mouse, or WASD/arrows; Space whistle; P pause.
- Dog: automatic (wolves first, unless busy fetching; then the farthest stray, driven from the far side; otherwise circles behind the flock). A quick tap sends it to a point. Whistle button: 3 s regroup, 9 s cooldown, dog gets stricter.
- Day clock = sun arc (morning / golden / dusk bands). Golden hour lights the lantern and a home marker; the marker pulses red when the flock can no longer make it home comfortably (`homeward()`), so leaving late is the player's call.
- Wolves at dusk: eyes at the forest edge for 3.5 s (edge marker + growl) before they move. Shepherd (4 m) and dog (8 m) scare them; a caught sheep bolts into the forest. Nothing is killed. Sheep chased off or left out at nightfall come back next day without that day's wool.
- End of day: flock counted into the pen, fleece × price → coins (count-up), 3 stars. Salaš with 3 upgrades: sharp shears (+30 %), home meadow fence (wider gate + funnel, wolves keep out of a 30 m home meadow), second dog. Prices 150 / 220 / 300.
- EN/CS, icon-first UI (chunky buttons, folk band), synthesised sound, versioned save, adaptive render resolution.
- Checks: lint, typecheck, 16 unit tests (herding, dog, wolves, night, economy, determinism, logic-only kill criterion), build (relative base), 2 Playwright smoke tests (port 48217).

## Kill criteria (measured 2026-12-19)

| | Result |
|---|---|
| (b) day 3 on 390×844, one thumb, ≥ 80 % home | **Pass.** In the real game at 390×844 with real touch events from the simple-thumb bot (`tools/capture/thumb-browser.ts`, stepped clock): day 1 20/20, day 2 26/26, day 3 32/32. Logic-only, 30 runs × 3 days (`npm run sim -- 30`): careful 100 % mean on day 3 (min 97 %), naive (never whistles, ignores wolves) 100 %, leaving with zero slack 91 % (27/30 runs ≥ 80 %), greedy (stays 2 s too long) 48 %. |
| (c) 60 fps with 40 sheep | **CPU case made, not proven on a phone.** Heaviest moment (40 sheep, 3 wolves, dusk), `tools/capture/perf.ts`: game JS per frame 1.26 ms on this Xeon (logic step 0.44, scene update 0.48, HUD 0.34) and 5.46 ms with 4× CPU throttle (mid-Android proxy); logic alone 0.11–0.22 ms/step (`npm run perf:logic`). 14–22 draw calls, ~61 k triangles, no shadow maps, no post-processing, DPR ≤ 2 with adaptive resolution. `renderer.render()` took 3 ms (12 ms at 4×) here, but that includes SwiftShader rasterising on the CPU; on a phone that is GPU work. No GPU and no real device here, so fps is not measured. |
| (a) the first minute is fun | **Not proven; needs a human.** What works: readable without text (hand hint, sun arc, fattening sheep, coin counter climbing, lantern, eyes at the forest). What does not yet: there is almost no risk. Wolves practically never take a sheep from a player who keeps moving (dog + lantern win), so dusk tension is mostly visual; the only real loss is the nightfall cliff, which is all-or-nothing. |

## Open (in priority order)

1. **Tension tuning before any human test:** wolves need to be able to take an outer sheep from a stalled or spread flock (e.g. dog busy with a stray, wolves from two sides at once), so a careful player loses 0–2 and a greedy one loses some to wolves instead of everything to the night.
2. Soften the nightfall cliff (e.g. sheep within reach of the gate still count, or a short last-light window).
3. Human playtest on a mid Android phone: first-minute fun, the one-thumb feel, real fps.
4. Not in the prototype: CrazyGames/Poki adapter, music, onboarding beyond the hand hint, economy simulation for 60 days, more valleys.
5. `?test` hooks also work in the production build; remove before any portal build.
