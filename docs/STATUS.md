# Status: Homeward Flock

## idle (branch `idle`, from `herd`, Dec 21 2026): the salaš, arcade idle

Petr found herding boring too; the designer's third review (/home/claude/research/pastyr-designer-3.md) proposed an arcade-idle salaš, Petr: "udělej jen jednu dvě úrovně, ale kompletní i graficky". This is the game now: the title's Play starts the salaš; `?levels` plays the herding levels, `?grazing` the grazing chapter.

- **Loop (`src/game/logic/idle.ts`):** the shepherd walks (joystick, keys, a held mouse or finger); a sheep with a full fleece is shorn as he passes (fleece regrows in 12 s), a full udder milked once the dairy stands; goods go on his back (basket 4 → 7 → 10 → 14). Wool to the spinning hut's pad (west of the yard) → yarn on its other pad; milk to the dairy (east) → cheese. Goods to the stall in the middle of the yard; villagers come up from the village below, queue and buy (yarn 7, cheese 16), the coins pile on the counter's cash pad. Rings on the ground take the coins while he stands in them: +2 sheep (×7), basket (×3), faster wheel (×2), guard dog, the dairy (zone 2), then a new meadow +3 sheep, faster press (×2), a helper who carries the made goods to the stall, and the bridge (700, the end of the prototype: a card, then play on). Wolves every 40–60 s (pairs once the dairy stands): 2.5 s at the forest edge, then a run at the nearest sheep, which they drag off; he (4.2 m) or the dog takes it back. A guide arrow shows the first loop. Saved to localStorage (`homeward-flock.salas.v1`) every 10 s, on pause and on hiding the tab.
- **Look:** the old pen's trodden ground is the yard (its fences removed in the salaš); props in `src/game/render3d/idleProps.ts` (huts, stall with a folk awning, pads, goods on his back and in piles, goods flying between them, coin stacks, rings, villagers, the helper, the guide arrow, tufts over ready sheep). HUD in `src/ui/idleHud.ts` (purse, basket, flock; ring labels with the price left; pad badges; floating +coins and notes; wolf edge markers; the end card).
- **Economy (`node tools/idle-economy.ts [min] [seed]`, the salaš bot `idlebot.ts`):** first ring at 0:21, dairy at ~11 min, bridge at ~22 min; a person is slower (estimate 25–35 min for both zones).
- **v2 (Petr: more action, constant building, a clear start; Kingshot as the model):** the sheep live in a fenced paddock and come to the shearing spot on their own; a quest panel (20 quests with rewards) and the guide arrow lead the first minutes; wolf waves on a timer (chip "Vlci za N s", banner, nerve bars) that the shepherd's crook swings at by itself; defences to buy: a stronger fence, two watchtowers with a torch, dogs; a bigger stall. Bot run: about a purchase every 25 s, dairy at ~11 min, bridge at ~18 min (late-reacting bot ~14 min), no sheep lost.
- **Not done:** sound is reused from the herding game; no offline earnings, no daily orders, no next valley; the old title "Continue" is not shown (Play resumes the saved salaš).


## herd (branch `herd`, from `painted` c44d42f, Dec 21 2026): herding instead of grazing

Petr after playing painted: boring after two days ("pastýř chodí a pase ovce"); the critic (/home/claude/research/pastyr-kritik-2.md) agreed. Petr chose: build it on herding, start right on the pasture, wolves really steal sheep unless he steps in.

- **Rules:** a herding level (`goal.type === 'herd'`, `level.herd`) starts with the flock grazing in groups (`herd.groups`) and the shepherd beside them. Sheep move away from him (HERD_PRESSURE 10 m; a group is driven along his line through its centre) and from the dog; calm, they graze and drift back together (HERD_COHESION). Driven sheep walk at HERD_DRIVE 4.4 m/s, under his 6. The pen always has the funnel gate. Wolves: 3.5 s warning, straight in at full speed, repeat while sheep are out; a caught sheep is driven off and lost after 5 s unless he or the dog gets there. The dog heels at his side (its push widens his); the whistle sends it at the nearest wolf after the sheep, else round the farthest stray. Time up ends the level (no moonlit grace). Stars: ★ `need` sheep penned, ★★ at most one lost, ★★★ none lost within `par` s. Penned sheep carry 0.5 wool each (coins as before).
- **Levels:** 8 hand-made levels in `src/game/logic/herdCampaign.ts` on top of chapter 1's ids, seeds and unlocks (`src/content/levels.ts`; `?grazing` plays the old chapter, used by the older browser tests). `node tools/herd-levels.ts [runs]` (REACT=2 for a bot that notices wolves late, NOLIMIT=1 without the clock) measures them with the herding bot (`herdbot.ts`).
- **Check (8 runs, REACT 2):** every level won 88–100 %, bot time p50 14 s (L1) … 88 s (L8) against lengths 45 … 160 s. The bot rarely loses a sheep (it runs at a wolf at once); a person busy driving loses some. Not measured: a person on a phone.
- **Open:** levels 9–20 (the stream and the bridges, the high pasture); whether the dog should be steered directly; sheep lost to wolves are back next level (no penalty beyond stars).


Updated 2026-12-20 (painted on branch `painted`, from `look2` 0b6f2b1; look2 on branch `look2`, from `look` 27823be; the look pass on branch `look`; before it v1 phase 1 on branch `v1`, from `prototype-v2` c20e44e: levels, the salaš, events; after Petr played v6).

- **Goal now:** v1 per the plan /home/claude/research/pastyr-postup.md. Phase 1 (this branch) = chapter 1 "Jaro pod salaší" playable end to end; Petr plays it before phase 2.
- **Repo:** https://github.com/PetrStastny1/homeward-flock. Work on `v1`; `main` and `gh-pages` are untouched (the coordinator deploys `dist/`).
- **Run:** `npm run dev`, then open the printed URL. `?lang=cs|en`, `?sheep=40` (flock size override), `?test` (hooks for tools), `?manual` (stepped clock for captures), `?procedural` (skip the glTF characters).
- **Levels:** `npm run levels [runs]` rebuilds `src/content/levels.json` from `src/game/logic/campaign.ts` and the bots (about 20 min with 10 runs on 2 cores); `LEVELS=3,5 node tools/levels.ts 4` checks some levels without writing. `npm run economy [careful|human|naive] [campaigns]` plays the chapter in order with purchases.

## painted (branch `painted`, from `look2`; local only, no push, no deploy)

Petr wants the pasture to look like his painted reference (`docs/design/reference/petr-pasture.png`); the low-poly
toon world could not get there, so the pasture **rendering** was reworked into a painted 2.5D look (Hay Day style).
Logic, input, HUD, levels, salaš: untouched (no file under `src/game/logic/` changed).

- **Cards.** The owner's painted sprites (`npm run assets`: sliced, defringed, trimmed, packed into one 2048² atlas;
  `src/game/render3d/atlas.json`) stand as camera-facing cards with a fixed yaw, leaned 55 % towards the camera
  (`src/game/render3d/paint.ts`). All static scenery (forest wall round the valley, groves, field rocks with the
  tourist mark, the far cabin and the salaš cabin, stream stones) is **one** blended instanced draw sorted far-to-near
  once (the play camera never turns); the flora (≈11 400 lupins, daisies, buttercups, clover, mixed clumps, tufts,
  ferns) is one cut-out draw thinned evenly by the quality rung; their soft contact shadows one more. A tree in front
  of the shepherd or the flock goes see-through and drops behind them in depth. The bridges are the painted bridge
  lying on the ground, stretched for the camera's elevation.
- **Ground.** One plane: the painted meadow tile (its own little flowers painted out) at two scales and turns,
  blended by noise, pulled to the reference's olive-golden green (measured), sunlit swathes and cool hollows; the
  grass texture tints it per tile (meadow kind, forest floor) and grazed turf goes straw with flattened strokes
  (`painted-shots.ts` `ONLY=grazed` checks it); a detail mask paints the pen, the cabbage soil, wet banks and a dirt
  trail from the gate over the east bridge to the far cabin. The stream is a painted strip (deep and shallow blues,
  white ripple strokes, sun glints, foam rim). The good meadows' flowers shrink as the tile is grazed.
- **Backdrop.** The painted Beskydy band keeps a fixed distance ahead of the camera with its eye line on the
  horizon (drawn first, like a sky), a haze at its foot; a warm sun glow over the top left (one screen quad).
- **Figures** (still 3D): a soft linear toon ramp instead of hard bands, cool sky light, warm key from the left and a
  little behind the camera; cream fleece with deeper curls, wider sheep on shorter legs with bigger black heads; the
  shepherd chunkier (broader, shorter, a slightly bigger head) in the reference costume (black hat with the orange band
  and feather, red vest, white shirt, brown trousers, staff); the wolf darker with a stronger red ring and glow;
  contact blobs offset down-right. The halo, the x-ray silhouette and the see-through sheep stay.
- **Scale and camera** (visual only): sheep 1.5, shepherd 3.5, dog 2.3, wolf 2.9; the play camera 15 % farther and
  15 m ahead of the shepherd in portrait, so he stands in the lower half; the wolf zoom-out (up to 1.6×) as before.
- **Download.** `public/art/paint/`: atlas 258 kB first, 676 kB full; meadow tile 40 / 131 kB; hills 29 / 93 kB; the
  full size swaps in 2–3 s after start. The look2 Poly Haven bark, pebbles and boulder (and `tools/boulder.ts`) are gone.
- **Budget** (`ONLY=budget node tools/capture/painted-shots.ts`, level 20, 26 sheep, three wolves out, 390×844 at
  DPR 2, `drawBreakdown()`): rung 0 **69 draw calls, 181 k triangles** (look2: 124 / 826 k); rung 2 69 / 181 k; rung 4 65 / 181 k (the flora is still submitted there but collapses in the vertex shader). The sheep are 106 k of it; the 2 300 scenery cards 9 k, the 11 400 flora cards 46 k. Not measured: fps on a real phone.
- **Thumb bot** (production build of the final code, 390×844, real touch input, careful level bot, nothing bought,
  stepped clock 10 fps, rung 4), batch `LEVELS=1,10,20`:

  | Run | Level 1 | Level 10 | Level 20 (finale) |
  |---|---|---|---|
  | Tap | 12/12, 7.4 wool, ★★★ | 20/20, goal met, ★★ | 26/26, goal met, ★★★ |
  | Joystick | 12/12, 7.6 wool, ★★★ | 20/20, goal met, ★★ | 26/26, goal met, ★★★ |

  An earlier build of this branch (shepherd 3.9, before the last render-only tweaks) gave the same picture: tap 12/12
  ★★★, 19/20 ★, 26/26 ★★★; joystick 12/12 ★★★, 20/20 ★★, 26/26 ★★★.
- **Checks:** lint, typecheck, `npm test` (66), build, e2e with `E2E_PORT=48917` 10/10.
- **Captures:** /mnt/user-data/outputs/homeward-painted-1..3.jpg (mid-day, a wolf attack with the pursuit,
  evening going home), homeward-painted-vs-ref.jpg (Petr's reference beside the same framing), homeward-painted.mp4
  (~20 s, stepped clock). Tools: `tools/capture/painted-shots.ts`, `painted-compare.py`, `painted-video.ts`.

Honest gaps against the reference: the sheep and the shepherd are still simple 3D figures among painted art (the
reference's sheep have finer curls and a softer, rounder read; the shepherd is a recoloured stock model); the sky
band is hazier than the reference's crisp blue sky and snowy peaks; the reference's foreground is denser (a big tree
on the left edge, a spruce on the right, rocks and flower beds): our forest edge only frames the shot near the valley
sides; the stream has fewer stones and less white water; the cards are flat, so a tree seen from far off to one side
does not turn; the salaš buildings by the pen and the cabbage field and fences are still the low-poly models; not
measured on a real phone.

## look2 (branch `look2`, from `look`; local only, no push, no deploy)

Petr's ChatGPT art is in (`npm run assets` = `tools/assets.py` + `tools/boulder.ts`: every source converted to WebP
in `public/art/`, the Poly Haven boulder simplified to 600 triangles; no KTX2, the sandbox has no toktx/basisu).

- **Screens.** Title: the painted title picture (shepherd, collie, flock, the cabin; the logo in its sky). Salaš:
  the painted salaš above the sheet instead of the low-poly pen. On a phone the 3D valley is not drawn under the
  title, the map or the salaš. Painted icons: the six buildings (salaš list, gift rows of the day card and the
  results, the "built" toast; the pens' icon = the gate with a fleece, made by the tool), the fleece on the wool goal
  and the payout, the hats and vests in the looks grid (the golden bell keeps its drawn icon).
- **Pasture against `petr-pasture.png`.** Big broadleaf tree (crown of leafy clumps, Poly Haven bark on the trunk; a
  cheap one-mesh LOD on the forest edge); the collie lies down when idle (logic: the heel dog rests while the shepherd
  stands by a calm flock; view: sits after 0.6 s, lies after 3 s); field rocks are the textured Poly Haven boulder, the
  two nearest the trail to the stream carry the red-white tourist mark; the home pin over the gate with a golden
  ring; a second log cabin with chimney smoke in a clearing at the head of the valley, seen ahead in play; boulders
  along the stream and a pebbly bed; fluffier sheep with the painted wool texture (tri-planar); every flower is a
  painted card (lupins, daisies, buttercups, grass with clover) in denser drifts; warmer amber light, darker mottled
  turf, bluer haze, lower mountains so the sky shows. Play camera pulled back to the v1 distance and flattened (tilt
  1.22) so the stream, the far cabin and the sky are in the frame.
- **Map seams.** The copies below the top one leave out the painting's sky; each upper copy fades in over a wide
  soft band on meadow, mirrored every other time and shifted sideways until the painted paths meet
  (`tools/capture/map-tall.ts` shoots the whole trail).
- **Budget** (`tools/capture/look2-budget.ts`, level 20, 26 sheep, three wolves out, 390×844 at DPR 2; the
  `drawBreakdown()` test hook counts by mesh): rung 0 **124 draw calls, 826 k triangles** (was 165 / 1.8 M); rung 2
  94 / 620 k; rung 4 88 / 567 k. The big cut: the shadow map was redrawn by each of the three render() calls of a
  frame (world, the shepherd's x-ray, the shepherd); now once. Flowers are 4-triangle cards (57 k for all of them),
  the forest edge's broadleaves a 180-triangle LOD, the fleece puffs one sphere step lighter. The lowest rung (what a
  GPU-less browser gets) also drops the fleece texture, the normal maps and everything past 280 m. Not measured:
  fps on a real phone.
- **Thumb bot** (production build, 390×844, real touch input, careful level bot, earlier days won, nothing bought,
  stepped clock 10 fps, rung 4), batch `LEVELS=1,10,20`:

  | Run | Level 1 | Level 10 | Level 20 (finale) |
  |---|---|---|---|
  | Tap 1 | 12/12, 6.8 wool, ★★★ | 19/20, goal met, ★ | 25/26, ram goal met, ★ |
  | Tap 2 | 12/12, 6.8 wool, ★★★ | 19/20, goal met, ★ | 25/26, ram goal met, ★ |
  | Tap 3 (final build) | 12/12, 6.8 wool, ★★★ | 19/20, goal met, ★ | 26/26, ram goal met, ★★ |
  | Joystick | 12/12, 7.6 wool, ★★★ | 20/20, goal met, ★★ | 26/26, goal met, ★★★ |

  Tap-to-move passes level 20 in every batch run again (it missed the ram goal in both look-pass batch runs). Runs
  1, 2 and the joystick run used the build before the last render-only changes (lowest-rung trims, mountains, wool
  tint); the logic is the same. The runs are nearly deterministic (stepped clock, seeded bots), so three runs show
  stability rather than spread. Nothing was tuned for the bot; the only changes in its path are the camera (farther,
  flatter) and the resting dog, so which of them made the difference is not measured.
- **Checks:** lint, typecheck, `npm test` (66: new `dogrest.test.ts`, the dog rests by a calm flock and gets up when
  the shepherd walks), build, e2e with `E2E_PORT=48917` 10/10. Two e2e waits for the results card went from 5 s to
  15 s: in the GPU-less browser the lowest rung runs ~6 fps (the look branch ~8.5; the farther camera sees more) and
  the day clock steps at most 0.1 s a frame.
- **Captures:** /mnt/user-data/outputs/homeward-look2-1..4.jpg (title, map, salaš, pasture),
  homeward-look2-vs-ref.jpg (top: the owner's title painting, Petr's map, salaš and pasture; below: the game).
  Tools: `tools/capture/look2-shots.ts`, `look2-compare.py`, `look2-budget.ts`, `map-tall.ts`.

Gaps against the references (honest): the 3D is still a low-poly toon world beside painted references (faceted
crowns, flat turf, no painterly light); Petr's framing is lower and wider (the whole flock spread small round the
shepherd with a big tree and spruces in the foreground): with our portrait lens the stream, bridge and cabin sit
small at the top; the big tree is in the groves and the forest edge, not by the shepherd; the lying collie is small
and often hidden by sheep; the salaš sheet is a static painting (bought tiers no longer show as buildings, only as
pips, toasts and icons); the map still repeats one painting (now without seams); the dog lies only when the
shepherd stands still; KTX2 not produced.

## Look pass (branch `look`, from `v1`)

Goal: the game as close as a 60 fps web game allows to Petr's references, `docs/design/reference/petr-reference.png`
(map, day card, salaš, pasture) and `petr-pasture.png` (the in-day screen he likes, supersedes the first pasture
panel). Local branch only: no push, no deploy.

- **UI, every screen.** Tokens (`src/styles/tokens.css`) rewritten: cream parchment, folk red, meadow green, gold,
  the dark green HUD bar, the striped ribbon, lips, the spring curve; Baloo 2 self-hosted (Czech glyphs). One
  family of parts in `main.css`: ribbon-edged cards that spring in, pill chips, round icon buttons, chunky buttons
  with a lip, a press-in and a springy release on every pressable. Restyled: title, settings (new Ovládání row),
  pause, confirm, map (dirt path, ringed pegs: won green, current red, locked grey; event badges and gifts), day
  card (big goal badge with the red count, star rules, the reward row, Mapa / Na pastvu), results (stars pop with
  sparks, coins fly from the total into the purse chip and it counts up, rank-up badge pops), the salaš sheet
  (illustrated icons, gold tier pips, green ticks, a built card pulses), toasts (building bought, look bought),
  event banners, the home call, the first-move hint (parchment bubble with the bouncing hand). Reduced motion
  turns off every loop, flight, spring and pop (system setting or Settings → Méně pohybu).
- **In-day HUD (second reference).** Dark green bar with embroidered flowers holding goal (with tick), coins and
  flock; day arc (sun → house → moon) with the "☾ m:ss" pill between sprigs and the safe-departure line under
  it; pause and the framed minimap on the right; big Domů (barn) bottom left and the whistle bottom right, both
  with sprigs.
- **Joystick (Petr).** Default "Joystick": drag anywhere on the grass and a cream ring with a knob appears under
  the thumb (dead zone, speed scales with tilt); a quick tap still taps (wolf → pursuit, shepherd, ground). Home
  and whistle stay where the reference has them. "Ťukání" keeps the v1 scheme. Keys and a gamepad (left stick,
  A whistle, B/Y home, Start pause) work in both. Logic: `DayInput.dir` length ≤ 1 scales the walk
  (`src/game/logic/stick.ts`, tests in `stick.test.ts`); the choice is saved (`settings.controls`).
- **Level map: Petr's painted valley** (`public/map/valley.webp`, AI-generated by Petr with ChatGPT, 1080 px, 287 kB):
  four copies stacked up the trail, every other one mirrored, each fading in over the sky of the one below; five
  pegs per copy placed along the painted dirt path (its centre line measured from the art, `MAP_PATH` in
  `levels-ui.ts`). On a phone the 3D valley is not drawn under it.
- **3D.** Warm golden light all day, the sun ahead-left with a glow in the sky, PCF soft shadow maps round the view
  (shadows from the flock, the figures, rocks and grove trees), haze scaled to the camera distance, a grading
  filter. Sheep: a cloud of 44 cream puffs with near-black face and legs. Shepherd: white shirt, red vest with
  brass buttons, brown trousers, wide black hat with an orange band and a feather, a staff with carved rings.
  Wildflower drifts (lupins, daisies, buttercups) along the forest edges, the stream and the rocks, a sprinkle
  everywhere else. Camera: behind-above the shepherd, the pasture and the hills ahead (wolf warnings zoom out). The
  map looks down the valley from high up and pans with the trail; the salaš sheet faces the pen and buildings.
- **Adaptive quality.** Rungs: full → resolution 0.8 → no shadow map → no grading → fewer flowers and resolution
  0.65; steps down while frames run under ~54 fps, saved in `settings.quality`. Phones use a 1024 shadow map.

Gaps against the references (honest): the 3D is still low-poly toon, not the painted/rendered look; no big
broadleaf tree, tourist-mark rock, lying collie (the dog sits), home pin over the gate or misty pine depth; the
salaš is behind the camera in play (the valley runs away from the pen), so the in-play shot cannot show the cabin
ahead as the reference does; the map repeats one painting four times (mirrored every other time; the seams are soft fades, the
path does not line up exactly across them); the salaš sheet shows our low-poly pen and huts, not the reference's
rich cabins with barrels and cheese; the sheep do not have a separate grazing head-down animation
beyond the existing one.

Checks and numbers for this pass are listed under "Look pass checks" below.

### Look pass checks

- `npm run lint`, `npm run typecheck`, `npm test` (64 unit tests; new: `stick.test.ts` 7 — dead zone, full tilt,
  half tilt, gamepad, knob, tilt scales the day's walk, a resting stick does not start the day;
  `settings.test.ts` 2 — controls and the saved quality rung), `npm run build`, `npm run test:e2e` with
  `E2E_PORT=48917`: all pass (10/10 e2e). One e2e expectation changed: the saved settings are matched with
  `toMatchObject` and now include `controls: 'joystick'` (the saved quality rung depends on the machine).
- Fixes found by the e2e: a tap now checks wolves before the shepherd (with the low camera his tall hit area
  reached over a wolf behind him); the lowest quality rung renders at 0.4 resolution without wildflowers (a
  GPU-less browser starts there: the software rasteriser is detected).
- **Thumb bot, both schemes** (production build, 390×844, real touch input, careful level bot, earlier days won,
  nothing bought, stepped clock at 10 fps, quality rung 4 to keep the sandbox's software GL quick):

  | Level | Joystick | Tap to move |
  |---|---|---|
  | 1 (wool 2) | 12/12 home, 7.8 wool, ★★★ | 12/12, 6.9 wool, ★★★ |
  | 10 (fair, cheese) | 20/20, goal met, ★★ | 18/20 (2 left out at dusk), goal met, ★ |
  | 20 (finale: ram, fog, 3 wolves) | 26/26, goal met, ★★★ | 26/26 home but the ram's fleece goal **missed** in both batch runs (1, 10, 20 in one page); run alone it was met, ★★ |

  So the joystick passes all three; tap-to-move passes 1 and 10 but not reliably 20 with the new low camera
  (v1 with the steep camera: ★★). Likely cause: from the low camera a tap at the edge of the playfield lands far
  away, so the thumb bot's far taps overshoot; next step: tune the tap clamp or the tap-scheme camera (a steeper
  tilt for "Ťukání") and re-run.

### Art to generate (ChatGPT, Petr's rights), in order of gain — delivered, used in look2

1. **Salaš backdrop for the salaš sheet** (replaces the low-poly view above the sheet), 1080×1350, top half matters:
   "Painted cozy game background, portrait, warm golden late-afternoon light: a Wallachian (Moravian Beskydy)
   mountain sheep farm 'salaš' seen from a meadow slightly above: two log cabins with wooden shingle roofs and a
   smoking stone chimney, a wooden fenced pen with fluffy cream sheep with black faces, a small dog kennel with a
   black-and-white border collie lying in front, wooden barrels, round cheese wheels on a rack, wildflowers
   (purple lupins, white daisies, yellow buttercups), spruce forest and soft hazy mountains behind. Stylised 3D
   casual mobile-game look, soft shadows, saturated greens, no text, no UI, no people."
2. **Title / attract background**, 1080×1920: "Same style and light: a shepherd from behind in a black wide-brim hat
   with an orange band and a feather, red vest, white embroidered shirt, brown trousers, carved wooden staff,
   standing among fluffy cream sheep on a flower meadow, a log cabin with chimney smoke and mountains far ahead,
   empty sky in the top third for the logo, no text."
3. **Building icons** (512×512 each, transparent background, same style, one object, three-quarter view): shearing
   shed with red-handled shears, wooden pen fence, dog kennel with a border collie, cheese dairy with cheese wheels,
   wooden footbridge, and the shepherd's hats (black, straw, green) and vests (red, blue, ochre).
4. **Wool texture** (1024×1024 seamless, cream curly sheep's wool close-up, soft light, no shadows baked) for the
   fleece material.
- **Frame cost** (`tools/capture/look-perf.ts`, level 20 with 26 sheep and three wolves out, 390×844 at DPR 2,
  software GL so only the CPU side and the counts mean anything): rung 0 game JS ≈ 4.5 ms/frame, 165 draw calls
  (shadow pass included), ≈ 1.8 M triangles; rung 2 (no shadow map) ≈ 75 calls, 1.3 M triangles; rung 4 ≈ 3.7 ms,
  ≈ 75 calls, ≈ 0.5 M triangles (v1: 70 calls, 0.48 M). The wildflowers are most of the extra triangles at the top
  rungs. Not measured: fps on a real phone.
- Captures: /mnt/user-data/outputs/homeward-look-1..4.jpg (map, day card, salaš, pasture),
  homeward-look-vs-ref.jpg (references above, the game below), homeward-look-ui-*.jpg (title, settings, pause,
  fair card, toast, hint, joystick, event, reward, results, missed). Tools: `tools/capture/look-shots.ts`,
  `look-compare.py`, `look-perf.ts`; `thumb-browser.ts` takes `CONTROLS=joystick|tap` and `QUALITY=n`.

## v1 phase 1 (Petr's feedback on v6)

Petr: "pastýř když jde mezi ovcemi skoro není vidět… je to hrozně málo času, aby se ovce napásly… chodím jen na jednu pastvinu a zpátky… vzdálenější pastviny nestíhám… a ani nemám důvod k nim chodit… koupil jsem si nůžky, druhého psa, rozšířil ohradu a co pak?? V podstatě sbírám peníze a nudím se."

- **The shepherd always reads.** Drawn 2.4× (was 1.95), a folk-red shirt and dark trousers (the sheep are cream), a soft ochre halo on the ground under him, sheep within 2.8 m in front of him drawn see-through (every other pixel left out, no sorting), and an ochre silhouette of him wherever a sheep or a tree hides him (his own render pass on layer 1 with `GreaterDepth` against the world's depth).
- **Longer days, real grazing.** A level day is 210 s (3.5 min; prototype days stay 100 s). A fleece fills in about 50 s on quality-1 grass (was 22 s), a tile is eaten in about 7 s by one sheep and grows back only 0.15 %/s, so a flock that stays gets less and less (unit test: each 30 s on one meadow gives less than the last; the naive bot's level 1 day: 2.0 wool in its first 20 s on the meadow, then +1.0 in the next 140 s). The home meadows by the pen were grazed yesterday (a third of their grass at dawn).
- **Reasons to go far.** Alpine meadows (gold flowers: the thick fleece up to 1.6 and the ram's show fleece), clover (white flowers: milk), herb meadows (purple flowers: herb bunches to pick) sit 140–250 m out: the top of the valley, the stream bank, the side meadows and the high pasture beyond the stream. The drove road: when the shepherd walks more than 26 m along his path the flock closes up and walks 30 % faster without grazing detours. The bridges over the stream were closed by the stream's clearance (a bug since v3); they are open now, and the salaš's footbridge (Lávka) adds a shortcut straight above the pen. The careful bot reaches the high pasture in about 40 s and still makes the home call.
- **Levels** (`level.ts`, `campaign.ts`, `goals.ts`). One level = one day with one goal and 1–3 stars (★ goal, ★★ + everyone home before dark, ★★★ + the bonus wool). Chapter 1 has 20 levels: 1–10, the fairs (5, 10, 15) and the finale (20) are hand-tuned in the recipe's `OVERRIDES`, 11–14 and 16–19 come from the generator (least-used goal, never the previous goal, balanced events, sawtooth difficulty). Goals: wool, all home, lost lambs, a foggy day, the ram to the fair, cheese, herbs. No two levels in a row share goal and event (unit test).
- **Map, day card, results.** The map is a trail of day pegs up the valley with stars, fair ribbons, the finale's bell, a gift on each peg that unlocks something and the event icon on the next three. The day card shows the goal (icon and number), a hint, the flock, the wolves, the event, the three star rules and the gift. In the day a goal tracker chip leads the HUD. The results count the flock in, then the stars, the goal line, the coins (wool, cheese, herbs, first-time stars, minus the cabbage), one rank bar, the new things at the salaš, and what the next star needs; Again / Salaš / Next day.
- **Second product.** Ewes grazing clover fill their udders (milk 0…1); at night the dairy makes cheese (3 / 2.5 / 2 milk per cheese by tier). The first dairy is a gift with level 9's win (cheese goals start at 10, so they are playable without buying).
- **Salaš** (`salas.ts`, `progress.ts`). Six buildings that stand by the pen and grow with their tier: shearing shed (fleece price 8 / 10 / 12 / 14.5), pens (own flock room 12 / 16 / 22 / 30 and +1 / 2 / 3 lambs after each won level; found lambs join too), dog kennel (second dog, quicker dogs, third dog), fences (wider gate, wolves off the home meadow, a bigger home meadow), dairy, footbridge; plus six looks (three hats, two vests, a golden bell). A level unlocks a tier (every level 1–19 brings something), the shepherd's rank gates tier 2 and 3, coins pay. Rank from XP (stars, wool, cheese, lambs, herbs, wolves bonked): Pasáček → Honák → Valach → Bača → Starý bača. The level sets the flock size; missing own sheep are lent by the village (grey fleece, half price). The salaš sheet keeps the valley above it, camera on the pen, the meadows and the wood behind.
- **Events, readable muted.** Lost lambs (a pulsing gold ring on the ground, a blinking lamb arrow at the screen edge, a banner when found; it trots after the shepherd and in with the Home button). Fog (the valley greys out beyond the shepherd, the haze closes in, the wolves' eyes and arrows still show; stragglers drift). The neighbour's cabbage (a fenced field with a scarecrow on the way up the valley, sheep love it, red flashes and falling coins over a sheep in it, a red bill chip; the dog drives them out first; the shepherd's paths go round it). Herb bunches (purple tufts, picked by walking over them). Wolves vary per level (1–3, their own times); the ram is too big for a lone wolf.
- **Save v2** (`homeward-flock.v2`). The prototype save migrates once: coins kept, shears/fence/second dog become the first tier of the shed/fences/kennel, settings and language kept, levels start at 1. Every field is checked on load. A level in progress resumes from Continue.
- **Bots** (`levelbot.ts`): careful (plans for the goal: lambs first, clover for cheese, the alpine meadow for the ram, herb bunches; moves on when a meadow is grazed out; answers every wolf near the flock; whistles a spread flock or sheep in the cabbage; Home on the home call), human (chases every wolf, no whistle), naive (the nearest good meadow all day, Home on the call: Petr's "one pasture and back").

### Level check (`npm run levels`, 10 runs per level and bot)

| Level | Goal | Event | Sheep | Wolves | Unlocks | bare | upgr | 3★ | naive | ★★★ wool |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | wool 2 | none | 12 | 1 | shed1 | 100 % | 100 % | 45 % | 100 % | 6.6 |
| 2 | home 14 | none | 14 | 1 | pens1 | 100 % | 90 % | 40 % | 100 % | 13.3 |
| 3 | wool 3 | none | 14 | 2 | kennel1 | 100 % | 100 % | 30 % | 0 % | 10.3 |
| 4 | herbs 4 | none | 16 | 2 | fences1 | 100 % | 100 % | 40 % | 0 % | 6.1 |
| 5 (fair) | ram 120 % | none | 16 | 2 | bridge1, hatBlack | 100 % | 100 % | 40 % | 0 % | 18.7 |
| 6 | lambs 1 | lamb | 16 | 1 | shed2 | 100 % | 100 % | 50 % | 0 % | 7.2 |
| 7 | wool 8 | none | 18 | 2 | pens2 | 100 % | 100 % | 30 % | 0 % | 11.7 |
| 8 | fog 16 | fog | 18 | 2 | kennel2 | 100 % | 100 % | 50 % | 100 % | 8 |
| 9 | lambs 2 | lamb | 18 | 2 | dairy1 | 100 % | 100 % | 30 % | 0 % | 6.4 |
| 10 (fair) | cheese 2 | none | 20 | 2 | fences2, hatStraw | 100 % | 100 % | 50 % | 100 % | 11.5 |
| 11 | ram 120 % | none | 21 | 2 | dairy2 | 90 % | 100 % | 30 % | 0 % | 18.6 |
| 12 | cheese 4 | none | 22 | 2 | shed3 | 100 % | 100 % | 40 % | 100 % | 11 |
| 13 | home 22 | cabbage | 22 | 1 | pens3 | 100 % | 100 % | 50 % | 100 % | 13.1 |
| 14 | herbs 4 | cabbage | 23 | 3 | cloakBlue | 100 % | 100 % | 40 % | 0 % | 13.5 |
| 15 (fair) | ram 120 % | cabbage | 22 | 3 | kennel3, hatGreen | 100 % | 100 % | 40 % | 0 % | 19.2 |
| 16 | fog 23 | fog | 25 | 3 | dairy3 | 100 % | 90 % | 10 % | 100 % | 12.7 |
| 17 | cheese 4 | none | 25 | 3 | fences3 | 90 % | 100 % | 50 % | 0 % | 12.2 |
| 18 | lambs 2 | lamb | 26 | 3 | cloakOchre | 90 % | 100 % | 40 % | 0 % | 11.3 |
| 19 | fog 24 | fog | 27 | 3 | bellGold | 100 % | 100 % | 30 % | 100 % | 12.9 |
| 20 (finale) | ram 120 % | fog | 26 | 3 | — | 95 % | 90 % | 35 % | 0 % | 18.9 |

`bare`: careful bot with no bought upgrades (only the gifts) meets the goal; `upgr`: with the salaš a careful player has at that level (from the economy pass); `3★`: share of 3-star runs with those upgrades; `naive`: the one-meadow player. Goal targets (wool, cheese, fog) come from the 20th percentile of the bare runs (scaled down on the teaching levels), the third-star wool from the 60th percentile of the 2-star upgraded runs. Every level is won by the bare careful bot in ≥ 90 % of runs (requirement ≥ 80 %). The naive player wins only the levels a near meadow can win (all home, fog, the first cheese days): the far meadows are now the point.

### Economy (`npm run economy careful 1`)

Two careful-bot campaigns through chapter 1 in order (a lost level is replayed), buying the cheapest building tier it can after every level and looks only when no building waits for coins:

| | Campaign 1 | Campaign 2 |
|---|---|---|
| Coins earned per level | 106–331 (mean ≈ 210) | 80–542 (mean ≈ 235) |
| Something bought after | 13 of 20 levels | 14 of 20 levels |
| First purchase | shed I after level 1 | pens I + shed I after level 2 |
| By the finale | every tier I, tier II of pens, shed, fences, dairy, kennel; fences III, pens III | the same plus shed III |
| Still to buy at the end | shed III, kennel III, dairy III (2 260) and six looks (1 440) | kennel III, dairy III (1 540) and six looks |
| Rank at the end | 11 (Valach) | 11 (Valach) |
| Own flock | 12 → 25 | 12 → 30 |

So coins never pile up with nothing to buy in chapter 1, and the last tier-3 buildings and the looks are what replays (stars give coins only once) and chapter 2 are for.

### Checks

- `npm run lint`, `npm run typecheck`, `npm test` (55 unit tests, 12 new for v1: the chapter's shape and variety, the bot check, a level played through, local depletion, the drove road, lambs, herbs, cabbage, fog, milk/cheese and the ram, progress and the salaš, save v2 migration), `npm run build`, `npm run test:e2e` with `E2E_PORT=48817` (10 tests, 3 new: a won level through the salaš to day 2, the map and a day card with an event, the events muted): all pass.
- **Thumb bot in the browser** (production build, 390×844 at DPR 2, real touch taps, `LEVELS=… STYLE=careful tools/capture/thumb-browser.ts`, no bought upgrades, earlier days won): level 1 12/12 home, 7.0 wool, ★★★; level 10 (fair, cheese, with the dairy gift) 20/20, goal met, ★★; level 20 (finale: ram, fog, 3 wolves) 26/26, goal met, ★★. A first run of level 10 on a save without day 9 won had no dairy and missed the cheese goal: that is the gift rule working (the map never opens day 10 before 9 is won); the tool now sets the earlier days won.
- **Not measured:** fps on a real phone with the extra shepherd pass (two draws of one figure) and the bigger valley props; the human-like bot on the levels (only careful and naive check them).
- **Captures:** /mnt/user-data/outputs/homeward-flock-v1a-*.jpg (card, map, shepherd, fog, clover, dairy, salas-0/1/3, lamb, cabbage, results) and homeward-flock-v1a.mp4 (52 s: day 9's card, the day with two lost lambs across the stream, results, the salaš growing tier by tier, the map). Tools: `tools/capture/v1-shots.ts`, `v1-extra.ts`, `v1-video.ts`.

## Phase 2 (next)

- **Petr plays chapter 1** (the plan's week-1 checkpoint): does the day card make him go farther, is 3.5 min right, are the stars fair, does the salaš make him want the next level.
- **The fair must look different** (critic condition 4): today a fair day is a red-ribbon peg, a "Jarmark" tag and the ram goal; the village with stalls and the procession through it at dusk are not built yet.
- **Storm** (dark cloud shadow, lightning scatters the flock, grass grows back faster after it) and the **wandering ram / breeds** (merino, black sheep), then **chapter 2** "Léto na horní pastvině" (levels 21–40) from the same generator.
- **Salašnický čuvač** (the guardian dog of the plan's level 15) as a kennel tier that guards instead of a third collie; the **tržní stánek** later.
- **The diorama map** (the valley from above with the trail) instead of the DOM trail; the gift pegs show the building itself.
- **Grass memory between days** (a meadow grazed today is thin tomorrow) if Petr wants the "regrows over days" literal; today it is the pre-grazed home meadows.
- **Looks**: hats and vests are colours on the same figure; proper models, two more looks (plan: 8), the daily reward and the "next thing in N levels" bar.
- **Hand tuning** of 1–10 and the fairs from Petr's play; the human-like bot on every level (only careful and naive check the levels now); real-phone fps with the extra shepherd pass.
- **Before release**: the CrazyGames adapter, covers (pasture at dusk, never the salaš or the map), the critic's pass.

## v6 (Petr's feedback on v5)

Petr: "Dobrý, ale já tam hraju a odháním vlky a pak se nestihnu vrátit do ohrady." Then: most people play with the sound off, so every cue must work without audio; and he wants a clear timer, not just the sun arc.

- **Safe departure** (`src/game/logic/home.ts`, pure). The walk home is measured along the real path (A*, round rocks, the stream and the pen fence) from the flock to the pen, at the homing pace (5.2 m/s) plus 4 s slack; the latest safe departure is sunset minus that. Re-planned every 0.5 s, so it moves live. `homeward()` (pen marker) now reads it too.
- **Timer** (HUD, under a smaller sun arc): time until night as m:ss (real seconds; after sunset the moonlit grace, in dusk blue), and under it "Home in 0:35" counting to the safe departure: calm, amber from 20 s, red and pulsing from the home call, then "Go home now!"; green "Heading home" while the Home button leads. A little house on the sun arc marks the safe departure, moving live, gold and pulsing at the call.
- **Home call** 6 s before the safe departure (once; event `homeCall`): a big gold banner with the pen icon, a warm orange glow round the screen edges (three slow pulses, then steady until the flock sets off), the Home button grows and glows, the pen pulses gold on the minimap, the pen edge arrow turns gold and pulses, a phone vibration (where supported), and a horn (synthesised). All visual cues work with the sound off; the wolf warning also vibrates now.
- **Home button** (bottom left, always there; `H` on a keyboard). One tap: the shepherd walks the A* path into the pen at 5.4 m/s, waiting (slowing to a stop) when the flock falls more than ~16 m behind; the flock follows tight like a whistle regroup and 25 % faster, no grazing detours, stragglers follow fully; the dog is strict about strays. A sheep that walks into the pen counts even if it never left the gate area. A ground tap, hold or keys cancel it. A wolf tap interrupts it; after the bonk (or give-up) he picks the walk home up again by himself.
- **Fairer wolves.** Wolves come in the middle of the day (wolf i at 20 % + 14 % × i of the day: 20, 34, 48 s), not at dusk. No new attack (first show, return or the alpine meadow's wolf) once the home call has come (or in the 2 s before it), or while Home leads. A wolf that got the crook stays in the wood 30 s (a dog-chased one 10 s, was 4). Pursuit gives up after 8 s (was 12). While the shepherd pursues a wolf the flock stays put (the dog minds it) instead of trailing after him to the forest. A far-side wolf comes out on the near forest edge instead (no 70 m runs). Encounter cost for the human-like bot: mean 5.5 s, p90 8.6 s, max 11.1 s of day time.
- **Dusk.** Moonlit grace 20 s (was 15). New: in the dark, every 2.5 s the sheep out farthest from the gate (≥ 15 m) slips off into the wood till morning (counts as left out). So lingering costs a few sheep, not the whole flock.
- **Bots.** `human`: chases every wolf a second after it shows, never whistles, presses Home only on the home call (in the browser only once the screen shows it: glowing button or red countdown, i.e. muted). `linger`: the same, but presses Home 20 s after the call. `npm run sim -- 30 human` also prints the wolf encounter cost and when Home was pressed.
- **Tests.** `home.test.ts`: the path-based travel time and detour round the pen, the live re-plan and the single home call, no attacks after the call, Home brings the flock in within the predicted time, a wolf tap interrupts Home and it resumes, a ground tap cancels it, human ≥ 90 % and linger loses some, the bonked wolf's rest. e2e: the timer, the home call without sound (banner, big glowing button, red countdown), Home leads the flock in, a wolf tap mid-way and the walk home resumes. `tools/capture/home-shots.ts` takes the phone screenshots.

### Kill criteria, re-checked for v6

| | Result |
|---|---|
| (b) day 3 on 390×844, one thumb, ≥ 80 % home | **Pass.** Logic, 30 runs × 3 days (`npm run sim`), sheep home on days 1 / 2 / 3: human 100 / 100 / 100 % (min 100 %; wool 29.0 / 20.5 / 14.5), linger (Home 20 s late) 90 / 92 / 93 % (2.1 left out a day), careful 100 / 100 / 99 % (wool day 3 43.4), naive 99 / 99 / 99 %, greedy 100 / 100 / 99 %. Browser: the human-like bot with real touch taps in the production build at DPR 2 (`STYLE=human tools/capture/thumb-browser.ts`; Home tapped only once the screen showed the call): day 1 20/20, day 2 26/26, day 3 32/32 (80 taps over three days). |
| (c) 60 fps with 40 sheep | Not re-measured: the HUD adds a timer and the A* home path every 0.5 s (≈ 1 ms when the line to the pen is blocked). |
| (a) the first minute is fun | **Needs Petr again.** |

Note: the human-like player's wool is low on day 3 (14.5 vs 43 for the careful bot): chasing every wolf costs grazing time. Fine for "get home", but the next tuning question.

## v5 (Petr's feedback on v4)

Petr: "Není to špatné, ale ještě by to chtělo, aby když ovládám pastýře a objeví se vlk a já na něj kliknu, aby se pastýř adaptoval na pohyb vlka… ne že ho budu někde nahánět."

- **Pursuit** (`src/game/logic/pursuit.ts`, pure). A tap on a wolf, on its edge arrow or on its red head on the minimap (small or big) sets the shepherd to pursue it. Each step he aims at the intercept point: the wolf's position led by its velocity for the time he needs to meet it (solved exactly, capped at 2 s; straight at the wolf within 4 m or while it stands warning). Clear line: he runs straight at it; otherwise an A* path round rocks, trees and the stream, re-planned every 0.25 s. He sprints at 9.6 m/s (the wolf drives a sheep at about 6–7.3, runs at 7.5) with twice the usual acceleration. The crook lands by itself from 3.4 m (from the wolf, not the sheep, when it is the wolf he is after), the wolf yelps and runs, the sheep turns back.
- **After it** he walks back to the near edge of the flock and stops (also when he gives up after 12 s or the dog drove the wolf off). A tap on the ground, a hold or the keys call him off at once.
- **Marking.** A red dashed line on the ground from him to the wolf, marching towards it; a turning red target ring with four ticks on the wolf; a red line on the minimap; a dashed outline on the wolf's edge arrow while it is off screen.
- **Assist** (Settings → "Pomoc proti vlkům", on by default, saved): a wolf grabbing a sheep within 10 m of the shepherd makes him go after it without a tap, with a click cue. It fires only at the grab, so it never overrules a player who called him off.
- **Tests.** `pursuit.test.ts`: the intercept maths (standing, crossing, faster and slower targets), the speeds, a herded sheep saved with the crook and the walk back, leading beats tail-chasing a crossing wolf, a rock in the way, ground tap and time-out end it, the assist on and off. e2e: tap a moving wolf on a 390×844 screen, he runs it down and bonks it; the minimap head starts a pursuit; a ground tap ends it; the setting reaches the day at once. `tools/capture/pursuit-shot.ts` takes phone screenshots of a pursuit.

### Kill criteria, re-checked for v5

| | Result |
|---|---|
| (b) day 3 on 390×844, one thumb, ≥ 80 % home | **Pass.** Careful thumb bot, real touch taps, production build at DPR 2, each day started fresh (`START_DAY`): day 1 20/20, day 2 26/26, day 3 31/32. Logic, 30 runs × 3 days (`npm run sim`), day 3: careful 100 % mean (min 97 %), naive 99 % (min 97 %, chased 0.2 per day; with `ASSIST=0` 99 %, min 94 %, chased 0.4), late with zero slack 100 % (min 97 %), greedy 100 %, safe 100 %. Wool: careful day 3 42.8 (unchanged). |
| (c) 60 fps with 40 sheep | Not re-measured: the pursuit adds one instanced mesh (≤ 64 dashes) and a straight-line check per step; the A* runs at most 4× a second and only when the line is blocked. |
| (a) the first minute is fun | **Needs Petr again.** |

## v4 (Petr's feedback on v3, played on his phone)

Petr: "no basic controls: no menu, no way to quit, no settings"; "the field is too close: I cannot see where I am going, where the pasture is or where the wolves come from; I see them at the edge but cannot get there in time"; "I see no progress while the sheep graze".

- **Menu.** A round menu button (top right, always there) opens a pause sheet: Resume, Settings, Restart day, Quit to title. Esc or P opens and closes it. The title screen has Continue (when there is a save, "Continue · day N"), New game (asks first if it would wipe progress) and Settings. Settings: effects and music volume, language (CS/EN), default camera (near / normal / far), reduce motion. All of it is saved. The day in progress is saved on pause, on quit and when the tab hides (`src/game/logic/snapshot.ts`), and Continue resumes it at the same moment.
- **Music.** New: a synthesised shepherd's pipe (slow pentatonic phrases over a drone, lower at dusk), with its own volume.
- **Camera.** 46 m back in portrait (was 28), a steeper tilt and a wider portrait lens, so the way ahead, the meadows and the forest edges are on screen; the figures are drawn larger to stay readable (sheep 1.6×, shepherd 1.95×, dog 2×, wolf 2.4×). When a wolf is about, the camera zooms out (up to 1.6×) and leads towards it, as far as keeps the shepherd and the whole flock in view.
- **Minimap** (top right, under the menu button): valley outline, woods, stream and bridges, rocks, the pen; pasture quality by colour (pale thin grass, green meadows, gold alpine meadow with flowers); flock, shepherd (with his destination), dog; wolves as red heads with an expanding blip; the camera's view as a frame. Tap to enlarge; a tap on the big map sends the shepherd there.
- **Wolf warning.** 7 s heads-up at the forest edge (was 3.5) with a howl, a minimap blip and a red edge arrow with a countdown ring and the seconds until the wolf reaches the flock. Wolves trot in at 5 m/s until 14 m from their prey (were 8.5 m/s all the way), then 7.5. The dog runs 11 m/s (10), watches 20 m round the flock (14) and notices a herded sheep after 2 s (3). Tap a wolf, or its edge arrow, and the shepherd sprints at it at 1.6× (1.25×).
- **Grazing progress.** Each sheep's fleece puffs up in four visible steps, each with a pop, a "+wool" sparkle and a soft tick. HUD: coins (purse plus today's fleece), sheep out and home, wool today with a flock fleece bar 0–100 %, the sun arc. Grazed turf turns darker and shorter and grows back (1 % per second).
- **Tools.** `tools/capture/v4-shots.ts` (phone screenshots of the v4 UI); `thumb-browser.ts` taps a wolf's edge arrow when the wolf is off screen, keeps playfield taps below the taller HUD, takes video frames before a tap (a slow screenshot between a tap and the next step turned taps into holds), and takes `START_DAY`.

### Kill criteria, re-checked for v4

| | Result |
|---|---|
| (b) day 3 on 390×844, one thumb, ≥ 80 % home | **Pass.** Careful thumb bot with real touch taps in the production build at DPR 2 (`tools/capture/thumb-browser.ts`, new camera, taller HUD, wolf edge arrows tapped when the wolf is off screen): day 1 20/20, day 2 26/26, day 3 32/32 (422 taps over three days). Straight into day 3 with only the shears: 31/32. Logic, 30 runs × 3 days (`npm run sim`), day 3: careful 100 % mean (min 97 %), naive 99 % (min 94 %, chased 0.4 per day; v3: 93 %, 2.2), late with zero slack 99 % (min 97 %), greedy 99 %, safe 100 %. Wool: careful day 3 42.8 (v3 39.2; the grass regrowth). |
| (c) 60 fps with 40 sheep | **CPU fine.** `tools/capture/perf.ts` at 390×844, 40 sheep, 3 wolves, dusk: game JS 1.84 ms per frame (logic 0.30, scene 0.67, HUD 0.87 — the minimap redraw is most of the HUD's rise from 0.17), 70 draw calls, about 482 k triangles (v3: 463 k; the pulled-back camera sees more). Still no real-device fps. |
| (a) the first minute is fun | **Needs Petr again.** |

Still open: the sheep are procedural; `?test` hooks are on in production builds; wolves are now mild even for a passive player (see the sims), which is the next tuning question once Petr has played.

## v3 (Petr's feedback on v2, played on an iPhone)

Petr: "the wolf looks like a red circle, not a wolf"; "the playing field is small, at the edge there was no graphics"; "overall the art looks the same".

- **Readable at phone size.** Default camera 28 m in portrait (was 34), and the figures are drawn larger than their logic size (`src/game/render3d/scale.ts`: sheep 1.3, shepherd 1.35, dog 1.5, wolf 1.8). Pinch (two fingers) and the scroll wheel or +/− zoom between 0.72× and 1.6× of that distance; a pinch never taps or steers. Tap hit tests scale with the figures.
- **Animated glTF characters (CC0, Quaternius; THIRD_PARTY_NOTICES.md).** Wolf (walk, run, idle, hit, attack), a black-and-white sheepdog made from the Shiba Inu (curled tail high, smaller), and the shepherd from Quaternius' animated man (idle, walk, run; the sword slash is scrubbed in step with the logic's crook swing) with our valašský hat and crook on his head and hand bones. All recoloured and drawn with the game's toon material and rim. `public/models/*.glb`, meshopt-compressed, 0.95 MB together; they stream in after the first frame and the procedural rigs stand in until then (or for good if loading fails).
- **Wolves read body first, red second.** Darker grey coat, pale belly and muzzle, unlit amber eyes (and a small glow at dusk); the red is a thin rim on the model (rim power 4.5) and a thin, faint ring on the ground (was a thick ring and a big glow). Off screen: a red wolf-head marker at the edge (was eyes); zoomed far out, a small wolf-head badge floats over a wolf drawn under 26 px.
- **No pink wool at dusk.** The dusk sun stays amber and turns to a neutral moonlight (no magenta); shorn wool is a neutral grey-cream.
- **A bigger valley, never an empty edge.** 200 × 260 m (2.2× the area). The v2 valley is the core at (40, 60), so meadows, pen and the wolves' timing play as tuned. Round it: a meandering stream across the top with two plank bridges (sheep, dog and shepherd cross only there; paths route over them) and a high pasture beyond it, rocky outcrops and side meadows left and right, and woodland groves on the old forest lines (trunks are obstacles; the wolves wait and come out there). Outside the valley a dense forest wall on all four sides (full trees in the front rows, a 30-triangle LOD behind, one instanced mesh per side and detail), hills beyond, and a ring of snow-capped mountains for the title shot.

### Kill criteria, re-checked for v3

| | Result |
|---|---|
| (b) day 3 on 390×844, one thumb, ≥ 80 % home | **Pass.** Careful thumb bot with real touch taps in the production build (`tools/capture/thumb-browser.ts`, new camera and hit tests): day 1 19/20 (95 %), day 2 23/26 (88 %), day 3 32/32. Logic, 30 runs × 3 days (`npm run sim`): careful day 3 99 % mean (min 91 %), naive 93 % (min 81 %, 30/30 ≥ 80 %), late with zero slack 92 % mean, 28/30 runs ≥ 80 %, safe 100 %. |
| (c) 60 fps with 40 sheep | **CPU fine, triangles up.** `tools/capture/perf.ts` at 390×844, 40 sheep, 3 wolves, dusk: game JS 1.09 ms per frame (logic 0.36, scene 0.56, HUD 0.17), 63 draw calls, about 463 k triangles (v2: 270 k; the forest wall and the bigger grass field). The forest is cut into 50 m instanced stretches so off-screen ones are culled; next cuts if a phone struggles: chunk the grass tufts the same way, fewer front-row spruces. Still no real-device fps. |
| (a) the first minute is fun | **Needs Petr again.** |

Still open from this round: the sheep are procedural (no good CC0 animated sheep reachable; see LOG); the pen at dusk stays warm because of the lantern light; `?test` hooks still on in production builds.

## Rework v2 (Petr's feedback on round 1)

Petr: the art was not good enough (sheep, dogs, wolves), the shepherd slid instead of walking, he wanted a crook-and-run-off animation for wolves, tap-to-move controls and wolves marked red.

- **Art.** All figures rebuilt procedurally (`render3d/models.ts`, `render3d/rigs.ts`): toon shading in four soft bands plus a rim light. Sheep are clusters of wool puffs with a dark face, big eyes, droopy pink-lined ears; the fleece grows from a lean, beige shorn sheep to a big white ball. The shepherd is a jointed figure (valašský hat with a red band and feather, sheepskin vest, wool cloak, crook) with a walk cycle (knees, arm swing, bob, lean into turns), an idle (breathing, looking round) and smooth turning. The border collie trots, gallops, sits when idle and snaps its head up when barking (sound arcs). Wolves are long-snouted, grey, with narrow amber eyes; they stalk head-low, stand dazed when hit and flee with the tail tucked. Every wolf has a pulsing red rim light, a red ground ring and a red glow; HUD wolf markers are red.
- **Scenery.** Gradient sky dome, world-space mottled turf (no more tile squares), 3D flower clumps on the flower meadows (they shrink as grazed), grass clumps and single flowers on the plain pasture, mossy rounded rocks, spruces with beeches and bushes along the edge, a log salaš with a shingle roof, chimney smoke and a window that lights at dusk, split-rail fences. Dusk light is less pink.
- **Controls.** Tap the shepherd to select him (gold ring); tap the ground and he walks there round rocks and fences (A* on a 1 m grid, string-pulled), with a ghost figure and a ring at the destination and dots along the path. A direct tap on the ground works too; hold or drag on the ground is the quick move; a tap on the shepherd stops him. A tap on a wolf sends him running after it. The whistle stays a button; the dog is fully automatic.
- **Wolf encounter.** Within 3.4 m the shepherd swings the crook (up, chop, recover), an impact star and a dust puff pop, the wolf yelps, stands dazed for a moment and runs off into the forest, tail down. The dog still chases wolves off with a bark.
- **Economy.** Wool 4 coins per fleece (was 12), upgrades 150 / 260 / 400 (was 150 / 220 / 300): about one upgrade every second day.
- **Camera.** Closer (34 m instead of 47 in portrait), centred on the shepherd.
- **Tools.** `tools/capture/thumb-browser.ts` now plays with real taps (spot, wolf, self-tap to stop, whistle); `tools/capture/stage.ts` stages close-ups (grazing, selection, the crook bonk frame by frame, a line-up of all figures). New unit tests for paths, tap-to-move and the bonk; new e2e for select → target → walk and tap a wolf → crook.

## Kill criteria, re-checked for v2 (2026-12-19)

| | Result |
|---|---|
| (b) day 3 on 390×844, ≥ 80 % home | **Pass.** Real game, production build, 390×844 at DPR 2, real touch taps from the careful bot (`tools/capture/thumb-browser.ts`, stepped clock, taps off screen go to the screen edge in that direction): day 1 19/20 (95 %), day 2 25/26 (96 %), day 3 32/32 (100 %), about 125 taps per day. Logic only, 30 runs × 3 days (`npm run sim -- 30 <style>`), day 3: careful 99 % mean (min 97 %), naive 94 % (min 84 %, all ≥ 80 %), greedy 99 %, safe 100 %. |
| (c) 60 fps with 40 sheep | **CPU case holds; triangles went up.** `tools/capture/perf.ts` (40 sheep, 3 wolves, dusk, phone 390×844): game JS 0.76 ms per frame (logic 0.22, scene update 0.36, HUD 0.17), 3.1 ms at 4× CPU throttle; 34 draw calls. The new art costs about 270 k triangles per frame (round 1: 61 k), mostly the wool puffs (≈ 1.4 k per sheep), sheep heads, trees and flower clumps; fine for a mid-range GPU, but the first thing to cut if a real phone struggles (LOD for far sheep, fewer decor clumps). Still no GPU or real device here, so fps is not measured. |
| (a) the first minute is fun | **Needs Petr again.** |

## Done (round 1)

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

## Tuning round 1 (wolves, night, alpine meadow)

- **Wolves are a real threat now:** they come out a little ahead of the flock's route, aim where a sheep will be, and pick edge sheep away from the lantern. A caught sheep is no longer gone at once: the wolf herds it toward the forest at 6 m/s with a red ring and an edge marker; for 5 s the shepherd (6 m) or the dog (6.5 m) can take it back. The dog notices only after 3 s and stops engaging stalking wolves while it is fetching a stray.
- **Milder night:** sunset is followed by 15 s of moonlight (the moon shrinks on the sun arc); then sheep within 30 m of the gate slip in with their wool, the rest spend the night out and come back at dawn without wool. Nothing is ever lost for good.
- **Choice per day: the alpine meadow.** Every day has a flower-thick meadow by the forest (grass 1.8: about 3× the wool rate, fleece up to 1.6). From 30 % of the day a flock grazing there draws its own wolf, again and again.
- **Measured (logic, 30 runs × 3 days, `npm run sim -- 30 <style> [margin]`), day 3 sheep home / lost to wolves per day:** careful 100 % / 0.0; naive (never answers wolves or whistles) 96 % / 1.1 (with upgrades bought); late (careful, leaves with zero slack) 97 % mean, 29/30 runs ≥ 80 %, 6.8 sheep slip in at night, 1.0 out overnight; safe-late (skips the alpine meadow) 99 %. Day 3 without upgrades (15 runs): naive gets 4.7 sheep caught per day, the dog saves about half, ~2.3 lost; careful gets 1.3 caught and saves all.
- **Browser check (round 1):** careful thumb bot at 390×844 with real touch events: day 1 20/20, day 2 26/26, day 3 32/32 (it walks at every wolf, so no sheep was caught). The rescue screenshot (phone-7) is staged through the `?test` hooks.
- **Economy now leans to the alpine meadow:** careful wool on day 3 is 38.9 vs 28.6 for the safe route, so coins run high (≈ 600 on day 3) and all three upgrades are affordable by day 3. Needs a price pass before a full version.

## Open (in priority order)

1. Petr to play v6 (muted): the timer, the home call, the Home button; then v5's wolf pursuit, v4's menu, camera, minimap and grazing progress.
2. Human playtest on a mid Android phone: first-minute fun, real fps with the ≈ 270 k-triangle scene.
3. Sound is still synthesised placeholder (the bonk and yelp too); real samples before any portal build.
4. Not in the prototype: CrazyGames/Poki adapter, music, onboarding beyond the hint, a 60-day economy simulation, more valleys.
5. `?test` hooks also work in the production build; remove before any portal build.
