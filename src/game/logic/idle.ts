import { SHEPHERD_SPEED, STEP } from './config.ts'
import { createDay, type DayState, type Dog, type Sheep, type Wolf } from './day.ts'
import type { Rect } from './level.ts'
import { seeded, type Rng } from './rng.ts'
import { pushOut } from './valley.ts'
import type { Vec } from './vec.ts'

/**
 * "Salaš" (Dec 2026), second pass after Petr played the first: an arcade-idle salaš in the spirit of the
 * survival city builders (Kingshot: a joystick hero who auto-attacks what comes in range, waves of enemies on a
 * timer, something to build or upgrade every few seconds, a quest line that says what to do next).
 *
 * The sheep live in a paddock beside the yard; the ones with a full fleece come to the shearing spot, where
 * the shepherd shears them as he stands there. He carries the bales to the spinning hut, the yarn to the stall,
 * where villagers buy it and leave the coins on the counter. Coins pay for the rings on the ground: more sheep,
 * a bigger basket, a faster wheel, a bigger stall, a stronger crook, the fence, two watchtowers, the dogs, the
 * dairy (milk → cheese), a faster press, a helper, and the bridge (the end of the prototype).
 *
 * Wolves come in waves on a clock. A wolf runs to the paddock, works at the fence for a while (longer with a
 * better fence), gets in and drives a sheep off to the forest. Nobody is hurt: the shepherd's crook (he swings
 * on his own at a wolf in reach), the towers' torches and the dogs wear down its nerve, and at zero it runs off
 * and lets the sheep go. A wave driven off pays a reward.
 *
 * Pure and deterministic like the rest of the logic; the valley, the sheep, the shepherd, the dogs and the
 * wolves live in a DayState, so the pasture draws them.
 */

export type ItemKind = 'wool' | 'yarn' | 'milk' | 'cheese'
export type Product = 'yarn' | 'cheese'

export interface Station {
  id: 'wheel' | 'press'
  input: Vec
  output: Vec
  from: ItemKind
  to: Product
  queue: number
  ready: number
  progress: number
  seconds: number
  built: boolean
}

export type CustomerState = 'coming' | 'waiting' | 'leaving'

export interface Customer {
  id: number
  x: number
  y: number
  heading: number
  state: CustomerState
  want: Product
  count: number
  got: number
  slot: number
  look: number
  timer: number
  turned: boolean
  patience: number
}

export type OfferId = 'sheep' | 'basket' | 'wheel' | 'crook' | 'fence' | 'towerW' | 'stall' | 'dog' | 'towerE' | 'dairy' | 'press' | 'helper' | 'bridge'

export interface Offer {
  id: OfferId
  at: Vec
  level: number
  prices: readonly number[]
  paid: number
}

export interface Helper {
  x: number
  y: number
  heading: number
  carry: Product[]
  goal: 'pick' | 'drop'
  target: number
}

export type QuestKind = 'shear' | 'spin' | 'pickYarn' | 'sell' | 'cash' | 'buy' | 'wave' | 'sold'

export interface Quest {
  kind: QuestKind
  /** For 'buy': which ring. */
  offer?: OfferId
  goal: number
  progress: number
  reward: number
}

export type IdleEvent =
  | { type: 'shear'; sheep: number }
  | { type: 'milk'; sheep: number }
  | { type: 'drop'; kind: ItemKind; at: Vec }
  | { type: 'pick'; kind: ItemKind; at: Vec }
  | { type: 'made'; station: number }
  | { type: 'sold'; product: Product; price: number; customer: number }
  | { type: 'cash'; amount: number; at: Vec }
  | { type: 'pay'; offer: OfferId }
  | { type: 'bought'; offer: OfferId; level: number }
  | { type: 'full' }
  | { type: 'waveSoon'; wave: number }
  | { type: 'waveStart'; wave: number; wolves: number }
  | { type: 'waveCleared'; wave: number; reward: number }
  | { type: 'wolfWarn'; wolf: number }
  | { type: 'wolfGrab'; wolf: number; sheep: number }
  | { type: 'hit'; wolf: number; by: 'shepherd' | 'dog' | 'tower'; tower?: number }
  | { type: 'wolfScared'; wolf: number; by: 'shepherd' | 'dog' | 'tower' }
  | { type: 'sheepLost'; sheep: number }
  | { type: 'newSheep'; sheep: number }
  | { type: 'questDone'; quest: Quest }
  | { type: 'bridge' }

export interface IdleInput {
  dir: Vec | null
}

export interface Tower {
  at: Vec
  level: number
  cooldown: number
}

export interface IdleState {
  day: DayState
  time: number
  accumulator: number
  coins: number
  carry: ItemKind[]
  basket: number
  stations: Station[]
  stall: { drop: Vec; counter: Vec; cash: Vec; stock: Record<Product, number>; coins: number; level: number }
  customers: Customer[]
  offers: Offer[]
  helper: Helper | null
  nextCustomer: number
  handCooldown: number
  /** Crook tier and the swing's cooldown. */
  crook: { level: number; cooldown: number }
  /** Fence tier (see FENCE_SECONDS). */
  fence: number
  towers: Tower[]
  /** Wolves' nerve (by wolf id) and how long each has worked at the fence. */
  nerve: number[]
  breach: number[]
  wave: { n: number; next: number; active: boolean; reward: number; warned: boolean }
  quests: Quest[]
  questIndex: number
  bridge: boolean
  sold: Record<Product, number>
  lost: number
  rand: Rng
  customerIds: number
  /** Anything bought at all (the order the rings appear in). */
  purchases: number
}

export const WOOL_SECONDS = 10
export const MILK_SECONDS = 9
export const PRICE: Record<Product, number> = { yarn: 7, cheese: 16 }
const PAD_REACH = 2.6
const RING_REACH = 2.2
const HAND_SECONDS = 0.1
const SHEAR_SECONDS = 0.28
const WALK = SHEPHERD_SPEED * 1.15
const PAY_RATE = (price: number) => Math.max(30, price / 1.2)
const CUSTOMER_SPEED = 3.8
const WOLF_RUN = 6.6
const WOLF_DRAG = 3
const WOLF_WARN = 1.5
const DOG_RUN = 10

/** The paddock: sheep stay in it; the shearing spot is in the middle of its south side, by the yard. */
export const PADDOCK: Rect = { x0: 82, y0: 212, x1: 118, y1: 234 }
export const PADDOCK_2: Rect = { x0: 120, y0: 212, x1: 146, y1: 234 }
export const SHEAR_SPOT: Vec = { x: 100, y: 237 }
/** Where he may walk: the yard, round the paddock, up to the forest edge. */
export const YARD: Rect = { x0: 62, y0: 192, x1: 150, y1: 258 }
const VILLAGE_GATE: Vec = { x: 100, y: 266 }
const VILLAGE_TURN: Vec = { x: 107, y: 257 }

export const WHEEL_HUT: Rect = { x0: 79.5, y0: 239.5, x1: 86.5, y1: 246.5 }
export const DAIRY_HUT: Rect = { x0: 113.5, y0: 239.5, x1: 120.5, y1: 246.5 }
export const STALL: Rect = { x0: 97.6, y0: 246.6, x1: 102.4, y1: 249.4 }
/** The towers stand north of the paddock, where the wolves come from; their rings are just south of them. */
export const TOWER_SPOTS: readonly Vec[] = [
  { x: 79, y: 207 },
  { x: 121, y: 207 },
]

export const OFFER_SPOTS: Record<OfferId, Vec> = {
  sheep: { x: 93, y: 238.4 },
  basket: { x: 107, y: 238.4 },
  wheel: { x: 76.5, y: 250.5 },
  crook: { x: 70, y: 238 },
  fence: { x: 100, y: 207.5 },
  towerW: { x: 79, y: 202.5 },
  stall: { x: 93, y: 253.5 },
  dog: { x: 130, y: 238 },
  towerE: { x: 121, y: 202.5 },
  dairy: { x: 117, y: 243 },
  press: { x: 123.5, y: 250.5 },
  helper: { x: 87, y: 256 },
  bridge: { x: 100, y: 197 },
}

const PRICES: Record<OfferId, readonly number[]> = {
  sheep: [12, 22, 35, 50, 70, 95, 125, 160, 200, 250],
  basket: [25, 70, 160],
  wheel: [35, 90, 200],
  crook: [30, 90, 200],
  fence: [40, 110, 240],
  towerW: [60, 160],
  stall: [55, 150],
  dog: [110, 260],
  towerE: [100, 220],
  dairy: [200],
  press: [120, 260],
  helper: [300],
  bridge: [800],
}

/** When each ring shows: some from the start, others once the quests or the first wave bring them in. */
export function offerVisible(state: IdleState, o: Offer): boolean {
  if (o.level >= o.prices.length) return false
  const sold = state.sold.yarn + state.sold.cheese
  const dairy = state.stations[1].built
  switch (o.id) {
    case 'sheep':
      return sold > 0
    case 'basket':
    case 'wheel':
      return state.purchases >= 1
    case 'crook':
    case 'fence':
    case 'towerW':
      return state.purchases >= 2 || state.wave.n >= 1
    case 'stall':
    case 'dog':
    case 'towerE':
      return state.wave.n >= 1
    case 'dairy':
      return state.purchases >= 9
    case 'press':
    case 'helper':
    case 'bridge':
      return dairy
  }
}

/** Seconds before the first wave (the clock runs once the loop is learnt), and between waves. */
const FIRST_WAVE = 50
const WAVE_GAP = 80

export interface IdleSave {
  coins: number
  levels: Partial<Record<OfferId, number>>
  sheep: number
  sold: Record<Product, number>
  lost: number
  bridge: boolean
  wave?: number
  quest?: number
}

/** The quest line: the first ones teach the loop, the rest keep a next step in view. */
function makeQuests(): Quest[] {
  const q = (kind: QuestKind, goal: number, reward: number, offer?: OfferId): Quest => ({ kind, goal, progress: 0, reward, offer })
  return [
    q('shear', 3, 0),
    q('spin', 3, 0),
    q('pickYarn', 3, 0),
    q('sell', 3, 0),
    q('cash', 1, 5),
    q('buy', 1, 5, 'sheep'),
    q('buy', 1, 10, 'basket'),
    q('buy', 1, 10, 'crook'),
    q('wave', 1, 20),
    q('buy', 1, 15, 'towerW'),
    q('buy', 1, 15, 'fence'),
    q('sold', 40, 30),
    q('buy', 1, 20, 'dog'),
    q('buy', 1, 20, 'stall'),
    q('wave', 3, 40),
    q('buy', 1, 30, 'dairy'),
    q('sold', 120, 60),
    q('buy', 1, 40, 'helper'),
    q('wave', 6, 80),
    q('buy', 1, 0, 'bridge'),
  ]
}

export function currentQuest(state: IdleState): Quest | null {
  return state.quests[state.questIndex] ?? null
}

export function createIdle(seed = 7, save?: IdleSave): IdleState {
  const day = createDay({ day: 1, seed, sheep: 4 })
  day.started = true
  day.time = day.length * 0.38
  day.wolves = []
  day.lambs = []
  const clear = { x0: YARD.x0 - 2, y0: YARD.y0 - 2, x1: YARD.x1 + 2, y1: YARD.y1 + 2 }
  day.valley.rocks = day.valley.rocks.filter((r) => !inside(clear, r.x, r.y, -r.r))
  day.valley.trees = day.valley.trees.filter((t) => !inside(clear, t.x, t.y, -t.r))
  day.valley.fences = []
  day.shepherd.x = SHEAR_SPOT.x
  day.shepherd.y = SHEAR_SPOT.y + 2.5
  day.shepherd.heading = -Math.PI / 2
  const rand = seeded(seed * 31 + 5)
  const state: IdleState = {
    day,
    time: 0,
    accumulator: 0,
    coins: 0,
    carry: [],
    basket: 4,
    stations: [
      { id: 'wheel', input: { x: 89.6, y: 240.4 }, output: { x: 89.6, y: 246.4 }, from: 'wool', to: 'yarn', queue: 0, ready: 0, progress: 0, seconds: 1, built: true },
      { id: 'press', input: { x: 110.4, y: 240.4 }, output: { x: 110.4, y: 246.4 }, from: 'milk', to: 'cheese', queue: 0, ready: 0, progress: 0, seconds: 1.6, built: false },
    ],
    stall: { drop: { x: 96.8, y: 243.6 }, counter: { x: 100, y: 248 }, cash: { x: 103.2, y: 243.6 }, stock: { yarn: 0, cheese: 0 }, coins: 0, level: 0 },
    customers: [],
    offers: (Object.keys(PRICES) as OfferId[]).map((id) => ({ id, at: OFFER_SPOTS[id], level: 0, prices: PRICES[id], paid: 0 })),
    helper: null,
    nextCustomer: 1,
    handCooldown: 0,
    crook: { level: 0, cooldown: 0 },
    fence: 0,
    towers: [],
    nerve: [],
    breach: [],
    wave: { n: 0, next: FIRST_WAVE, active: false, reward: 0, warned: false },
    quests: makeQuests(),
    questIndex: 0,
    bridge: false,
    sold: { yarn: 0, cheese: 0 },
    lost: 0,
    rand,
    customerIds: 0,
    purchases: 0,
  }
  day.sheep = []
  day.dogs = []
  for (let i = 0; i < 4; i++) addSheep(state, i < 3 ? 1 : 0.5)
  if (save) {
    state.coins = save.coins
    state.sold = { ...save.sold }
    state.lost = save.lost
    state.bridge = save.bridge
    for (const o of state.offers) {
      const n = Math.min(o.prices.length, save.levels[o.id] ?? 0)
      for (let k = 0; k < n; k++) apply(state, o.id, k, [], true)
      o.level = n
      state.purchases += n
    }
    while (alive(state).length < save.sheep) addSheep(state, state.rand())
    state.wave.n = save.wave ?? 0
    state.questIndex = Math.min(state.quests.length, save.quest ?? 0)
  }
  return state
}

export function toSave(state: IdleState): IdleSave {
  const levels: Partial<Record<OfferId, number>> = {}
  for (const o of state.offers) levels[o.id] = o.level
  return { coins: Math.floor(state.coins), levels, sheep: alive(state).length, sold: { ...state.sold }, lost: state.lost, bridge: state.bridge, wave: state.wave.n, quest: state.questIndex }
}

function alive(state: IdleState): Sheep[] {
  return state.day.sheep.filter((s) => s.state !== 'gone')
}

function inside(r: Rect, x: number, y: number, pad = 0): boolean {
  return x > r.x0 + pad && x < r.x1 - pad && y > r.y0 + pad && y < r.y1 - pad
}

/** The paddocks the sheep may graze in (the second one comes with the dairy). */
export function paddocks(state: IdleState): Rect[] {
  return state.stations[1].built ? [PADDOCK, PADDOCK_2] : [PADDOCK]
}

function addSheep(state: IdleState, wool: number, events?: IdleEvent[]): Sheep {
  const all = paddocks(state)
  const m = all[state.day.sheep.length % all.length]
  const id = state.day.sheep.length
  const s: Sheep = {
    id,
    x: m.x0 + 3 + state.rand() * (m.x1 - m.x0 - 6),
    y: events ? m.y0 + 1.5 : m.y0 + 3 + state.rand() * (m.y1 - m.y0 - 8),
    vx: 0,
    vy: 0,
    heading: Math.PI / 2,
    kind: id === 0 ? 'leader' : 'follower',
    greed: 0.3,
    wool: Math.min(1, wool),
    state: 'out',
    wentOut: true,
    grazing: true,
    following: false,
    wander: state.rand() * Math.PI * 2,
    bolt: null,
    strayed: false,
    milk: 0,
    village: false,
  }
  state.day.sheep.push(s)
  events?.push({ type: 'newSheep', sheep: id })
  return s
}

const MAX_STEPS = 8

export function advanceIdle(state: IdleState, seconds: number, input: IdleInput): IdleEvent[] {
  const events: IdleEvent[] = []
  state.accumulator += Math.min(seconds, STEP * MAX_STEPS)
  while (state.accumulator >= STEP - 1e-9) {
    state.accumulator -= STEP
    stepIdle(state, input, events)
  }
  return events
}

export function stepIdle(state: IdleState, input: IdleInput, events: IdleEvent[]): void {
  const dt = STEP
  state.time += dt
  state.day.time += dt * 0.02
  if (state.day.time > state.day.length * 0.62) state.day.time = state.day.length * 0.38
  state.handCooldown = Math.max(0, state.handCooldown - dt)
  const before = events.length
  moveShepherd(state, input, dt)
  stepSheep(state, dt)
  shear(state, events)
  pads(state, events)
  stations(state, dt, events)
  stepCustomers(state, dt, events)
  rings(state, dt, events)
  stepHelper(state, dt)
  stepWaves(state, dt, events)
  stepWolves(state, dt, events)
  crook(state, dt, events)
  stepTowers(state, dt, events)
  stepDogs(state, dt, events)
  quests(state, events, before)
}

function moveShepherd(state: IdleState, input: IdleInput, dt: number): void {
  const s = state.day.shepherd
  let wantX = 0
  let wantY = 0
  if (input.dir && (input.dir.x || input.dir.y)) {
    const len = Math.hypot(input.dir.x, input.dir.y)
    const speed = WALK * Math.min(1, len)
    wantX = (input.dir.x / len) * speed
    wantY = (input.dir.y / len) * speed
  }
  const k = Math.min(1, 14 * dt)
  s.vx += (wantX - s.vx) * k
  s.vy += (wantY - s.vy) * k
  s.x += s.vx * dt
  s.y += s.vy * dt
  pushOut(state.day.valley, s, 0.6, false)
  for (const b of buildingBoxes(state)) pushBox(s, b, 0.6)
  s.x = Math.min(YARD.x1, Math.max(YARD.x0, s.x))
  s.y = Math.min(YARD.y1, Math.max(YARD.y0, s.y))
  s.swing = Math.max(0, s.swing - dt)
  if (Math.hypot(s.vx, s.vy) > 0.3 && s.swing === 0) s.heading = Math.atan2(s.vy, s.vx)
}

export function buildingBoxes(state: IdleState): Rect[] {
  const boxes: Rect[] = [WHEEL_HUT, STALL]
  if (state.stations[1].built) boxes.push(DAIRY_HUT)
  for (const t of state.towers) boxes.push({ x0: t.at.x - 1.3, y0: t.at.y - 1.3, x1: t.at.x + 1.3, y1: t.at.y + 1.3 })
  return boxes
}

function pushBox(b: Vec, r: Rect, radius: number): void {
  const cx = Math.min(r.x1, Math.max(r.x0, b.x))
  const cy = Math.min(r.y1, Math.max(r.y0, b.y))
  const dx = b.x - cx
  const dy = b.y - cy
  const d = Math.hypot(dx, dy)
  if (d < radius) {
    if (d > 1e-6) {
      b.x = cx + (dx / d) * radius
      b.y = cy + (dy / d) * radius
    } else {
      const opts = [b.x - r.x0, r.x1 - b.x, b.y - r.y0, r.y1 - b.y]
      const i = opts.indexOf(Math.min(...opts))
      if (i === 0) b.x = r.x0 - radius
      else if (i === 1) b.x = r.x1 + radius
      else if (i === 2) b.y = r.y0 - radius
      else b.y = r.y1 + radius
    }
  }
}

/** Ready to shear (or milk, once the dairy stands). */
export function ready(state: IdleState, s: Sheep): boolean {
  return s.state === 'out' && (s.wool >= 1 || (state.stations[1].built && s.milk >= 1))
}

function stepSheep(state: IdleState, dt: number): void {
  const { day } = state
  const dairy = state.stations[1].built
  const pens = paddocks(state)
  let queue = 0
  for (const s of day.sheep) {
    if (s.state === 'gone' || s.state === 'bolting') continue
    s.wool = Math.min(1, s.wool + dt / WOOL_SECONDS)
    if (dairy) s.milk = Math.min(1, s.milk + dt / MILK_SECONDS)
    let wantX = 0
    let wantY = 0
    let max = 1.2
    if (ready(state, s)) {
      // To the shearing spot, crowding along the fence beside it.
      const slot = queue++
      const tx = SHEAR_SPOT.x + ((slot % 5) - 2) * 1.6
      const ty = PADDOCK.y1 - 1.4 - Math.floor(slot / 5) * 1.6
      wantX = (tx - s.x) * 1.4
      wantY = (ty - s.y) * 1.4
      max = 3.4
    } else {
      s.wander += (state.rand() - 0.5) * dt * 1.4
      wantX = Math.cos(s.wander) * 0.5
      wantY = Math.sin(s.wander) * 0.5
      // Shorn sheep drift back up the paddock to graze.
      if (s.y > PADDOCK.y1 - 6) wantY -= 0.9
    }
    for (const o of day.sheep) {
      if (o === s || o.state === 'gone') continue
      const dx = s.x - o.x
      const dy = s.y - o.y
      const d = Math.hypot(dx, dy)
      if (d < 1.9 && d > 1e-6) {
        wantX += (dx / d) * (1.9 - d) * 2.4
        wantY += (dy / d) * (1.9 - d) * 2.4
      }
    }
    for (const w of day.wolves) {
      if (w.state !== 'stalking' && w.state !== 'herding') continue
      const dx = s.x - w.x
      const dy = s.y - w.y
      const d = Math.hypot(dx, dy)
      if (d < 7 && d > 1e-6) {
        wantX += (dx / d) * (7 - d) * 0.9
        wantY += (dy / d) * (7 - d) * 0.9
        max = 3.6
      }
    }
    const k = Math.min(1, 3.5 * dt)
    s.vx += (wantX - s.vx) * k
    s.vy += (wantY - s.vy) * k
    const v = Math.hypot(s.vx, s.vy)
    if (v > max) {
      s.vx *= max / v
      s.vy *= max / v
    }
    s.x += s.vx * dt
    s.y += s.vy * dt
    // Inside the fence: the two paddocks join through a gap, so they count as one while it stands.
    const x0 = pens[0].x0
    const x1 = pens[pens.length - 1].x1
    s.x = Math.min(x1 - 0.8, Math.max(x0 + 0.8, s.x))
    s.y = Math.min(PADDOCK.y1 - 0.8, Math.max(PADDOCK.y0 + 0.8, s.y))
    s.grazing = !ready(state, s) && v < 0.6
    if (v > 0.25) s.heading = Math.atan2(s.vy, s.vx)
  }
  day.flock = { x: (PADDOCK.x0 + PADDOCK.x1) / 2, y: (PADDOCK.y0 + PADDOCK.y1) / 2, spread: 10, out: alive(state).length }
}

/** He stands at the shearing spot: the sheep waiting at the fence are shorn (and milked) one after another. */
function shear(state: IdleState, events: IdleEvent[]): void {
  if (state.handCooldown > 0) return
  const sh = state.day.shepherd
  if (Math.hypot(sh.x - SHEAR_SPOT.x, sh.y - SHEAR_SPOT.y) > PAD_REACH + 0.6) return
  let best: Sheep | null = null
  let bd = 7
  for (const s of state.day.sheep) {
    if (!ready(state, s)) continue
    const d = Math.hypot(s.x - SHEAR_SPOT.x, s.y - SHEAR_SPOT.y)
    if (d < bd) {
      bd = d
      best = s
    }
  }
  if (!best) return
  if (state.carry.length >= state.basket) {
    state.handCooldown = 1.2
    events.push({ type: 'full' })
    return
  }
  if (best.wool >= 1) {
    best.wool = 0
    state.carry.push('wool')
    events.push({ type: 'shear', sheep: best.id })
  } else {
    best.milk = 0
    state.carry.push('milk')
    events.push({ type: 'milk', sheep: best.id })
  }
  state.handCooldown = SHEAR_SECONDS
}

function near(a: Vec, b: Vec, r: number): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < r
}

function pads(state: IdleState, events: IdleEvent[]): void {
  if (state.handCooldown > 0) return
  const sh = state.day.shepherd
  for (const st of state.stations) {
    if (!st.built) continue
    if (near(sh, st.input, PAD_REACH)) {
      const i = state.carry.lastIndexOf(st.from)
      if (i >= 0) {
        state.carry.splice(i, 1)
        st.queue++
        state.handCooldown = HAND_SECONDS
        events.push({ type: 'drop', kind: st.from, at: st.input })
        return
      }
    }
    if (near(sh, st.output, PAD_REACH) && st.ready > 0 && state.carry.length < state.basket) {
      st.ready--
      state.carry.push(st.to)
      state.handCooldown = HAND_SECONDS
      events.push({ type: 'pick', kind: st.to, at: st.output })
      return
    }
  }
  const stall = state.stall
  if (near(sh, stall.drop, PAD_REACH)) {
    for (const p of ['cheese', 'yarn'] as const) {
      const i = state.carry.lastIndexOf(p)
      if (i >= 0) {
        state.carry.splice(i, 1)
        stall.stock[p]++
        state.handCooldown = HAND_SECONDS
        events.push({ type: 'drop', kind: p, at: stall.drop })
        return
      }
    }
  }
  if (near(sh, stall.cash, PAD_REACH) && stall.coins > 0) {
    const amount = stall.coins
    stall.coins = 0
    state.coins += amount
    events.push({ type: 'cash', amount, at: stall.cash })
  }
}

export const READY_CAP = 15

function stations(state: IdleState, dt: number, events: IdleEvent[]): void {
  state.stations.forEach((st, i) => {
    if (!st.built || st.queue === 0 || st.ready >= READY_CAP) return
    st.progress += dt / st.seconds
    if (st.progress >= 1) {
      st.progress = 0
      st.queue--
      st.ready++
      events.push({ type: 'made', station: i })
    }
  })
}

function slotSpot(state: IdleState, slot: number): Vec {
  return { x: state.stall.counter.x + 0.4 + slot * 1.7, y: state.stall.counter.y + 3.4 + slot * 1.2 }
}

function stepCustomers(state: IdleState, dt: number, events: IdleEvent[]): void {
  const dairy = state.stations[1].built
  state.nextCustomer -= dt
  const waiting = state.customers.filter((c) => c.state !== 'leaving').length
  if (state.nextCustomer <= 0 && waiting < 6) {
    state.nextCustomer = (1.1 + state.rand() * 1.1) / (1 + state.stall.level * 0.35)
    const want: Product = dairy && state.rand() < 0.45 ? 'cheese' : 'yarn'
    const used = new Set(state.customers.filter((c) => c.state !== 'leaving').map((c) => c.slot))
    let slot = 0
    while (used.has(slot)) slot++
    state.customers.push({ id: state.customerIds++, x: VILLAGE_GATE.x + (state.rand() - 0.5) * 2, y: VILLAGE_GATE.y, heading: -Math.PI / 2, state: 'coming', want, count: 1 + Math.floor(state.rand() * (want === 'cheese' ? 3 : 4)), got: 0, slot, look: Math.floor(state.rand() * 6), timer: 0, turned: false, patience: 0 })
  }
  for (const c of state.customers) {
    const goal = !c.turned ? VILLAGE_TURN : c.state === 'leaving' ? VILLAGE_GATE : slotSpot(state, c.slot)
    if (!c.turned && near(c, VILLAGE_TURN, 0.6)) c.turned = true
    const dx = goal.x - c.x
    const dy = goal.y - c.y
    const d = Math.hypot(dx, dy)
    if (d > 0.15) {
      const v = Math.min(CUSTOMER_SPEED, d * 3)
      c.x += (dx / d) * v * dt
      c.y += (dy / d) * v * dt
      c.heading = Math.atan2(dy, dx)
    }
    if (c.state === 'coming' && c.turned && d < 0.3) {
      c.state = 'waiting'
      c.heading = Math.atan2(state.stall.counter.y - c.y, state.stall.counter.x - c.x)
    }
    if (c.state === 'waiting') {
      c.timer -= dt
      if (c.slot === 0) c.patience += dt
      if (c.slot === 0 && c.patience > 5 && state.stall.stock[c.want] === 0) {
        const other: Product = c.want === 'yarn' ? 'cheese' : 'yarn'
        if (state.stall.stock[other] > 0 && c.got === 0) {
          c.want = other
          c.patience = 0
        } else {
          c.state = 'leaving'
          c.turned = false
          for (const o of state.customers) if (o.state !== 'leaving' && o.slot > 0) o.slot--
          continue
        }
      }
      if (c.slot === 0 && c.timer <= 0 && state.stall.stock[c.want] > 0) {
        state.stall.stock[c.want]--
        c.got++
        c.timer = 0.22
        c.patience = 0
        const price = PRICE[c.want] + state.stall.level
        state.stall.coins += price
        state.sold[c.want]++
        events.push({ type: 'sold', product: c.want, price, customer: c.id })
        if (c.got >= c.count) {
          c.state = 'leaving'
          c.turned = false
          for (const o of state.customers) if (o.state !== 'leaving' && o.slot > 0) o.slot--
        }
      }
    }
  }
  state.customers = state.customers.filter((c) => !(c.state === 'leaving' && near(c, VILLAGE_GATE, 0.5)))
}

function rings(state: IdleState, dt: number, events: IdleEvent[]): void {
  const sh = state.day.shepherd
  for (const o of state.offers) {
    if (!offerVisible(state, o)) continue
    const price = o.prices[o.level]
    if (!near(sh, o.at, RING_REACH) || Math.hypot(sh.vx, sh.vy) > 4.5) continue
    if (state.coins <= 0) continue
    const pay = Math.min(state.coins, price - o.paid, PAY_RATE(price) * dt)
    if (pay <= 0) continue
    state.coins -= pay
    o.paid += pay
    if (Math.floor(o.paid / 4) !== Math.floor((o.paid - pay) / 4)) events.push({ type: 'pay', offer: o.id })
    if (o.paid >= price - 1e-6) {
      o.paid = 0
      apply(state, o.id, o.level, events, false)
      o.level++
      state.purchases++
      events.push({ type: 'bought', offer: o.id, level: o.level })
    }
  }
}

function apply(state: IdleState, id: OfferId, level: number, events: IdleEvent[], loading: boolean): void {
  const ev = loading ? undefined : events
  switch (id) {
    case 'sheep':
      addSheep(state, loading ? state.rand() : 0.9, ev)
      addSheep(state, loading ? state.rand() : 0.6, ev)
      break
    case 'basket':
      state.basket = [6, 9, 13][level]
      break
    case 'wheel':
      state.stations[0].seconds = [0.65, 0.42, 0.25][level]
      break
    case 'crook':
      state.crook.level = level + 1
      break
    case 'fence':
      state.fence = level + 1
      break
    case 'towerW':
    case 'towerE': {
      const at = TOWER_SPOTS[id === 'towerW' ? 0 : 1]
      const t = state.towers.find((x) => x.at === at)
      if (t) t.level = level + 1
      else state.towers.push({ at, level: 1, cooldown: 0 })
      break
    }
    case 'stall':
      state.stall.level = level + 1
      break
    case 'dog':
      state.day.dogs.push(newDog(state))
      break
    case 'dairy':
      state.stations[1].built = true
      for (let k = 0; k < 3; k++) addSheep(state, loading ? state.rand() : 0.5, ev)
      break
    case 'press':
      state.stations[1].seconds = [1, 0.6][level]
      break
    case 'helper':
      state.helper = { x: 87, y: 256, heading: 0, carry: [], goal: 'pick', target: 0 }
      break
    case 'bridge':
      state.bridge = true
      if (!loading) events.push({ type: 'bridge' })
      break
  }
}

function newDog(state: IdleState): Dog {
  const sh = state.day.shepherd
  return { x: sh.x - 2, y: sh.y + 1, vx: 0, vy: 0, heading: 0, job: 'heel', target: -1, command: null, commandUntil: 0, barkCooldown: 0 }
}

function stepHelper(state: IdleState, dt: number): void {
  const h = state.helper
  if (!h) return
  let goal: Vec
  if (h.goal === 'pick') {
    const readyAt = state.stations.map((st, i) => ({ st, i })).filter(({ st }) => st.built && st.ready > 0)
    if (!readyAt.length) {
      goal = { x: 100, y: 241 }
    } else {
      const pick = readyAt.reduce((a, b) => (b.st.ready > a.st.ready ? b : a))
      h.target = pick.i
      goal = pick.st.output
      if (near(h, goal, 1)) {
        while (pick.st.ready > 0 && h.carry.length < 8) {
          pick.st.ready--
          h.carry.push(pick.st.to)
        }
        h.goal = 'drop'
      }
    }
  } else {
    goal = state.stall.drop
    if (near(h, goal, 1)) {
      for (const p of h.carry) state.stall.stock[p]++
      h.carry = []
      h.goal = 'pick'
    }
  }
  const dx = goal.x - h.x
  const dy = goal.y - h.y
  const d = Math.hypot(dx, dy)
  if (d > 0.2) {
    const v = Math.min(3.6, d * 3)
    h.x += (dx / d) * v * dt
    h.y += (dy / d) * v * dt
    h.heading = Math.atan2(dy, dx)
    const p = { x: h.x, y: h.y }
    for (const b of buildingBoxes(state)) pushBox(p, b, 0.5)
    h.x = p.x
    h.y = p.y
  }
}

// ---------------------------------------------------------------- wolves

/** Wave n (from 0): how many wolves, and the nerve of each (hits of a plain crook it takes to send one off). */
export function waveSize(n: number): { wolves: number; nerve: number } {
  return { wolves: Math.min(5, 1 + Math.floor((n + 1) / 2)), nerve: Math.min(10, 3 + n * 0.6) }
}

function wolfDen(state: IdleState, k: number): Vec {
  const side = (state.wave.n + k) % 3
  const jitter = (state.rand() - 0.5) * 16
  if (side === 0) return { x: YARD.x0 - 6, y: 220 + jitter * 0.6 }
  if (side === 1) return { x: YARD.x1 + 6, y: 220 + jitter * 0.6 }
  return { x: 100 + jitter * 2, y: YARD.y0 - 6 }
}

function stepWaves(state: IdleState, dt: number, events: IdleEvent[]): void {
  const w = state.wave
  if (w.active) {
    const left = state.day.wolves.some((x) => x.state === 'warning' || x.state === 'stalking' || x.state === 'herding')
    if (!left) {
      w.active = false
      state.coins += w.reward
      events.push({ type: 'waveCleared', wave: w.n, reward: w.reward })
      w.next = WAVE_GAP
      w.warned = false
    }
    return
  }
  // The clock only runs once the loop is learnt (the quests up to the first sale).
  if (state.questIndex < 4) return
  w.next -= dt
  if (!w.warned && w.next <= 10) {
    w.warned = true
    events.push({ type: 'waveSoon', wave: w.n + 1 })
  }
  if (w.next > 0) return
  w.n++
  w.active = true
  const size = waveSize(w.n - 1)
  w.reward = 10 + w.n * 6
  for (let k = 0; k < size.wolves; k++) {
    const den = wolfDen(state, k)
    let wolf = state.day.wolves.find((x) => x.state === 'waiting')
    if (!wolf) {
      wolf = { id: state.day.wolves.length, x: den.x, y: den.y, vx: 0, vy: 0, heading: 0, state: 'waiting', timer: 0, den, target: -1, hit: 0, bonked: false }
      state.day.wolves.push(wolf)
    }
    Object.assign(wolf, { x: den.x, y: den.y, den, state: 'warning', timer: WOLF_WARN + k * 0.6, target: -1, hit: 0, bonked: false })
    state.nerve[wolf.id] = size.nerve
    state.breach[wolf.id] = 0
    events.push({ type: 'wolfWarn', wolf: wolf.id })
  }
  events.push({ type: 'waveStart', wave: w.n, wolves: size.wolves })
}

/** Seconds a wolf works at the paddock fence before it is in, by fence tier. */
export const FENCE_SECONDS = [1.5, 4, 7, 11] as const

/** The point on the paddock fence nearest a wolf outside it. */
function fencePoint(state: IdleState, p: Vec): Vec {
  const pens = paddocks(state)
  const r = { x0: pens[0].x0, y0: PADDOCK.y0, x1: pens[pens.length - 1].x1, y1: PADDOCK.y1 }
  return { x: Math.min(r.x1, Math.max(r.x0, p.x)), y: Math.min(r.y1, Math.max(r.y0, p.y)) }
}

function inPaddock(state: IdleState, p: Vec): boolean {
  const pens = paddocks(state)
  return inside({ x0: pens[0].x0, y0: PADDOCK.y0, x1: pens[pens.length - 1].x1, y1: PADDOCK.y1 }, p.x, p.y, -0.6)
}

function stepWolves(state: IdleState, dt: number, events: IdleEvent[]): void {
  const { day } = state
  const sheep = alive(state).filter((s) => s.state === 'out')
  for (const w of day.wolves) {
    switch (w.state) {
      case 'warning':
        w.timer -= dt
        w.heading = Math.atan2(PADDOCK.y0 - w.y, 100 - w.x)
        if (w.timer <= 0) {
          w.state = 'stalking'
          w.target = -1
        }
        break
      case 'stalking': {
        if (!inPaddock(state, w) && state.breach[w.id] < FENCE_SECONDS[state.fence]) {
          // To the fence, and work at it.
          const f = fencePoint(state, w)
          if (Math.hypot(f.x - w.x, f.y - w.y) > 0.8) moveWolf(w, f.x, f.y, WOLF_RUN, dt)
          else {
            state.breach[w.id] += dt
            w.vx = 0
            w.vy = 0
          }
          break
        }
        let prey = day.sheep[w.target]
        if (!prey || prey.state !== 'out') {
          prey = sheep.reduce<Sheep | undefined>((a, s) => (!a || Math.hypot(s.x - w.x, s.y - w.y) < Math.hypot(a.x - w.x, a.y - w.y) ? s : a), undefined)!
          if (!prey) {
            w.state = 'fleeing'
            break
          }
          w.target = prey.id
        }
        moveWolf(w, prey.x, prey.y, WOLF_RUN, dt)
        if (near(w, prey, 1.4)) {
          prey.state = 'bolting'
          prey.bolt = { ...w.den }
          w.state = 'herding'
          events.push({ type: 'wolfGrab', wolf: w.id, sheep: prey.id })
        }
        break
      }
      case 'herding': {
        const prey = day.sheep[w.target]
        moveWolf(w, w.den.x, w.den.y, WOLF_DRAG, dt)
        prey.x = w.x + Math.cos(w.heading) * 1.2
        prey.y = w.y + Math.sin(w.heading) * 1.2
        prey.vx = w.vx
        prey.vy = w.vy
        prey.heading = w.heading
        if (near(w, w.den, 1)) {
          prey.state = 'gone'
          state.lost++
          events.push({ type: 'sheepLost', sheep: prey.id })
          w.state = 'fleeing'
        }
        break
      }
      case 'fleeing': {
        w.hit = Math.max(0, w.hit - dt)
        if (w.hit > 0.4) break
        const away = { x: w.den.x < 80 ? w.den.x - 10 : w.den.x > 120 ? w.den.x + 10 : w.den.x, y: w.den.y < YARD.y0 ? w.den.y - 10 : w.den.y }
        moveWolf(w, away.x, away.y, 9, dt)
        if (near(w, away, 1.2)) w.state = 'waiting'
        break
      }
    }
  }
}

/** A wolf loses nerve; at zero it runs off (and lets a sheep go). */
function hitWolf(state: IdleState, w: Wolf, amount: number, by: 'shepherd' | 'dog' | 'tower', events: IdleEvent[], tower?: number): void {
  state.nerve[w.id] = (state.nerve[w.id] ?? 1) - amount
  events.push({ type: 'hit', wolf: w.id, by, tower })
  if (state.nerve[w.id] > 0) return
  if (w.state === 'herding') {
    const prey = state.day.sheep[w.target]
    if (prey && prey.state === 'bolting') {
      prey.state = 'out'
      prey.bolt = null
    }
  }
  w.state = 'fleeing'
  w.hit = by === 'shepherd' ? 0.6 : 0
  w.bonked = by === 'shepherd'
  events.push({ type: 'wolfScared', wolf: w.id, by })
}

function active(w: Wolf): boolean {
  return w.state === 'stalking' || w.state === 'herding' || w.state === 'warning'
}

/** Crook reach and nerve damage per swing, by tier. */
export const CROOK_REACH = [3.6, 4.2, 4.8, 5.4] as const
const CROOK_POWER = [1, 1.5, 2.2, 3] as const
const CROOK_SECONDS = 0.45

function crook(state: IdleState, dt: number, events: IdleEvent[]): void {
  const sh = state.day.shepherd
  state.crook.cooldown = Math.max(0, state.crook.cooldown - dt)
  if (state.crook.cooldown > 0) return
  const reach = CROOK_REACH[state.crook.level]
  const w = state.day.wolves.find((x) => active(x) && near(x, sh, reach))
  if (!w) return
  state.crook.cooldown = CROOK_SECONDS
  sh.swing = 0.4
  sh.heading = Math.atan2(w.y - sh.y, w.x - sh.x)
  hitWolf(state, w, CROOK_POWER[state.crook.level], 'shepherd', events)
}

/** Tower torch: reach and seconds between flares, by tier. */
export const TOWER_REACH = [0, 11, 14] as const
const TOWER_SECONDS = [0, 1.3, 0.85] as const

function stepTowers(state: IdleState, dt: number, events: IdleEvent[]): void {
  state.towers.forEach((t, i) => {
    t.cooldown = Math.max(0, t.cooldown - dt)
    if (t.cooldown > 0) return
    const reach = TOWER_REACH[t.level]
    let best: Wolf | null = null
    let bd: number = reach
    for (const w of state.day.wolves) {
      if (w.state !== 'stalking' && w.state !== 'herding') continue
      const d = Math.hypot(w.x - t.at.x, w.y - t.at.y)
      if (d < bd) {
        bd = d
        best = w
      }
    }
    if (!best) return
    t.cooldown = TOWER_SECONDS[t.level]
    hitWolf(state, best, 1, 'tower', events, i)
  })
}

function stepDogs(state: IdleState, dt: number, events: IdleEvent[]): void {
  const sh = state.day.shepherd
  state.day.dogs.forEach((dog, i) => {
    dog.barkCooldown = Math.max(0, dog.barkCooldown - dt)
    const targets = state.day.wolves.filter((w) => w.state === 'stalking' || w.state === 'herding')
    const taken = state.day.dogs.filter((d, j) => j < i && d.job === 'wolf').map((d) => d.target)
    const free = targets.filter((w) => !taken.includes(w.id))
    const pool = free.length ? free : targets
    const target = pool.reduce<Wolf | undefined>((a, w) => (!a || Math.hypot(w.x - dog.x, w.y - dog.y) < Math.hypot(a.x - dog.x, a.y - dog.y) ? w : a), undefined)
    let gx: number
    let gy: number
    let speed: number
    if (target) {
      gx = target.x
      gy = target.y
      speed = DOG_RUN
      dog.job = 'wolf'
      dog.target = target.id
      if (near(dog, target, 2.2) && dog.barkCooldown === 0) {
        dog.barkCooldown = 0.75
        hitWolf(state, target, 1, 'dog', events)
      }
    } else {
      dog.job = 'heel'
      dog.target = -1
      const side = i % 2 ? -1 : 1
      gx = sh.x - Math.cos(sh.heading) * 2.2 + Math.sin(sh.heading) * 1.6 * side
      gy = sh.y - Math.sin(sh.heading) * 2.2 - Math.cos(sh.heading) * 1.6 * side
      speed = Math.hypot(gx - dog.x, gy - dog.y) > 4 ? DOG_RUN * 0.8 : 6
    }
    const dx = gx - dog.x
    const dy = gy - dog.y
    const d = Math.hypot(dx, dy)
    const v = d > 0.3 ? Math.min(speed, d * 3) : 0
    const k = Math.min(1, 12 * dt)
    dog.vx += ((d > 1e-6 ? dx / d : 0) * v - dog.vx) * k
    dog.vy += ((d > 1e-6 ? dy / d : 0) * v - dog.vy) * k
    dog.x += dog.vx * dt
    dog.y += dog.vy * dt
    if (Math.hypot(dog.vx, dog.vy) > 0.4) dog.heading = Math.atan2(dog.vy, dog.vx)
  })
}

function moveWolf(w: Wolf, gx: number, gy: number, speed: number, dt: number): void {
  const dx = gx - w.x
  const dy = gy - w.y
  const d = Math.hypot(dx, dy)
  if (d < 1e-6) return
  const v = Math.min(speed, d / dt)
  w.vx = (dx / d) * v
  w.vy = (dy / d) * v
  w.x += w.vx * dt
  w.y += w.vy * dt
  w.heading = Math.atan2(w.vy, w.vx)
}

// ---------------------------------------------------------------- quests

function quests(state: IdleState, events: IdleEvent[], from: number): void {
  const q = currentQuest(state)
  if (!q) return
  for (let i = from; i < events.length; i++) {
    const e = events[i]
    if (q.kind === 'shear' && e.type === 'shear') q.progress++
    else if (q.kind === 'spin' && e.type === 'drop' && e.kind === 'wool') q.progress++
    else if (q.kind === 'pickYarn' && e.type === 'pick' && e.kind === 'yarn') q.progress++
    else if (q.kind === 'sell' && e.type === 'drop' && (e.kind === 'yarn' || e.kind === 'cheese')) q.progress++
    else if (q.kind === 'cash' && e.type === 'cash') q.progress++
  }
  if (q.kind === 'sold') q.progress = state.sold.yarn + state.sold.cheese
  if (q.kind === 'buy' && q.offer) q.progress = state.offers.find((x) => x.id === q.offer)!.level > 0 ? 1 : 0
  if (q.kind === 'wave') q.progress = state.wave.active ? state.wave.n - 1 : state.wave.n
  if (q.progress >= q.goal) {
    q.progress = q.goal
    state.coins += q.reward
    state.questIndex++
    events.push({ type: 'questDone', quest: q })
  }
}

/** Where the quest (or a wolf) wants him next: the guide arrow. */
export function guide(state: IdleState): Vec | null {
  const wolf = state.day.wolves.find((w) => w.state === 'herding') ?? state.day.wolves.find((w) => w.state === 'stalking')
  if (wolf) return wolf
  const q = currentQuest(state)
  if (!q) return null
  const wheel = state.stations[0]
  switch (q.kind) {
    case 'shear':
      return state.carry.length >= state.basket ? wheel.input : SHEAR_SPOT
    case 'spin':
      return state.carry.includes('wool') ? wheel.input : SHEAR_SPOT
    case 'pickYarn':
      return wheel.output
    case 'sell':
      return state.carry.includes('yarn') ? state.stall.drop : wheel.ready > 0 || wheel.queue > 0 ? wheel.output : state.carry.includes('wool') ? wheel.input : SHEAR_SPOT
    case 'cash':
      return state.stall.coins > 0 ? state.stall.cash : state.stall.drop
    case 'buy': {
      const o = state.offers.find((x) => x.id === q.offer)!
      return offerVisible(state, o) && state.coins + o.paid >= o.prices[o.level] ? o.at : null
    }
    default:
      return null
  }
}
