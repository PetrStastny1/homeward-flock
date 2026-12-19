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
