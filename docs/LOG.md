# Decisions

Prototype decisions taken without Petr (no arbiter was available to this agent); all are cheap to change.

| Date | Question | Decision | Why | Petr to confirm |
|---|---|---|---|---|
| 2026-12-19 | Branch: the brief said "branch main", the dev rules say never commit to main | `main` has only the initial commit; the work is on `prototype` | Keeps both: the repo's default branch is main, no work lands on it | no |
| 2026-12-19 | Camera: follow the shepherd (task) or the flock centre (designer) | Shepherd, leaning 30 % toward the flock; on touch he sits above the thumb | The task says shepherd; the lean keeps the flock in frame | no |
| 2026-12-19 | Wolves from day 1 (task) or from day 4 (designer) | From day 1: 1, 2, 3 wolves | The 3-day test must include wolves | no |
| 2026-12-19 | What makes going far worth it | Wool per second ∝ grass quality²; near meadows are trampled | Gives the "how far" decision a real payoff | no |
| 2026-12-19 | Flock growth across the 3 days | +6 lambs overnight (20 → 26 → 32), not a shop item | Brief asks for slightly harder days; keeps the shop at the 3 asked upgrades | no |
| 2026-12-19 | "Faster shearing" upgrade with no shearing time in the prototype | Sharp shears: +30 % coins per fleece | Same meaning for the economy, nothing new to build | yes |
| 2026-12-19 | Fence upgrade effect | Wider gate with a funnel, and wolves keep out of a 30 m home meadow | Makes the last stretch home safer, which is what a fence buys a shepherd | no |
| 2026-12-19 | Night rule | Sheep outside at nightfall run off and return next day without wool, as the brief says; a lantern marker pulses when it is time to leave | Fairness: the player is warned before it is too late | yes (cliff may be too harsh, see STATUS) |
| 2026-12-19 | Dog AI vs one thumb | Dog works on its own; tap only redirects it; whistle is a separate big button | Critic condition 3: a day must play with one thumb | no |
| 2026-12-19 | Boids neighbour search | Plain O(n²) over ≤ 40 sheep | 1 600 pairs per step costs ~0.1 ms; a grid adds code without saving time | no |
| 2026-12-19 | Bundle size warning (three.js chunk 574 kB, 143 kB gzip) | Left as is | Well under the 8 MB first-load limit | no |
| 2026-12-19 | Wolf threat: instant bolt or a rescue window | A caught sheep is herded off for 5 s (red ring); shepherd or dog can take it back; the dog notices after 3 s | Real threat for a passive player, fair for one who reacts (coordinator's round-1 brief) | no |
| 2026-12-19 | Milder night: a chance to lose each straggler, or all back without wool | 15 s moonlit grace, then sheep within 30 m of the gate slip in with wool, the rest return at dawn without wool; no random loss | Reads best: no hidden dice, nothing lost for good, distance to home is visible | yes |
| 2026-12-19 | Extra choice per day | Alpine meadow by the forest: ~3× wool rate, thicker fleece, its own early wolf | "Richer but farther and riskier" is the hook's decision made concrete | no |
| 2026-12-19 | v2 controls: tap-to-move (Petr) vs the old hold-to-steer | Tap the shepherd to select him (gold ring), tap the ground: he walks there on an A* path round rocks and fences, a ghost figure and a pulsing ring mark the spot, dots show the path. A direct tap on the ground works without selecting; hold or drag on the ground is the quick move (old analogue steering). A tap on the shepherd stops him | Petr's request, with the friendlier direct tap kept; the hint teaches select → target | no |
| 2026-12-19 | Tap on a wolf | The shepherd runs after it (1.25× speed) and gives it the crook within 3.4 m: swing, impact star, yelp; the wolf stands dazed 0.25 s, then runs into the forest with its tail down. Nothing is hurt | Petr's "přetáhne ho holí a vlk zdrhne"; the run lets him catch a wolf that is driving a sheep off | no |
| 2026-12-19 | Dog commands | A plain tap now moves the shepherd, so the dog is fully automatic; the logic keeps `sendDog` for tools | One meaning per gesture; the dog AI already handles strays and wolves | yes |
| 2026-12-19 | Art approach | Procedural three.js models (no Blender here): smooth primitives with vertex colours, toon shading (4 bands) and a rim light; figures are small hierarchies of parts animated in code (walk cycle, idle, sit, bark, stalk, flee, swing) | One draw call per part, no asset pipeline, no download weight | no |
| 2026-12-19 | Wolves as the enemy | Strong red rim light on the wolf material (pulsing), a red ring and a soft red glow on the ground; HUD wolf markers red, shown only when the wolf is really off screen | Petr: "vlky bude zobrazovat červeně"; no extra draw call for the rim | no |
| 2026-12-19 | Economy price pass | Wool 12 → 4 coins per fleece; upgrades 150 / 260 / 400. Careful play: shears after day 2, fence after day 3, second dog after day 5 (`DAYS=6 npm run sim -- 20`) | Coins came far too fast (≈600 a day) | yes |
| 2026-12-19 | Camera | Closer (34 m in portrait instead of 47) and centred on the shepherd, since the thumb no longer covers him | Figures read on a phone; tapping needs no thumb clearance | no |
| 2026-12-19 | v3 readability on a phone | Camera 28 m (from 34) plus figures drawn 1.3–1.8× their logic size; pinch/wheel zoom 0.72–1.6× | Petr: the wolf read as a red circle; closer alone would shrink the herding view too much | no |
| 2026-12-19 | v3 art: procedural vs bought/CC0 models | CC0 Quaternius glTF for wolf, dog and shepherd, recoloured, toon-shaded, AnimationMixer; procedural rigs kept as fallback. Sheep stay procedural | Petr: the art looks the same. The only CC0 sheep reachable (Quaternius 2018 farm sheep) is blocky and has only Idle and Jump; 40 skinned sheep would also cost far more than the instanced flock | yes |
| 2026-12-19 | v3 world size | 200 × 260 m with the v2 valley as the core; new zones round it; wolves come out of groves on the old forest lines | Petr: the field felt small with nothing at the edge. Keeping the core keeps the tuned distances and wolf timing | no |
| 2026-12-19 | Stream crossing | Stream is an obstacle (as fence-like segments) with two bridge gaps; wolves ignore it | A visible reason to route the flock, no swimming sheep | yes |
