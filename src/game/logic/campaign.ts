import { LEVEL_SECONDS, type PatchKind, type PatchRecipe } from './config.ts'
import type { EventKind, GoalType, LevelSpec, Rect, UnlockId } from './level.ts'
import { seeded, type Rng } from './rng.ts'
import type { Vec } from './vec.ts'

/**
 * v1 campaign recipe, chapter 1 "Jaro pod salaší" (20 levels). Pure: `draftLevel(n)` turns the recipe (and the
 * hand-tuned overrides for levels 1–10, the fairs and the finale) into a level without its measured numbers;
 * tools/levels.ts (`npm run levels`) plays every draft with the bots, sets the goal targets and the star
 * thresholds from their results, checks the rules and writes src/content/levels.json.
 *
 * The valley's terrain is fixed; a level chooses where its meadows grow (from the sites below), its flock,
 * wolves, event and goal. The walk from the gate (100, 238) is about 35 m to the home meadows, 80–95 m to the
 * middle ones, 140–160 m to the top of the core, 120–140 m to the side meadows, 190 m to the stream bank and
 * 225–250 m to the high pasture beyond the stream.
 */

export const CHAPTER_1 = { chapter: 1, count: 20, length: LEVEL_SECONDS, sheep: [12, 26], wolves: [1, 3] } as const

type Site = Vec & { r: number }
/** Meadow sites by distance band. */
export const SITES = {
  near: [{ x: 100, y: 205, r: 12 }, { x: 74, y: 212, r: 10 }, { x: 127, y: 210, r: 10 }],
  mid: [{ x: 72, y: 160, r: 12 }, { x: 129, y: 166, r: 12 }, { x: 100, y: 140, r: 11 }],
  far: [{ x: 66, y: 100, r: 12 }, { x: 134, y: 96, r: 12 }, { x: 100, y: 84, r: 11 }],
  side: [{ x: 24, y: 140, r: 11 }, { x: 176, y: 168, r: 11 }],
  bank: [{ x: 82, y: 49, r: 10 }, { x: 122, y: 49, r: 10 }],
  high: [{ x: 100, y: 17, r: 11 }, { x: 70, y: 15, r: 10 }, { x: 136, y: 17, r: 10 }],
} as const satisfies Record<string, readonly Site[]>
export type Band = keyof typeof SITES

/** Spots where a lamb hides (by the groves, never on a meadow). */
const LAMB_SPOTS: readonly Vec[] = [
  { x: 52, y: 128 },
  { x: 150, y: 130 },
  { x: 54, y: 196 },
  { x: 148, y: 188 },
  { x: 86, y: 74 },
  { x: 118, y: 112 },
]

/** The neighbour's cabbage fields: across the ways up the valley. */
const CABBAGE: readonly Rect[] = [
  { x0: 86, y0: 172, x1: 112, y1: 184 },
  { x0: 60, y0: 120, x1: 84, y1: 132 },
  { x0: 114, y0: 124, x1: 140, y1: 136 },
]

interface Meadow {
  band: Band
  site: number
  kind?: PatchKind
  quality?: number
  grazed?: number
  r?: number
}

/** What a level is made of before the bots measure it. */
export interface Draft {
  sheep: number
  wolfTimes: number[]
  prizeWolf: boolean
  goal: GoalType
  event: EventKind
  meadows: Meadow[]
  lambs: number[]
  cabbage: number
  herbs: number
  rocks: number
  unlock: UnlockId[]
  /** A fixed goal target (lambs, herbs, home); the others come from the bots. */
  target?: number
}

/** What winning each level brings (the gift peg on the map). Every level of chapter 1 brings something. */
export const UNLOCKS: Record<number, UnlockId[]> = {
  1: ['shed1'],
  2: ['pens1'],
  3: ['kennel1'],
  4: ['fences1'],
  5: ['bridge1', 'hatBlack'],
  6: ['shed2'],
  7: ['pens2'],
  8: ['kennel2'],
  9: ['dairy1'],
  10: ['fences2', 'hatStraw'],
  11: ['dairy2'],
  12: ['shed3'],
  13: ['pens3'],
  14: ['cloakBlue'],
  15: ['kennel3', 'hatGreen'],
  16: ['dairy3'],
  17: ['fences3'],
  18: ['cloakOchre'],
  19: ['bellGold'],
  20: [],
}

/** Home meadows were grazed yesterday: they hold a third of their grass at dawn and grow back over days. */
const HOME_GRAZED = 0.35
const home = (site: number): Meadow => ({ band: 'near', site, quality: 0.65, grazed: HOME_GRAZED })

/**
 * Hand-tuned levels: 1–10 teach (one new thing at a time), the fairs (5, 10, 15) and the finale (20) are the
 * peaks. Wolf times are day fractions; all wolves come before the home call (wolves.ts).
 */
export const OVERRIDES: Record<number, Draft> = {
  1: { sheep: 12, wolfTimes: [0.32], prizeWolf: false, goal: 'wool', event: 'none', rocks: 8, lambs: [], cabbage: -1, herbs: 0, unlock: UNLOCKS[1], meadows: [home(0), home(1), { band: 'mid', site: 0, quality: 0.9 }, { band: 'mid', site: 2, quality: 0.85 }, { band: 'far', site: 1, quality: 1 }] },
  2: { sheep: 14, wolfTimes: [0.28], prizeWolf: false, goal: 'home', event: 'none', rocks: 9, lambs: [], cabbage: -1, herbs: 0, unlock: UNLOCKS[2], meadows: [home(0), home(2), { band: 'mid', site: 1, quality: 0.9 }, { band: 'far', site: 0, quality: 1 }, { band: 'far', site: 2, kind: 'alpine', quality: 1.8 }] },
  3: { sheep: 14, wolfTimes: [0.26, 0.5], prizeWolf: true, goal: 'wool', event: 'none', rocks: 10, lambs: [], cabbage: -1, herbs: 0, unlock: UNLOCKS[3], meadows: [home(1), home(2), { band: 'mid', site: 2, quality: 0.85 }, { band: 'far', site: 0, quality: 1 }, { band: 'high', site: 0, kind: 'alpine', quality: 1.8 }] },
  4: { sheep: 16, wolfTimes: [0.3, 0.52], prizeWolf: false, goal: 'herbs', event: 'none', rocks: 10, lambs: [], cabbage: -1, herbs: 5, target: 4, unlock: UNLOCKS[4], meadows: [home(0), home(1), { band: 'mid', site: 1, quality: 0.9 }, { band: 'side', site: 0, kind: 'herbs', quality: 0.75 }, { band: 'far', site: 1, quality: 1 }] },
  5: { sheep: 16, wolfTimes: [0.24, 0.46], prizeWolf: true, goal: 'ram', event: 'none', rocks: 11, lambs: [], cabbage: -1, herbs: 0, unlock: UNLOCKS[5], meadows: [home(0), home(2), { band: 'mid', site: 0, quality: 0.9 }, { band: 'far', site: 1, quality: 1 }, { band: 'far', site: 2, kind: 'alpine', quality: 1.8, r: 14 }] },
  6: { sheep: 16, wolfTimes: [0.36], prizeWolf: false, goal: 'lambs', event: 'lamb', rocks: 10, lambs: [0], cabbage: -1, herbs: 0, target: 1, unlock: UNLOCKS[6], meadows: [home(1), home(2), { band: 'mid', site: 0, quality: 0.9 }, { band: 'far', site: 0, quality: 1 }, { band: 'far', site: 1, quality: 0.95 }] },
  7: { sheep: 18, wolfTimes: [0.26, 0.48], prizeWolf: true, goal: 'wool', event: 'none', rocks: 12, lambs: [], cabbage: -1, herbs: 0, unlock: UNLOCKS[7], meadows: [home(0), home(1), { band: 'mid', site: 1, quality: 0.8 }, { band: 'side', site: 1, quality: 1 }, { band: 'high', site: 2, kind: 'alpine', quality: 1.8 }] },
  8: { sheep: 18, wolfTimes: [0.3, 0.55], prizeWolf: false, goal: 'fog', event: 'fog', rocks: 11, lambs: [], cabbage: -1, herbs: 0, unlock: UNLOCKS[8], meadows: [home(0), home(2), { band: 'mid', site: 2, quality: 0.9 }, { band: 'far', site: 0, quality: 1 }, { band: 'far', site: 1, quality: 1 }] },
  9: { sheep: 18, wolfTimes: [0.28, 0.5], prizeWolf: false, goal: 'lambs', event: 'lamb', rocks: 12, lambs: [1, 2], cabbage: -1, herbs: 0, target: 2, unlock: UNLOCKS[9], meadows: [home(0), home(1), { band: 'mid', site: 1, quality: 0.9 }, { band: 'far', site: 2, quality: 1 }, { band: 'side', site: 0, kind: 'herbs', quality: 0.75 }] },
  10: { sheep: 20, wolfTimes: [0.26, 0.48], prizeWolf: false, goal: 'cheese', event: 'none', rocks: 12, lambs: [], cabbage: -1, herbs: 0, unlock: UNLOCKS[10], meadows: [home(1), home(2), { band: 'mid', site: 0, kind: 'clover', quality: 0.9, r: 13 }, { band: 'far', site: 1, quality: 1 }, { band: 'high', site: 0, kind: 'alpine', quality: 1.8 }] },
  15: { sheep: 22, wolfTimes: [0.22, 0.4, 0.56], prizeWolf: true, goal: 'ram', event: 'cabbage', rocks: 13, lambs: [], cabbage: 0, herbs: 0, unlock: UNLOCKS[15], meadows: [home(0), home(1), { band: 'mid', site: 1, kind: 'clover', quality: 0.9 }, { band: 'far', site: 0, quality: 1 }, { band: 'high', site: 2, kind: 'alpine', quality: 1.8, r: 14 }] },
  20: { sheep: 26, wolfTimes: [0.2, 0.38, 0.55], prizeWolf: true, goal: 'ram', event: 'fog', rocks: 14, lambs: [], cabbage: -1, herbs: 0, unlock: UNLOCKS[20], meadows: [home(0), home(2), { band: 'mid', site: 0, quality: 0.9 }, { band: 'mid', site: 1, kind: 'clover', quality: 0.9 }, { band: 'bank', site: 1, quality: 1.1 }, { band: 'high', site: 1, kind: 'alpine', quality: 1.8, r: 14 }] },
}

/** Goal types the generator may pick once the level that introduces them has passed. */
const GOAL_FROM: Record<GoalType, number> = { wool: 1, home: 2, herbs: 4, ram: 5, lambs: 6, fog: 8, cheese: 10, herd: Infinity }
const EVENT_FROM: Record<EventKind, number> = { none: 1, lamb: 6, fog: 8, cabbage: 13 }
/** Goals that need their own event. */
const GOAL_EVENT: Partial<Record<GoalType, EventKind>> = { lambs: 'lamb', fog: 'fog' }

/** Sawtooth difficulty 0 … 1: four levels up, the fair is the peak, the level after it a step down. */
export function difficulty(n: number): number {
  const block = Math.floor((n - 1) / 5)
  const inBlock = (n - 1) % 5
  return Math.min(1, block * 0.24 + inBlock * 0.07)
}

function pick<T>(rand: Rng, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)]
}

/** The generated levels (not in OVERRIDES): goal and event from the pools, meadows from the sites. */
export function generateDraft(n: number, history: readonly Draft[]): Draft {
  const rand = seeded(n * 7717 + 101)
  const d = difficulty(n)
  const previous = history[history.length - 1] ?? null
  // Balance: the goal (and event) used least so far in the chapter, never the previous level's goal.
  const used = (g: GoalType) => history.filter((h) => h.goal === g).length + rand() * 0.9
  const goals = (Object.keys(GOAL_FROM) as GoalType[]).filter((g) => GOAL_FROM[g] <= n && g !== previous?.goal)
  const goal = goals.reduce((a, b) => (used(b) < used(a) ? b : a))
  let event: EventKind = GOAL_EVENT[goal] ?? 'none'
  if (!GOAL_EVENT[goal]) {
    const seen = (e: EventKind) => history.slice(-4).filter((h) => h.event === e).length + rand() * 0.9 + (e === 'none' ? 0.3 : 0)
    const events = (Object.keys(EVENT_FROM) as EventKind[]).filter((e) => EVENT_FROM[e] <= n && e !== 'lamb' && e !== 'fog')
    event = events.reduce((a, b) => (seen(b) < seen(a) ? b : a))
  }
  if (previous && previous.goal === goal && previous.event === event) event = event === 'none' ? 'cabbage' : 'none'
  const sheep = Math.round(CHAPTER_1.sheep[0] + (CHAPTER_1.sheep[1] - CHAPTER_1.sheep[0]) * (n / CHAPTER_1.count) + d * 2)
  // "Every sheep home" is strict: one wolf fewer on those days.
  const wolves = Math.max(1, Math.min(CHAPTER_1.wolves[1], 1 + Math.round(d * 2.2)) - (goal === 'home' ? 1 : 0))
  const wolfTimes = Array.from({ length: wolves }, (_, i) => Math.round((0.22 + i * (0.36 / Math.max(1, wolves - 1)) + (rand() - 0.5) * 0.04) * 100) / 100)
  const nearA = Math.floor(rand() * 3)
  const meadows: Meadow[] = [home(nearA), home((nearA + 1 + Math.floor(rand() * 2)) % 3)]
  const midSite = Math.floor(rand() * 3)
  meadows.push({ band: 'mid', site: midSite, quality: 0.85 })
  // The prize of the day sits far out: alpine (ram, wool), clover (cheese), herbs.
  const farBand: Band = rand() < 0.5 ? 'high' : 'far'
  meadows.push({ band: 'far', site: Math.floor(rand() * 3), quality: 1 })
  if (goal === 'cheese') meadows.push({ band: pick(rand, ['mid', 'bank'] as const), site: (midSite + 1) % 2, kind: 'clover', quality: 0.9, r: 13 })
  else if (n >= 10 && rand() < 0.6) meadows.push({ band: 'bank', site: Math.floor(rand() * 2), kind: 'clover', quality: 0.9 })
  if (goal === 'herbs') meadows.push({ band: 'side', site: Math.floor(rand() * 2), kind: 'herbs', quality: 0.75 })
  meadows.push({ band: goal === 'ram' ? 'high' : farBand, site: Math.floor(rand() * 2) + (farBand === 'high' ? 0 : 1), kind: 'alpine', quality: 1.8, r: goal === 'ram' ? 14 : 10 })
  const first = Math.floor(rand() * LAMB_SPOTS.length)
  const lambs = goal === 'lambs' ? [first, (first + 1 + Math.floor(rand() * (LAMB_SPOTS.length - 1))) % LAMB_SPOTS.length] : []
  return {
    sheep,
    wolfTimes,
    prizeWolf: rand() < 0.5 + d * 0.3,
    goal,
    event,
    meadows: dedupe(meadows),
    lambs,
    cabbage: event === 'cabbage' ? Math.floor(rand() * CABBAGE.length) : -1,
    herbs: goal === 'herbs' ? 6 : 0,
    target: goal === 'lambs' ? lambs.length : goal === 'herbs' ? 4 : undefined,
    rocks: 10 + Math.round(d * 5),
    unlock: UNLOCKS[n] ?? [],
  }
}

/** Two meadows never share a site; a later (special) one wins. */
function dedupe(meadows: Meadow[]): Meadow[] {
  const out: Meadow[] = []
  for (let i = meadows.length - 1; i >= 0; i--) if (!out.some((m) => m.band === meadows[i].band && m.site === meadows[i].site)) out.unshift(meadows[i])
  return out
}

/** All drafts of the chapter, in order (each generated one avoids repeating the previous goal and event). */
export function chapterDrafts(): Draft[] {
  const out: Draft[] = []
  for (let n = 1; n <= CHAPTER_1.count; n++) out.push(OVERRIDES[n] ?? generateDraft(n, out))
  return out
}

function patch(m: Meadow): PatchRecipe {
  const site: Site = SITES[m.band][m.site % SITES[m.band].length]
  return { x: site.x, y: site.y, r: m.r ?? site.r, quality: m.quality ?? 0.9, kind: m.kind ?? 'grass', grazed: m.grazed }
}

/** Herb bunches round the herb meadow (or the farthest meadow when none). */
function herbSpots(draft: Draft, rand: Rng): Vec[] {
  const at = draft.meadows.find((m) => m.kind === 'herbs') ?? draft.meadows[draft.meadows.length - 1]
  const site = patch(at)
  return Array.from({ length: draft.herbs }, (_, i) => {
    const a = (i / draft.herbs) * Math.PI * 2 + rand() * 0.6
    const r = site.r * (0.45 + rand() * 0.35)
    return { x: Math.round((site.x + Math.cos(a) * r) * 10) / 10, y: Math.round((site.y + Math.sin(a) * r) * 10) / 10 }
  })
}

/** A draft as a level, with placeholder targets (tools/levels.ts measures the real ones). */
export function levelFromDraft(n: number, draft: Draft): LevelSpec {
  const rand = seeded(n * 31337 + 7)
  const patches = draft.meadows.filter((m) => m.kind !== 'alpine').map(patch)
  const alpine = draft.meadows.find((m) => m.kind === 'alpine')
  const fair = n % 5 === 0 && n < CHAPTER_1.count
  return {
    id: n,
    chapter: CHAPTER_1.chapter,
    fair,
    finale: n === CHAPTER_1.count,
    seed: 5000 + n * 97,
    sheep: draft.sheep,
    wolves: draft.wolfTimes.length,
    wolfTimes: draft.wolfTimes,
    prizeWolf: draft.prizeWolf,
    rocks: draft.rocks,
    baseQuality: 0.14,
    patches,
    prize: alpine ? patch(alpine) : null,
    woolTarget: 0,
    length: CHAPTER_1.length,
    event: draft.event,
    fog: draft.event === 'fog' ? { from: 0.3, to: 0.72 } : null,
    lambs: draft.lambs.map((i) => LAMB_SPOTS[i]),
    cabbage: draft.cabbage >= 0 ? CABBAGE[draft.cabbage] : null,
    herbs: draft.herbs ? herbSpots(draft, rand) : [],
    ram: draft.goal === 'ram',
    goal: { type: draft.goal, target: draft.target ?? (draft.goal === 'home' ? draft.sheep : draft.goal === 'cheese' ? 99 : 0) },
    bonusWool: 0,
    unlock: draft.unlock,
  }
}
