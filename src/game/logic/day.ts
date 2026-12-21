import { CABBAGE_COST, DAY_SECONDS, DUSK_AT, EAT_RATE, GOLDEN_AT, GRASS_REGROW, HOME_CALL_LEAD, HOME_MEADOW_RADIUS, HOME_WALK, LEVEL_EAT_RATE, LEVEL_GRASS_REGROW, LEVEL_WOOL_RATE, NIGHT_GRACE, NIGHT_HOME_RADIUS, NIGHT_STRAY_EVERY, NIGHT_STRAY_FROM, PEN, PURSUIT_REPLAN, PURSUIT_TIMEOUT, SHEPHERD_ACCEL, SHEPHERD_SPEED, STEP, TRAVEL_FROM, WHISTLE_COOLDOWN, WHISTLE_SECONDS, WOOL_RATE, recipeForDay, type DayRecipe, type UpgradeId } from './config.ts'
import { stepEvents, type Lamb } from './events.ts'
import { goalMet, type Perks } from './goals.ts'
import type { LevelSpec } from './level.ts'
import { stepDogs } from './dog.ts'
import { boltSheep, flockCentre, stepSheep } from './flock.ts'
import { seeded, type Rng } from './rng.ts'
import { clearLine, findPath } from './path.ts'
import { homeGoal, pathLength, updateHomeTrip } from './home.ts'
import { PURSUIT_SPEED, pursuable, pursuitAim, returnToFlock, startPursuit } from './pursuit.ts'
import { createValley, pushOut, type Valley } from './valley.ts'
import type { Vec } from './vec.ts'
import { stepWolves } from './wolves.ts'

export type SheepKind = 'leader' | 'follower' | 'straggler' | 'ram'
/** out: on the pasture; bolting: running from a wolf into the forest; gone: in the forest until morning; penned: home. */
export type SheepState = 'out' | 'bolting' | 'gone' | 'penned'

export interface Body extends Vec {
  vx: number
  vy: number
  heading: number
}

/** The shepherd walks to a tapped destination along a path, or follows a held finger. */
export interface Shepherd extends Body {
  /** Where a tap sent him; null when he stands or is steered by a held finger or the keys. */
  dest: Vec | null
  /** Remaining waypoints to `dest` (the last one is `dest`). */
  path: Vec[]
  /** Wolf id he runs after (a tap on a wolf, or the assist), or -1. */
  chase: number
  /** Seconds the current pursuit has lasted (it is given up after PURSUIT_TIMEOUT). */
  chaseFor: number
  /** Seconds left of a swing of the crook (0 = none). The bonk lands at the start. */
  swing: number
  repath: number
}

export interface Sheep extends Body {
  id: number
  kind: SheepKind
  /** How strongly grass pulls it away from the flock (stragglers are greedy). */
  greed: number
  /** 0 = shorn … 1 = full fleece. Drawn as the size of the body. */
  wool: number
  state: SheepState
  /** Left the gate area this day: only then does walking into the pen count it home. */
  wentOut: boolean
  grazing: boolean
  /** Hurrying after the shepherd until close again (hysteresis against stop-start at the leash). */
  following: boolean
  wander: number
  bolt: Vec | null
  /** v6: slipped off in the dark after sunset (counts as left out, not as taken by a wolf). */
  strayed: boolean
  /** v1: milk from clover, 0 … 1 (cheese at the dairy). */
  milk: number
  /** v1: lent by the village to make up the level's flock (its fleece sells for less). */
  village: boolean
}

export type DogJob = 'heel' | 'fetch' | 'wolf' | 'command'

export interface Dog extends Body {
  job: DogJob
  /** Sheep or wolf id of the current job; -1 for none. */
  target: number
  command: Vec | null
  commandUntil: number
  barkCooldown: number
}

/** herding: driving a caught sheep off to the forest; the shepherd or the dog can still take it back. */
export type WolfState = 'waiting' | 'warning' | 'stalking' | 'herding' | 'fleeing'

export interface Wolf extends Body {
  id: number
  state: WolfState
  timer: number
  den: Vec
  target: number
  /** Seconds left of the knock-back after the crook hit it (it flees fast, tail down). */
  hit: number
  /** Got the crook on this visit: rests WOLF_BONK_REST in the wood instead of WOLF_REST. */
  bonked: boolean
}

export interface DayInput {
  /** World point the finger or mouse holds: the shepherd walks toward it. */
  target: Vec | null
  /** Walking direction from the keys, the joystick or a gamepad; a length under 1 walks slower (stick tilt). Wins over the target. */
  dir: Vec | null
  whistle: boolean
  /** Send the dog to this point (kept for tests and tools; the touch controls leave the dog to itself). */
  sendDog: Vec | null
  /** A tap on the ground: the shepherd walks there round rocks and fences. A tap on himself stops him. */
  goto?: Vec | null
  /** A tap on a wolf: the shepherd goes after it and gives it the crook. */
  chase?: number | null
  /** The Home button: the shepherd leads the flock home along the best path (a ground tap, hold or keys cancel it). */
  home?: boolean
}

export const NO_INPUT: DayInput = { target: null, dir: null, whistle: false, sendDog: null }

export type DayEvent =
  | { type: 'bleat'; sheep: number }
  | { type: 'woolUp'; sheep: number }
  | { type: 'bark'; dog: number }
  | { type: 'whistle' }
  | { type: 'golden' }
  | { type: 'dusk' }
  | { type: 'night' }
  /** A few seconds before the latest safe departure: horn, banner, glowing Home button, pen pulse. */
  | { type: 'homeCall' }
  /** The Home button was pressed: the shepherd sets off for the pen. */
  | { type: 'homing' }
  | { type: 'wolfWarn'; wolf: number }
  | { type: 'wolfScared'; wolf: number }
  /** The shepherd sets off after a wolf: a tap on it, or the assist (`auto`) when it grabs a sheep near him. */
  | { type: 'pursue'; wolf: number; auto: boolean }
  /** The shepherd's crook hits a wolf: it yelps and runs for the forest. */
  | { type: 'bonk'; wolf: number }
  | { type: 'bolt'; sheep: number }
  | { type: 'rescued'; sheep: number }
  | { type: 'penned'; sheep: number }
  /** v1: a lost lamb was found, and brought home. */
  | { type: 'lambFound'; lamb: number }
  | { type: 'lambHome'; lamb: number }
  /** v1: the shepherd picked a herb bunch. */
  | { type: 'herb'; herb: number }
  /** v1: once a second while sheep are in the neighbour's cabbage. */
  | { type: 'cabbage'; sheep: number }
  /** v1: an udder fills a quarter on clover. */
  | { type: 'milkUp'; sheep: number }
  | { type: 'fog'; on: boolean }
  | { type: 'end' }

export interface DayResult {
  total: number
  home: number
  /** Left outside at nightfall: ran off, back tomorrow without wool. */
  ranAway: number
  /** Chased into the forest by a wolf: back tomorrow without wool. */
  chased: number
  /** Out at nightfall but close enough to slip in through the gate on their own. */
  slippedIn: number
  wool: number
  allHome: boolean
  stars: number
  /** v1 level results. */
  milk: number
  cheese: number
  lambsHome: number
  herbs: number
  /** Coins the neighbour charged for his cabbage. */
  cabbageCost: number
  ramHome: boolean
  ramWool: number
  goalMet: boolean
  beforeDark: boolean
  /** Wolves given the crook. */
  bonks: number
  /** Wool of the village's sheep (sells for less). */
  villageWool: number
}

export interface DayState {
  day: number
  seed: number
  recipe: DayRecipe
  upgrades: readonly UpgradeId[]
  valley: Valley
  length: number
  time: number
  started: boolean
  accumulator: number
  shepherd: Shepherd
  sheep: Sheep[]
  dogs: Dog[]
  wolves: Wolf[]
  wolvesSpawned: number
  /** Assist setting: a wolf grabbing a sheep within ASSIST_RANGE of the shepherd makes him go after it. */
  assist: boolean
  /** The early wolf from the alpine meadow's forest has come out. */
  prizeWolf: boolean
  whistle: { active: number; cooldown: number }
  /** Cached each step: robust flock centre and spread of the sheep out on the pasture. */
  flock: { x: number; y: number; spread: number; out: number }
  rand: Rng
  result: DayResult | null
  /** Seconds since every sheep was home or gone; the day ends shortly after. */
  homeFor: number
  golden: boolean
  dusk: boolean
  night: boolean
  /**
   * v6: the walk home. `travel` seconds from the flock to the pen, `departAt` the day clock of the latest safe
   * departure (sunset minus the walk), re-planned every HOME_REPLAN s from `checkedAt`; `called` once the home
   * call has been given.
   */
  home: { travel: number; departAt: number; checkedAt: number; called: boolean }
  /** The Home button is on: the shepherd leads the flock to the pen; a wolf tap interrupts it, then it resumes. */
  homing: boolean
  /** v1: the level being played (null on a prototype day). */
  level: LevelSpec | null
  /** v1: what the salaš buildings do on the pasture. */
  perks: Perks
  /** v1 grazing rates (levels graze slower and deplete harder than the prototype days). */
  rates: { wool: number; eat: number; regrow: number }
  /** v1: the shepherd is walking far (the flock closes up and keeps pace). */
  travel: boolean
  lambs: Lamb[]
  herbsPicked: boolean[]
  /** Sheep-seconds spent in the cabbage. */
  cabbage: number
  /** Fog thickness 0 … 1. */
  fog: number
  bonks: number
  /** A herding level: the sheep move away from the shepherd and the dog instead of following him. */
  herd: boolean
}

export interface DayOptions {
  day: number
  seed: number
  /** v1: play this level (its seed, flock, meadows, wolves, event and goal) instead of a prototype day. */
  level?: LevelSpec
  /** v1: the salaš (tiers of the buildings); overrides `upgrades`. */
  perks?: Perks
  /** v1: how many of the flock are the player's own (the rest are lent by the village). */
  own?: number
  upgrades?: readonly UpgradeId[]
  /** Overrides the day's flock size (performance checks with 40 sheep). */
  sheep?: number
  /** The auto-defend assist (a setting, on by default). */
  assist?: boolean
}

/** The prototype's three upgrades as perks. */
export function perksOf(upgrades: readonly UpgradeId[]): Perks {
  const fence = upgrades.includes('fence')
  return { fenced: fence, wolfFence: fence, meadowRadius: HOME_MEADOW_RADIUS, dogs: upgrades.includes('dog2') ? 2 : 1, dogSpeed: 1, bridge: false, dairy: 0 }
}

export function createDay(options: DayOptions): DayState {
  const level = options.level ?? null
  const recipe: DayRecipe = level ?? recipeForDay(options.day)
  const upgrades = options.upgrades ?? []
  const perks = options.perks ?? perksOf(upgrades)
  const seed = level ? level.seed : options.seed
  const rand = seeded(seed)
  // Herding: the pen always has the wide gate with its funnel (a flock is driven in, not led).
  const herding = level?.goal.type === 'herd'
  const valley = createValley(recipe, seed, perks.fenced || herding, perks.bridge)
  const count = options.sheep ?? recipe.sheep
  const own = options.own ?? count
  const gateX = (valley.gate.x0 + valley.gate.x1) / 2
  const herd = level?.goal.type === 'herd' && level.herd ? level.herd : null
  // Herding: the sheep graze scattered in the level's groups (each group's sheep in a loose circle round it).
  const groupOf: { x: number; y: number; r: number }[] = []
  if (herd) for (const g of herd.groups) for (let k = 0; k < g.n; k++) groupOf.push(g)
  const sheep: Sheep[] = []
  for (let i = 0; i < count; i++) {
    // Morning: the flock waits in a loose bunch just outside the gate.
    const angle = rand() * Math.PI * 2
    const g = groupOf[i]
    const r = g ? Math.sqrt(rand()) * g.r : Math.sqrt(rand()) * (3 + count * 0.18)
    const kind: SheepKind = i === 0 ? 'leader' : level?.ram && i === 1 ? 'ram' : i % 6 === 3 ? 'straggler' : 'follower'
    sheep.push({
      id: i,
      x: g ? g.x + Math.cos(angle) * r : gateX + Math.cos(angle) * r,
      y: g ? g.y + Math.sin(angle) * r : PEN.y0 - 12 + Math.sin(angle) * r * 0.6,
      vx: 0,
      vy: 0,
      heading: -Math.PI / 2 + (rand() - 0.5),
      kind,
      greed: kind === 'straggler' ? 0.85 + rand() * 0.15 : kind === 'leader' ? 0.5 : kind === 'ram' ? 1 : 0.15 + rand() * 0.3,
      wool: herd ? herd.wool : 0,
      state: 'out',
      wentOut: !!herd,
      grazing: false,
      following: false,
      wander: rand() * Math.PI * 2,
      bolt: null,
      strayed: false,
      milk: 0,
      // The village's sheep are the last ones (never the bell ewe or the ram).
      village: i >= Math.max(2, own),
    })
  }
  const dogCount = perks.dogs
  const dogs: Dog[] = []
  const startAt = herd ? herd.start : { x: gateX, y: PEN.y0 - 4 }
  for (let i = 0; i < dogCount; i++) {
    dogs.push({ x: startAt.x + (i === 0 ? -3 : 3), y: startAt.y + 1.5, vx: 0, vy: 0, heading: -Math.PI / 2, job: 'heel', target: -1, command: null, commandUntil: 0, barkCooldown: 0 })
  }
  const state: DayState = {
    day: level ? level.id : options.day,
    seed,
    recipe,
    upgrades,
    valley,
    length: recipe.length ?? DAY_SECONDS,
    time: 0,
    started: false,
    accumulator: 0,
    shepherd: { x: startAt.x, y: startAt.y, vx: 0, vy: 0, heading: -Math.PI / 2, dest: null, path: [], chase: -1, chaseFor: 0, swing: 0, repath: 0 },
    sheep,
    dogs,
    wolves: [],
    wolvesSpawned: 0,
    assist: options.assist ?? true,
    prizeWolf: false,
    whistle: { active: 0, cooldown: 0 },
    flock: { x: gateX, y: PEN.y0 - 12, spread: 4, out: count },
    rand,
    result: null,
    homeFor: 0,
    golden: false,
    dusk: false,
    night: false,
    home: { travel: 0, departAt: recipe.length ?? DAY_SECONDS, checkedAt: -1, called: false },
    homing: false,
    level,
    perks,
    rates: level ? { wool: LEVEL_WOOL_RATE, eat: LEVEL_EAT_RATE, regrow: LEVEL_GRASS_REGROW } : { wool: WOOL_RATE, eat: EAT_RATE, regrow: GRASS_REGROW },
    travel: false,
    lambs: (level?.lambs ?? []).map((p, id) => ({ id, x: p.x, y: p.y, vx: 0, vy: 0, heading: Math.PI / 2, state: 'lost' as const })),
    herbsPicked: valley.herbs.map(() => false),
    cabbage: 0,
    fog: 0,
    bonks: 0,
    herd: !!herd,
  }
  state.flock = flockCentre(state)
  updateHomeTrip(state, [])
  return state
}

/** Day progress 0 (sunrise) … 1 (night). */
export function dayFraction(state: DayState): number {
  return Math.min(1, state.time / state.length)
}

const MAX_STEPS_PER_FRAME = 8

/** Runs whole fixed steps for the real time that passed; the input is read once per step. */
export function advance(state: DayState, frameSeconds: number, inputAt: (state: DayState) => DayInput): DayEvent[] {
  const events: DayEvent[] = []
  state.accumulator += Math.min(frameSeconds, STEP * MAX_STEPS_PER_FRAME)
  while (state.accumulator >= STEP - 1e-9 && !state.result) {
    state.accumulator -= STEP
    step(state, inputAt(state), events)
  }
  return events
}

export function step(state: DayState, input: DayInput, events: DayEvent[]): void {
  if (state.result) return
  const dt = STEP
  if (!state.started) {
    // The sun waits for the first move, so reading the scene costs no daylight.
    if (!input.target && !(input.dir && (input.dir.x || input.dir.y)) && !input.sendDog && !input.whistle && !input.goto && input.chase == null && !input.home) return
    state.started = true
  }
  state.time += dt
  const f = dayFraction(state)
  if (!state.golden && f >= GOLDEN_AT) {
    state.golden = true
    events.push({ type: 'golden' })
  }
  if (!state.dusk && f >= DUSK_AT) {
    state.dusk = true
    events.push({ type: 'dusk' })
  }

  moveShepherd(state, input, dt, events)

  state.whistle.cooldown = Math.max(0, state.whistle.cooldown - dt)
  state.whistle.active = Math.max(0, state.whistle.active - dt)
  if (input.whistle && state.whistle.cooldown === 0) {
    state.whistle.active = WHISTLE_SECONDS
    state.whistle.cooldown = WHISTLE_COOLDOWN
    events.push({ type: 'whistle' })
  }
  if (input.sendDog) {
    // The nearest free dog takes the command.
    let best = state.dogs[0]
    for (const dog of state.dogs) if (Math.hypot(dog.x - input.sendDog.x, dog.y - input.sendDog.y) < Math.hypot(best.x - input.sendDog.x, best.y - input.sendDog.y)) best = dog
    best.job = 'command'
    best.command = { ...input.sendDog }
    best.commandUntil = state.time + 3.5
    events.push({ type: 'bark', dog: state.dogs.indexOf(best) })
  }

  state.flock = flockCentre(state)
  const sh = state.shepherd
  state.travel = !!state.level && !state.homing && sh.chase < 0 && !!sh.dest && pathLength(sh, sh.path) > TRAVEL_FROM
  if (!state.herd) updateHomeTrip(state, events)
  regrow(state)
  if (state.level) stepEvents(state, dt, events)
  stepSheep(state, dt, events)
  stepDogs(state, dt, events)
  stepWolves(state, dt, events)

  // An occasional bleat from somewhere in the flock.
  if (state.rand() < dt * 0.7) {
    const s = state.sheep[Math.floor(state.rand() * state.sheep.length)]
    if (s.state === 'out' || s.state === 'penned') events.push({ type: 'bleat', sheep: s.id })
  }

  const out = state.sheep.some((s) => s.state === 'out' || s.state === 'bolting')
  state.homeFor = out ? 0 : state.homeFor + dt
  if (!state.night && state.time >= state.length) {
    state.night = true
    events.push({ type: 'night' })
  }
  if (state.night && !state.herd) strayInTheDark(state, events)
  // Sunset is not the end: a short moonlit walk home, with the wolves still about. Herding: time up is the end.
  if (state.homeFor >= 1.2 || state.time >= state.length + (state.herd ? 0 : NIGHT_GRACE)) finishDay(state, events)
}

/** v6: after sunset the sheep farthest out loses the flock every NIGHT_STRAY_EVERY s (see config). */
function strayInTheDark(state: DayState, events: DayEvent[]): void {
  const since = state.time - state.length
  if (Math.floor(since / NIGHT_STRAY_EVERY) === Math.floor((since - STEP) / NIGHT_STRAY_EVERY) || since < NIGHT_STRAY_EVERY) return
  const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
  let far: Sheep | null = null
  let farDist = NIGHT_STRAY_FROM
  for (const s of state.sheep) {
    if (s.state !== 'out') continue
    const d = Math.hypot(s.x - gateX, s.y - state.valley.gate.y)
    if (d > farDist) {
      farDist = d
      far = s
    }
  }
  if (!far) return
  boltSheep(far, gateX, state.valley.gate.y, events)
  far.strayed = true
}

/** Steps between grass regrowth passes (twice a second is plenty, and keeps the loop cheap). */
const REGROW_EVERY = 30

/** Grazed tiles slowly grow back, so a meadow left alone for a while is worth coming back to. */
function regrow(state: DayState): void {
  if (Math.round(state.time / STEP) % REGROW_EVERY !== 0) return
  const grass = state.valley.grass
  const add = state.rates.regrow * STEP * REGROW_EVERY
  for (let i = 0; i < grass.length; i++) if (grass[i] < 1) grass[i] = Math.min(1, grass[i] + add)
}

/** Distance at which a tapped destination counts as reached. */
const ARRIVE = 0.4

function moveShepherd(state: DayState, input: DayInput, dt: number, events: DayEvent[]): void {
  const s = state.shepherd
  s.swing = Math.max(0, s.swing - dt)
  if (input.home && !state.homing) {
    state.homing = true
    s.chase = -1
    s.dest = null
    s.path = []
    events.push({ type: 'homing' })
  }
  if (input.goto) {
    state.homing = false
    s.chase = -1
    if (Math.hypot(input.goto.x - s.x, input.goto.y - s.y) < 1.2) {
      // A tap on the shepherd himself: stop here.
      s.dest = null
      s.path = []
    } else {
      s.path = findPath(state.valley, s, input.goto)
      s.dest = s.path.length ? s.path[s.path.length - 1] : null
    }
  }
  if (input.chase != null) startPursuit(state, input.chase, false, events)
  let wantX = 0
  let wantY = 0
  const steerBy = (gx: number, gy: number, slow: number, full = SHEPHERD_SPEED) => {
    const dx = gx - s.x
    const dy = gy - s.y
    const d = Math.hypot(dx, dy)
    const speed = full * Math.min(1, Math.max(0, (d - slow) / 3.5))
    if (d > 0.01) {
      wantX = (dx / d) * speed
      wantY = (dy / d) * speed
    }
  }
  if (input.dir && (input.dir.x || input.dir.y)) {
    const len = Math.hypot(input.dir.x, input.dir.y)
    const speed = SHEPHERD_SPEED * Math.min(1, len)
    wantX = (input.dir.x / len) * speed
    wantY = (input.dir.y / len) * speed
    s.dest = null
    s.path = []
    s.chase = -1
    state.homing = false
  } else if (input.target) {
    // Held finger (quick move): analogue, a finger right on the shepherd stands him still.
    const dx = input.target.x - s.x
    const dy = input.target.y - s.y
    const d = Math.hypot(dx, dy)
    const speed = SHEPHERD_SPEED * Math.min(1, Math.max(0, (d - 0.8) / 4))
    if (d > 0.01) {
      wantX = (dx / d) * speed
      wantY = (dy / d) * speed
    }
    s.dest = null
    s.path = []
    s.chase = -1
    state.homing = false
  } else if (s.chase >= 0) {
    const wolf = state.wolves[s.chase]
    s.chaseFor += dt
    if (!pursuable(wolf) || s.chaseFor > PURSUIT_TIMEOUT) {
      // The wolf ran off (the dog, the forest) or he could not catch it: back to the sheep.
      returnToFlock(state)
    } else {
      // Run at where the wolf will be; straight when the way is open, else on a path re-planned every few frames.
      const aim = pursuitAim(state, wolf)
      s.repath -= dt
      if (clearLine(state.valley, s, aim)) {
        s.path = [aim]
        s.repath = 0
      } else if (s.repath <= 0 || !s.path.length) {
        s.repath = PURSUIT_REPLAN
        s.path = findPath(state.valley, s, aim)
      }
      while (s.path.length > 1 && Math.hypot(s.path[0].x - s.x, s.path[0].y - s.y) < 1.2) s.path.shift()
      s.dest = { x: wolf.x, y: wolf.y }
      const next = s.path[0] ?? aim
      // Full sprint all the way: the crook lands from SHEPHERD_SCARE, before he would need to brake.
      steerBy(next.x, next.y, -10, PURSUIT_SPEED)
    }
  } else if (state.homing) {
    // The Home button: lead the flock to the pen along the best path, at a pace the flock can keep.
    const goal = homeGoal(state)
    if (!s.dest || Math.hypot(s.dest.x - goal.x, s.dest.y - goal.y) > 0.5) {
      s.path = findPath(state.valley, s, goal)
      s.dest = goal
    }
    while (s.path.length > 1 && Math.hypot(s.path[0].x - s.x, s.path[0].y - s.y) < 1.2) s.path.shift()
    const next = s.path[0] ?? goal
    const { flock, valley } = state
    const gateX = (valley.gate.x0 + valley.gate.x1) / 2
    // He waits for a flock that has fallen behind (after a wolf, say), but walks on through the last stretch.
    const lag = Math.max(0, Math.hypot(flock.x - s.x, flock.y - s.y) - flock.spread)
    const nearGate = Math.hypot(gateX - s.x, valley.gate.y - s.y) < 12
    const pace = flock.out === 0 || nearGate ? 1 : Math.min(1, Math.max(0, (16 - lag) / 8))
    if (Math.hypot(goal.x - s.x, goal.y - s.y) > ARRIVE) steerBy(next.x, next.y, s.path.length <= 1 ? 0 : -10, HOME_WALK * pace)
  } else if (s.dest) {
    // Skip waypoints already reached; slow down only into the last one.
    while (s.path.length > 1 && Math.hypot(s.path[0].x - s.x, s.path[0].y - s.y) < 1.2) s.path.shift()
    const next = s.path[0] ?? s.dest
    const last = s.path.length <= 1
    steerBy(next.x, next.y, last ? 0 : -10)
    if (last && Math.hypot(s.dest.x - s.x, s.dest.y - s.y) < ARRIVE) {
      s.dest = null
      s.path = []
    }
  }
  // He breaks into a sprint quickly when he goes after a wolf.
  const k = Math.min(1, ((s.chase >= 0 ? 2 : 1) * SHEPHERD_ACCEL * dt) / SHEPHERD_SPEED)
  s.vx += (wantX - s.vx) * k
  s.vy += (wantY - s.vy) * k
  s.x += s.vx * dt
  s.y += s.vy * dt
  pushOut(state.valley, s, 0.6, false)
  if (Math.hypot(s.vx, s.vy) > 0.3) s.heading = Math.atan2(s.vy, s.vx)
}

export function finishDay(state: DayState, events: DayEvent[]): void {
  let home = 0
  let ranAway = 0
  let chased = 0
  let wool = 0
  let slippedIn = 0
  let milk = 0
  let villageWool = 0
  let ramHome = false
  let ramWool = 0
  const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
  for (const s of state.sheep) {
    const nearHome = !state.herd && s.state === 'out' && Math.hypot(s.x - gateX, s.y - state.valley.gate.y) < NIGHT_HOME_RADIUS
    if (s.state === 'penned' || nearHome) {
      home++
      wool += s.wool
      milk += s.milk
      if (s.village) villageWool += s.wool
      if (s.kind === 'ram') {
        ramHome = true
        ramWool = s.wool
      }
      if (nearHome) slippedIn++
    } else if (s.state === 'out' || s.strayed) ranAway++
    else chased++
  }
  const allHome = home === state.sheep.length
  const beforeDark = state.time < state.length
  const lambsHome = state.lambs.filter((l) => l.state === 'home' || (l.state === 'following' && Math.hypot(l.x - gateX, l.y - state.valley.gate.y) < NIGHT_HOME_RADIUS)).length
  const herbs = state.herbsPicked.filter(Boolean).length
  const cheese = cheeseFrom(milk, state.perks.dairy)
  const result: DayResult = { total: state.sheep.length, home, ranAway, chased, slippedIn, wool, allHome, stars: 0, milk, cheese, lambsHome, herbs, cabbageCost: Math.round(state.cabbage * CABBAGE_COST), ramHome, ramWool, goalMet: false, beforeDark, bonks: state.bonks, villageWool }
  if (state.level?.herd && state.herd) {
    // Herding: ★ the goal, ★★ at most one sheep lost, ★★★ everyone in within the par time.
    const level = state.level
    result.goalMet = goalMet(level, result)
    const lost = result.total - result.home
    result.stars = result.goalMet ? 1 + (lost <= 1 ? 1 : 0) + (lost === 0 && state.time <= level.herd!.par ? 1 : 0) : 0
  } else if (state.level) {
    const level = state.level
    result.goalMet = goalMet(level, result)
    const allIn = allHome && lambsHome === state.lambs.length
    result.stars = result.goalMet ? 1 + (allIn && beforeDark ? 1 : 0) + (allIn && beforeDark && wool >= level.bonusWool ? 1 : 0) : 0
  } else {
    result.goalMet = true
    result.stars = (beforeDark ? 1 : 0) + (ranAway + chased === 0 ? 1 : 0) + (wool >= state.recipe.woolTarget ? 1 : 0)
  }
  state.result = result
  events.push({ type: 'end' })
}

/** Milk the dairy needs per cheese, by its tier (0: no dairy yet). */
export const MILK_PER_CHEESE = [Infinity, 3, 2.5, 2] as const

export function cheeseFrom(milk: number, dairy: number): number {
  const per = MILK_PER_CHEESE[Math.max(0, Math.min(3, dairy))]
  return Number.isFinite(per) ? Math.floor(milk / per + 1e-6) : 0
}

/**
 * Whether the flock can still make it home before dark from where it is: 'ok', 'go' (the home call: time to set
 * off), or 'late' (even the moonlit grace will not cover the walk). Read from the live home trip (home.ts).
 */
export function homeward(state: DayState): 'ok' | 'go' | 'late' {
  if (state.flock.out === 0) return 'ok'
  const { travel, departAt } = state.home
  if (state.time + travel > state.length + NIGHT_GRACE) return 'late'
  if (state.time >= departAt - HOME_CALL_LEAD) return 'go'
  return 'ok'
}
