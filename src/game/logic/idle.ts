import { SHEPHERD_SPEED, STEP } from './config.ts'
import { createDay, type DayState, type Dog, type Sheep, type Wolf } from './day.ts'
import { seeded, type Rng } from './rng.ts'
import { pushOut } from './valley.ts'
import type { Rect } from './level.ts'
import type { Vec } from './vec.ts'

/**
 * "Salaš" (Dec 2026, the designer's third review): an arcade-idle salaš. The shepherd walks among his sheep;
 * a sheep with a full fleece is shorn as he passes, a full udder milked. He carries the bales to the spinning
 * wheel and the milk to the dairy, carries the yarn and the cheese to the stall, where villagers buy them and
 * leave the coins on the counter. Coins pay for rings on the ground: more sheep, a bigger basket, a faster
 * wheel, the dog, the dairy, a second meadow, a helper, and the bridge to the next valley. Wolves come out of the
 * forest and drive a sheep off; he (or the dog) has to get there first.
 *
 * Pure and deterministic like the rest of the logic: the time comes in fixed steps, randomness from the seed.
 * The valley, the sheep, the shepherd, the dog and the wolves live in a DayState, so the pasture draws them.
 */

export type ItemKind = 'wool' | 'yarn' | 'milk' | 'cheese'
export type Product = 'yarn' | 'cheese'

export interface Station {
  id: 'wheel' | 'press'
  /** Where he drops the raw goods, and where the made goods pile up. */
  input: Vec
  output: Vec
  from: ItemKind
  to: Product
  /** Raw goods waiting, made goods ready, progress of the one in work (0 … 1). */
  queue: number
  ready: number
  progress: number
  /** Seconds per piece. */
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
  /** Queue place at the counter. */
  slot: number
  /** Look (shirt colour, hat). */
  look: number
  timer: number
  /** Past the corner of the pen (on the way in, or on the way out). */
  turned: boolean
  /** Seconds at the front of the queue without what it wants. */
  patience: number
}

export type OfferId = 'sheep' | 'basket' | 'wheel' | 'dog' | 'dairy' | 'meadow' | 'press' | 'helper' | 'bridge'

export interface Offer {
  id: OfferId
  at: Vec
  /** Bought so far (the price of the next one is prices[level]). */
  level: number
  prices: readonly number[]
  /** Coins already paid towards the next one (he stands in the ring, the coins drain in). */
  paid: number
}

export interface Helper {
  x: number
  y: number
  heading: number
  carry: Product[]
  /** Where it is walking: a station's output, or the stall. */
  goal: 'pick' | 'drop'
  target: number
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
  | { type: 'wolfWarn'; wolf: number }
  | { type: 'wolfGrab'; wolf: number; sheep: number }
  | { type: 'wolfScared'; wolf: number; by: 'shepherd' | 'dog' }
  | { type: 'sheepLost'; sheep: number }
  | { type: 'newSheep'; sheep: number }
  | { type: 'bridge' }

export interface IdleInput {
  /** Walking direction (keys, joystick, pad); length ≤ 1. */
  dir: Vec | null
}

export interface IdleState {
  day: DayState
  time: number
  accumulator: number
  coins: number
  carry: ItemKind[]
  basket: number
  meadows: Rect[]
  stations: Station[]
  stall: { drop: Vec; counter: Vec; cash: Vec; stock: Record<Product, number>; coins: number }
  customers: Customer[]
  offers: Offer[]
  helper: Helper | null
  nextCustomer: number
  nextWolf: number
  /** Cooldowns so goods move one at a time, visibly. */
  handCooldown: number
  /** The bridge was bought: the prototype's end (the next valley comes later). */
  bridge: boolean
  /** Totals for the end card. */
  sold: Record<Product, number>
  lost: number
  rand: Rng
  customerIds: number
}

/** Seconds a fleece takes to grow back, an udder to fill. */
export const WOOL_SECONDS = 12
export const MILK_SECONDS = 11
export const PRICE: Record<Product, number> = { yarn: 7, cheese: 16 }
/** Reach for shearing and milking, for a pad, for a ring. */
const SHEAR_REACH = 2.4
const PAD_REACH = 2.6
const RING_REACH = 2.2
const HAND_SECONDS = 0.11
const WALK = SHEPHERD_SPEED * 1.1
/** Coins a ring takes per second while he stands in it (a big price still fills in about a second and a half). */
const PAY_RATE = (price: number) => Math.max(25, price / 1.4)
const CUSTOMER_SPEED = 3.8
const WOLF_RUN = 7.2
const WOLF_DRAG = 3
const WOLF_WARN = 2.5
const WOLF_SCARE = 4.2
const DOG_RUN = 10
const DOG_SCARE = 3.5

const meadow1: Rect = { x0: 74, y0: 200, x1: 126, y1: 233 }
const meadow2: Rect = { x0: 129, y0: 198, x1: 151, y1: 233 }
/** Where he may walk: round the salaš, the meadows and the stall. */
export const YARD: Rect = { x0: 58, y0: 186, x1: 153, y1: 258 }
/** Villagers come up the cart track from the village below the yard, and leave the same way. */
const VILLAGE_GATE: Vec = { x: 100, y: 266 }
const VILLAGE_TURN: Vec = { x: 107, y: 257 }

/**
 * The salaš yard is the trodden ground where the pen used to be: the open spinning hut on its west side, the
 * dairy on its east side (their pads face the yard), the stall in the middle, the meadow above it.
 */
export const WHEEL_HUT: Rect = { x0: 79.5, y0: 239.5, x1: 86.5, y1: 246.5 }
export const DAIRY_HUT: Rect = { x0: 113.5, y0: 239.5, x1: 120.5, y1: 246.5 }
export const STALL: Rect = { x0: 97.6, y0: 246.6, x1: 102.4, y1: 249.4 }

export const OFFER_SPOTS: Record<OfferId, Vec> = {
  sheep: { x: 93, y: 236.6 },
  basket: { x: 107, y: 236.6 },
  wheel: { x: 83, y: 251.5 },
  dog: { x: 126.5, y: 238 },
  dairy: { x: 117, y: 243 },
  meadow: { x: 140, y: 214 },
  press: { x: 117, y: 251.5 },
  helper: { x: 90, y: 255.5 },
  bridge: { x: 100, y: 191 },
}

const PRICES: Record<OfferId, readonly number[]> = {
  sheep: [15, 30, 50, 75, 105, 140, 190],
  basket: [40, 110, 240],
  wheel: [50, 140],
  dog: [120],
  dairy: [150],
  meadow: [160],
  press: [150, 300],
  helper: [320],
  bridge: [700],
}

/** Rings that appear once the dairy stands (the rest show from the start). */
const ZONE_2: readonly OfferId[] = ['meadow', 'press', 'helper', 'bridge']

export function offerVisible(state: IdleState, o: Offer): boolean {
  if (o.level >= o.prices.length) return false
  if (ZONE_2.includes(o.id)) return state.stations[1].built
  return true
}

export interface IdleSave {
  coins: number
  levels: Partial<Record<OfferId, number>>
  sheep: number
  sold: Record<Product, number>
  lost: number
  bridge: boolean
}

export function createIdle(seed = 7, save?: IdleSave): IdleState {
  const day = createDay({ day: 1, seed, sheep: 4 })
  day.started = true
  day.time = day.length * 0.38
  day.wolves = []
  day.lambs = []
  // The yard and the meadows are open grass: no rocks or groves in the way of the pads and the rings.
  const clear = { x0: YARD.x0 - 2, y0: YARD.y0 - 2, x1: YARD.x1 + 2, y1: YARD.y1 + 2 }
  day.valley.rocks = day.valley.rocks.filter((r) => !inside(clear, r.x, r.y, -r.r))
  day.valley.trees = day.valley.trees.filter((t) => !inside(clear, t.x, t.y, -t.r))
  // No pen any more: its trodden ground is the yard.
  day.valley.fences = []
  // The salaš and his first three sheep in the meadow in front of it.
  day.shepherd.x = 100
  day.shepherd.y = 234
  day.shepherd.heading = -Math.PI / 2
  const rand = seeded(seed * 31 + 5)
  const state: IdleState = {
    day,
    time: 0,
    accumulator: 0,
    coins: 0,
    carry: [],
    basket: 4,
    meadows: [meadow1],
    stations: [
      { id: 'wheel', input: { x: 89.6, y: 240.4 }, output: { x: 89.6, y: 246.4 }, from: 'wool', to: 'yarn', queue: 0, ready: 0, progress: 0, seconds: 1.2, built: true },
      { id: 'press', input: { x: 110.4, y: 240.4 }, output: { x: 110.4, y: 246.4 }, from: 'milk', to: 'cheese', queue: 0, ready: 0, progress: 0, seconds: 1.8, built: false },
    ],
    stall: { drop: { x: 96.8, y: 243.6 }, counter: { x: 100, y: 248 }, cash: { x: 103.2, y: 243.6 }, stock: { yarn: 0, cheese: 0 }, coins: 0 },
    customers: [],
    offers: (Object.keys(PRICES) as OfferId[]).map((id) => ({ id, at: OFFER_SPOTS[id], level: 0, prices: PRICES[id], paid: 0 })),
    helper: null,
    nextCustomer: 1,
    nextWolf: 75,
    handCooldown: 0,
    bridge: false,
    sold: { yarn: 0, cheese: 0 },
    lost: 0,
    rand,
    customerIds: 0,
  }
  day.sheep = []
  day.dogs = []
  for (let i = 0; i < 4; i++) addSheep(state, i < 3 ? 1 : 0.6)
  if (save) {
    state.coins = save.coins
    state.sold = { ...save.sold }
    state.lost = save.lost
    state.bridge = save.bridge
    for (const o of state.offers) {
      const n = Math.min(o.prices.length, save.levels[o.id] ?? 0)
      for (let k = 0; k < n; k++) apply(state, o.id, k, [], true)
      o.level = n
    }
    while (state.day.sheep.filter((s) => s.state !== 'gone').length < save.sheep) addSheep(state, state.rand())
  }
  return state
}

export function toSave(state: IdleState): IdleSave {
  const levels: Partial<Record<OfferId, number>> = {}
  for (const o of state.offers) levels[o.id] = o.level
  return { coins: Math.floor(state.coins), levels, sheep: alive(state).length, sold: { ...state.sold }, lost: state.lost, bridge: state.bridge }
}

function alive(state: IdleState): Sheep[] {
  return state.day.sheep.filter((s) => s.state !== 'gone')
}

function inside(r: Rect, x: number, y: number, pad = 0): boolean {
  return x > r.x0 + pad && x < r.x1 - pad && y > r.y0 + pad && y < r.y1 - pad
}

function addSheep(state: IdleState, wool: number, events?: IdleEvent[]): Sheep {
  const m = state.meadows[state.meadows.length - 1]
  const id = state.day.sheep.length
  const s: Sheep = {
    id,
    // New sheep trot in from the wood at the meadow's top edge.
    x: m.x0 + 4 + state.rand() * (m.x1 - m.x0 - 8),
    y: events ? m.y0 + 1 : m.y0 + 4 + state.rand() * (m.y1 - m.y0 - 8),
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
  moveShepherd(state, input, dt)
  stepSheep(state, dt)
  shearAndMilk(state, events)
  pads(state, events)
  stations(state, dt, events)
  stepCustomers(state, dt, events)
  rings(state, dt, events)
  stepHelper(state, dt)
  stepWolves(state, dt, events)
  stepDog(state, dt, events)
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
  if (Math.hypot(s.vx, s.vy) > 0.3) s.heading = Math.atan2(s.vy, s.vx)
}

/** The wool shed, the dairy and the stall stand in the way (their footprints). */
export function buildingBoxes(state: IdleState): Rect[] {
  const boxes: Rect[] = [
    WHEEL_HUT,
    STALL,
  ]
  if (state.stations[1].built) boxes.push(DAIRY_HUT)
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
      // Inside: out through the nearest side.
      const opts = [b.x - r.x0, r.x1 - b.x, b.y - r.y0, r.y1 - b.y]
      const i = opts.indexOf(Math.min(...opts))
      if (i === 0) b.x = r.x0 - radius
      else if (i === 1) b.x = r.x1 + radius
      else if (i === 2) b.y = r.y0 - radius
      else b.y = r.y1 + radius
    }
  }
}

function stepSheep(state: IdleState, dt: number): void {
  const { day } = state
  const sh = day.shepherd
  const dairy = state.stations[1].built
  for (const s of day.sheep) {
    if (s.state === 'gone') continue
    if (s.state === 'bolting') continue // a wolf drives it (stepWolves)
    s.wool = Math.min(1, s.wool + dt / WOOL_SECONDS)
    if (dairy) s.milk = Math.min(1, s.milk + dt / MILK_SECONDS)
    // Grazing walk: a slow wander that turns now and then, kept apart and inside its meadow.
    s.wander += (state.rand() - 0.5) * dt * 1.4
    let wantX = Math.cos(s.wander) * 0.55
    let wantY = Math.sin(s.wander) * 0.55
    for (const o of day.sheep) {
      if (o === s || o.state === 'gone') continue
      const dx = s.x - o.x
      const dy = s.y - o.y
      const d = Math.hypot(dx, dy)
      if (d < 2.2 && d > 1e-6) {
        wantX += (dx / d) * (2.2 - d) * 2
        wantY += (dy / d) * (2.2 - d) * 2
      }
    }
    // A step aside for him, so he can walk through the flock.
    const ax = s.x - sh.x
    const ay = s.y - sh.y
    const ad = Math.hypot(ax, ay)
    if (ad < 1.8 && ad > 1e-6) {
      wantX += (ax / ad) * 2.5
      wantY += (ay / ad) * 2.5
    }
    // A wolf about: they bunch away from it.
    for (const w of day.wolves) {
      if (w.state !== 'stalking' && w.state !== 'herding') continue
      const dx = s.x - w.x
      const dy = s.y - w.y
      const d = Math.hypot(dx, dy)
      if (d < 8 && d > 1e-6) {
        wantX += (dx / d) * (8 - d) * 0.6
        wantY += (dy / d) * (8 - d) * 0.6
      }
    }
    const m = state.meadows.find((r) => inside(r, s.x, s.y)) ?? nearestMeadow(state, s)
    if (s.x < m.x0 + 1.5) wantX += 1.5
    if (s.x > m.x1 - 1.5) wantX -= 1.5
    if (s.y < m.y0 + 1.5) wantY += 1.5
    if (s.y > m.y1 - 1.5) wantY -= 1.5
    if (!inside(m, s.x, s.y)) {
      const dx = (m.x0 + m.x1) / 2 - s.x
      const dy = (m.y0 + m.y1) / 2 - s.y
      const d = Math.hypot(dx, dy) || 1
      wantX += (dx / d) * 2.4
      wantY += (dy / d) * 2.4
    }
    const k = Math.min(1, 3 * dt)
    s.vx += (wantX - s.vx) * k
    s.vy += (wantY - s.vy) * k
    const v = Math.hypot(s.vx, s.vy)
    if (v > 3) {
      s.vx *= 3 / v
      s.vy *= 3 / v
    }
    s.x += s.vx * dt
    s.y += s.vy * dt
    pushOut(day.valley, s, 0.7, false)
    s.grazing = v < 0.7
    if (v > 0.25) s.heading = Math.atan2(s.vy, s.vx)
  }
  day.flock = { x: (meadow1.x0 + meadow1.x1) / 2, y: (meadow1.y0 + meadow1.y1) / 2, spread: 10, out: alive(state).length }
}

function nearestMeadow(state: IdleState, p: Vec): Rect {
  let best = state.meadows[0]
  let bd = Infinity
  for (const m of state.meadows) {
    const d = Math.hypot((m.x0 + m.x1) / 2 - p.x, (m.y0 + m.y1) / 2 - p.y)
    if (d < bd) {
      bd = d
      best = m
    }
  }
  return best
}

function shearAndMilk(state: IdleState, events: IdleEvent[]): void {
  if (state.handCooldown > 0) return
  const sh = state.day.shepherd
  for (const s of state.day.sheep) {
    if (s.state !== 'out') continue
    if (Math.hypot(s.x - sh.x, s.y - sh.y) > SHEAR_REACH) continue
    const room = state.carry.length < state.basket
    if (s.wool >= 1 && room) {
      s.wool = 0
      state.carry.push('wool')
      state.handCooldown = HAND_SECONDS * 2
      events.push({ type: 'shear', sheep: s.id })
      return
    }
    if (s.milk >= 1 && room) {
      s.milk = 0
      state.carry.push('milk')
      state.handCooldown = HAND_SECONDS * 2
      events.push({ type: 'milk', sheep: s.id })
      return
    }
    if (!room && (s.wool >= 1 || s.milk >= 1) && state.handCooldown === 0) {
      state.handCooldown = 1.2
      events.push({ type: 'full' })
      return
    }
  }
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

/** Made goods a station's pad holds before it stops. */
export const READY_CAP = 12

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
  // The queue runs from the counter down the track towards the village.
  return { x: state.stall.counter.x + 0.4 + slot * 1.7, y: state.stall.counter.y + 3.4 + slot * 1.2 }
}

function stepCustomers(state: IdleState, dt: number, events: IdleEvent[]): void {
  const dairy = state.stations[1].built
  state.nextCustomer -= dt
  const waiting = state.customers.filter((c) => c.state !== 'leaving').length
  if (state.nextCustomer <= 0 && waiting < 6) {
    state.nextCustomer = 1.2 + state.rand() * 1.2
    const want: Product = dairy && state.rand() < 0.45 ? 'cheese' : 'yarn'
    const used = new Set(state.customers.filter((c) => c.state !== 'leaving').map((c) => c.slot))
    let slot = 0
    while (used.has(slot)) slot++
    state.customers.push({ id: state.customerIds++, x: VILLAGE_GATE.x + (state.rand() - 0.5) * 2, y: VILLAGE_GATE.y, heading: Math.PI, state: 'coming', want, count: 1 + Math.floor(state.rand() * (want === 'cheese' ? 3 : 4)), got: 0, slot, look: Math.floor(state.rand() * 6), timer: 0, turned: false, patience: 0 })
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
    if (c.state === 'coming' && d < 0.3) {
      c.state = 'waiting'
      c.heading = Math.atan2(state.stall.counter.y - c.y, state.stall.counter.x - c.x)
    }
    if (c.state === 'waiting') {
      // The front of the queue buys, one piece at a time.
      c.timer -= dt
      // Nothing of what it wants on the counter for a while: it takes the other good if there is any, else goes.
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
        c.timer = 0.25
        const price = PRICE[c.want]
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
      events.push({ type: 'bought', offer: o.id, level: o.level })
    }
  }
}

function apply(state: IdleState, id: OfferId, level: number, events: IdleEvent[], loading: boolean): void {
  switch (id) {
    case 'sheep':
      addSheep(state, loading ? state.rand() : 0.7, loading ? undefined : events)
      addSheep(state, loading ? state.rand() : 0.4, loading ? undefined : events)
      break
    case 'basket':
      state.basket = [7, 10, 14][level]
      break
    case 'wheel':
      state.stations[0].seconds = [0.7, 0.4][level]
      break
    case 'dog':
      state.day.dogs.push(newDog(state))
      break
    case 'dairy':
      state.stations[1].built = true
      break
    case 'meadow':
      state.meadows.push(meadow2)
      for (let k = 0; k < 3; k++) addSheep(state, loading ? state.rand() : 0.5, loading ? undefined : events)
      break
    case 'press':
      state.stations[1].seconds = [1.1, 0.6][level]
      break
    case 'helper':
      state.helper = { x: 90, y: 255.5, heading: 0, carry: [], goal: 'pick', target: 0 }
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

/** The helper (valach): carries what the wheel and the press made to the stall. */
function stepHelper(state: IdleState, dt: number): void {
  const h = state.helper
  if (!h) return
  let goal: Vec
  if (h.goal === 'pick') {
    const ready = state.stations.map((st, i) => ({ st, i })).filter(({ st }) => st.built && st.ready > 0)
    if (!ready.length) {
      goal = { x: 100, y: 241 }
    } else {
      const pick = ready.reduce((a, b) => (b.st.ready > a.st.ready ? b : a))
      h.target = pick.i
      goal = pick.st.output
      if (near(h, goal, 1)) {
        while (pick.st.ready > 0 && h.carry.length < 6) {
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
    const v = Math.min(3.4, d * 3)
    h.x += (dx / d) * v * dt
    h.y += (dy / d) * v * dt
    h.heading = Math.atan2(dy, dx)
    const p = { x: h.x, y: h.y }
    for (const b of buildingBoxes(state)) pushBox(p, b, 0.5)
    pushOut(state.day.valley, p, 0.5, false)
    h.x = p.x
    h.y = p.y
  }
}

/** The forest edges a wolf may come out of: left and right of the meadows, and above them. */
function wolfDen(state: IdleState, rank: number): Vec {
  const m = state.meadows[state.meadows.length > 1 && rank % 2 ? 1 : 0]
  const side = Math.floor(state.rand() * 3)
  if (side === 0) return { x: YARD.x0 - 4, y: m.y0 + state.rand() * (m.y1 - m.y0) }
  if (side === 1) return { x: YARD.x1 + 4, y: m.y0 + state.rand() * (m.y1 - m.y0) }
  return { x: m.x0 + state.rand() * (m.x1 - m.x0), y: YARD.y0 - 4 }
}

function stepWolves(state: IdleState, dt: number, events: IdleEvent[]): void {
  const { day } = state
  const sheep = alive(state).filter((s) => s.state === 'out')
  state.nextWolf -= dt
  if (state.nextWolf <= 0) {
    // One wolf every 40–60 s; with the dairy built two can come together.
    const pair = state.stations[1].built && state.rand() < 0.5 ? 2 : 1
    state.nextWolf = 40 + state.rand() * 20
    for (let k = 0; k < pair && sheep.length > 2; k++) {
      const den = wolfDen(state, k)
      let wolf = day.wolves.find((w) => w.state === 'waiting')
      if (!wolf) {
        wolf = { id: day.wolves.length, x: den.x, y: den.y, vx: 0, vy: 0, heading: 0, state: 'waiting', timer: 0, den, target: -1, hit: 0, bonked: false }
        day.wolves.push(wolf)
      }
      Object.assign(wolf, { x: den.x, y: den.y, den, state: 'warning', timer: WOLF_WARN, target: -1, hit: 0, bonked: false })
      events.push({ type: 'wolfWarn', wolf: wolf.id })
    }
  }
  const sh = day.shepherd
  for (const w of day.wolves) {
    if (w.state === 'waiting') continue
    if (w.state !== 'fleeing' && near(w, sh, WOLF_SCARE)) {
      scare(state, w, 'shepherd', events)
      continue
    }
    switch (w.state) {
      case 'warning':
        w.timer -= dt
        w.heading = Math.atan2(day.flock.y - w.y, day.flock.x - w.x)
        if (w.timer <= 0) w.state = 'stalking'
        break
      case 'stalking': {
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
        // The sheep is pulled along in front of the wolf.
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
        const away = { x: w.den.x + (w.den.x - (YARD.x0 + YARD.x1) / 2) * 0.3, y: w.den.y + (w.den.y < YARD.y0 ? -8 : 0) }
        w.hit = Math.max(0, w.hit - dt)
        if (w.hit > 0.45) break
        moveWolf(w, away.x, away.y, 9, dt)
        if (near(w, away, 1.2)) w.state = 'waiting'
        break
      }
    }
  }
}

function scare(state: IdleState, w: Wolf, by: 'shepherd' | 'dog', events: IdleEvent[]): void {
  if (w.state === 'herding') {
    const prey = state.day.sheep[w.target]
    if (prey && prey.state === 'bolting') {
      prey.state = 'out'
      prey.bolt = null
    }
  }
  w.state = 'fleeing'
  w.hit = by === 'shepherd' ? 0.7 : 0
  w.bonked = by === 'shepherd'
  if (by === 'shepherd') {
    const sh = state.day.shepherd
    sh.swing = 0.55
    sh.heading = Math.atan2(w.y - sh.y, w.x - sh.x)
  }
  events.push({ type: 'wolfScared', wolf: w.id, by })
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

function stepDog(state: IdleState, dt: number, events: IdleEvent[]): void {
  const sh = state.day.shepherd
  for (const dog of state.day.dogs) {
    dog.barkCooldown = Math.max(0, dog.barkCooldown - dt)
    const target = state.day.wolves.filter((w) => w.state === 'stalking' || w.state === 'herding').reduce<Wolf | undefined>((a, w) => (!a || Math.hypot(w.x - dog.x, w.y - dog.y) < Math.hypot(a.x - dog.x, a.y - dog.y) ? w : a), undefined)
    let gx: number
    let gy: number
    let speed: number
    if (target) {
      gx = target.x
      gy = target.y
      speed = DOG_RUN
      dog.job = 'wolf'
      if (near(dog, target, DOG_SCARE)) scare(state, target, 'dog', events)
    } else {
      dog.job = 'heel'
      // At heel, a little behind him.
      gx = sh.x - Math.cos(sh.heading) * 2.2 + Math.sin(sh.heading) * 1.5
      gy = sh.y - Math.sin(sh.heading) * 2.2 - Math.cos(sh.heading) * 1.5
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
    pushOut(state.day.valley, dog, 0.5, false)
    if (Math.hypot(dog.vx, dog.vy) > 0.4) dog.heading = Math.atan2(dog.vy, dog.vx)
  }
}

/** Where to point a new player next (the guide arrow), or null once the loop is learnt. */
export function guide(state: IdleState): { at: Vec; step: 'sheep' | 'wheel' | 'yarn' | 'stall' | 'cash' | 'ring' } | null {
  if (state.sold.yarn > 0 && state.offers[0].level > 0) return null
  const sh = state.day.shepherd
  if (state.stall.coins > 0) return { at: state.stall.cash, step: 'cash' }
  if (state.carry.includes('yarn')) return { at: state.stall.drop, step: 'stall' }
  const wheel = state.stations[0]
  if (wheel.ready > 0) return { at: wheel.output, step: 'yarn' }
  if (state.carry.includes('wool')) return { at: wheel.input, step: 'wheel' }
  if (wheel.queue > 0) return { at: wheel.output, step: 'yarn' }
  if (state.sold.yarn > 0 && state.coins >= PRICES.sheep[0]) return { at: OFFER_SPOTS.sheep, step: 'ring' }
  const full = state.day.sheep.filter((s) => s.state === 'out' && s.wool >= 1)
  if (full.length) {
    const s = full.reduce((a, b) => (Math.hypot(b.x - sh.x, b.y - sh.y) < Math.hypot(a.x - sh.x, a.y - sh.y) ? b : a))
    return { at: { x: s.x, y: s.y }, step: 'sheep' }
  }
  return null
}

