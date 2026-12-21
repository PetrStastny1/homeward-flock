import type { HerdGroup, LevelSpec } from './level.ts'
import type { Vec } from './vec.ts'

/**
 * Herding chapter (Dec 2026, Petr: "postavit to na nahánění … vlci mu ty ovce budou fakt krást"). Each level
 * starts out on the pasture with the flock grazing in groups; the shepherd and his dog drive them into the pen
 * (gate at 100, 238) before the time runs out, while wolves come out of the forest and drive sheep off.
 *
 * The draft below is the design; `length` and `par` were set from the herding bot (tools/herd-levels.ts):
 * length ≈ 1.6 × the bot's slower runs, par ≈ the bot's median time. The terrain is the valley's fixed one
 * (rocks, groves, the stream with its two bridges); the meadows only colour the grass.
 */
export interface HerdDraft {
  groups: HerdGroup[]
  start: Vec
  /** Wolves, as day fractions of the level's time. */
  wolfTimes: number[]
  /** Seconds the level gives. */
  length: number
  /** Third star: all in within this many seconds. */
  par: number
  /** Sheep needed for the first star. */
  need: number
}

const g = (x: number, y: number, n: number, r = 5): HerdGroup => ({ x, y, n, r })

export const HERD_DRAFTS: readonly HerdDraft[] = [
  // 1: one small group straight above the gate. Walk round behind them and push.
  { groups: [g(100, 196, 8, 4)], start: { x: 100, y: 172 }, wolfTimes: [], length: 45, par: 22, need: 6 },
  // 2: two groups: bring them together first.
  { groups: [g(78, 188, 5), g(124, 182, 5)], start: { x: 100, y: 160 }, wolfTimes: [], length: 80, par: 50, need: 8 },
  // 3: the first wolf.
  { groups: [g(100, 165, 10, 6)], start: { x: 100, y: 140 }, wolfTimes: [0.17], length: 60, par: 38, need: 8 },
  // 4: two groups wide apart and a wolf.
  { groups: [g(68, 168, 6), g(132, 158, 6)], start: { x: 100, y: 140 }, wolfTimes: [0.12], length: 95, par: 62, need: 10 },
  // 5: farther up the valley, two wolves.
  { groups: [g(100, 125, 12, 7)], start: { x: 100, y: 100 }, wolfTimes: [0.12, 0.3], length: 80, par: 50, need: 10 },
  // 6: three groups, two wolves at once from two sides: one for him, one for the dog.
  { groups: [g(66, 142, 5), g(100, 112, 5), g(136, 150, 4)], start: { x: 100, y: 90 }, wolfTimes: [0.12, 0.12], length: 120, par: 80, need: 11 },
  // 7: high in the valley, round the groves.
  { groups: [g(70, 98, 7), g(130, 102, 7)], start: { x: 100, y: 80 }, wolfTimes: [0.08, 0.08, 0.35], length: 160, par: 95, need: 11 },
  // 8: a big flock spread out, wolves in pairs.
  { groups: [g(62, 120, 5), g(100, 92, 6), g(140, 128, 5)], start: { x: 100, y: 75 }, wolfTimes: [0.07, 0.07, 0.3, 0.3], length: 150, par: 95, need: 13 },
]

/**
 * Herding levels on top of chapter 1's levels: the same ids, seeds and salaš unlocks, so progress, coins and the
 * salaš work as before; the goal, the flock, the wolves and the clock are the herding draft's.
 */
export function herdLevels(base: readonly LevelSpec[]): LevelSpec[] {
  return HERD_DRAFTS.map((d, i) => {
    const b = base[i]
    const sheep = d.groups.reduce((a, gr) => a + gr.n, 0)
    return {
      ...b,
      sheep,
      wolves: d.wolfTimes.length,
      wolfTimes: d.wolfTimes,
      prizeWolf: false,
      prize: null,
      length: d.length,
      event: 'none',
      fog: null,
      lambs: [],
      cabbage: null,
      herbs: [],
      ram: false,
      goal: { type: 'herd', target: d.need },
      bonusWool: 0,
      herd: { groups: d.groups, start: d.start, par: d.par, wool: 0.5 },
      check: undefined,
    }
  })
}
