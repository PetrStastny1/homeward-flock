import { DAY_SECONDS, DUSK_AT, GOLDEN_AT, GRASS_REGROW, NIGHT_GRACE, NIGHT_HOME_RADIUS, PEN, SHEPHERD_ACCEL, SHEPHERD_SPEED, SHEPHERD_SPRINT, STEP, WHISTLE_COOLDOWN, WHISTLE_SECONDS, recipeForDay, type DayRecipe, type UpgradeId } from './config.ts'
import { stepDogs } from './dog.ts'
import { flockCentre, stepSheep } from './flock.ts'
import { seeded, type Rng } from './rng.ts'
import { findPath } from './path.ts'
import { createValley, pushOut, type Valley } from './valley.ts'
import type { Vec } from './vec.ts'
import { stepWolves } from './wolves.ts'

export type SheepKind = 'leader' | 'follower' | 'straggler'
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
  /** Wolf id he walks after (a tap on a wolf), or -1. */
  chase: number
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
}

export interface DayInput {
  /** World point the finger or mouse holds: the shepherd walks toward it. */
  target: Vec | null
  /** Keyboard direction (unit or zero). Wins over the target. */
  dir: Vec | null
  whistle: boolean
  /** Send the dog to this point (kept for tests and tools; the touch controls leave the dog to itself). */
  sendDog: Vec | null
  /** A tap on the ground: the shepherd walks there round rocks and fences. A tap on himself stops him. */
  goto?: Vec | null
  /** A tap on a wolf: the shepherd goes after it and gives it the crook. */
  chase?: number | null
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
  | { type: 'wolfWarn'; wolf: number }
  | { type: 'wolfScared'; wolf: number }
  /** The shepherd's crook hits a wolf: it yelps and runs for the forest. */
  | { type: 'bonk'; wolf: number }
  | { type: 'bolt'; sheep: number }
  | { type: 'rescued'; sheep: number }
  | { type: 'penned'; sheep: number }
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
}

export interface DayOptions {
  day: number
  seed: number
  upgrades?: readonly UpgradeId[]
  /** Overrides the day's flock size (performance checks with 40 sheep). */
  sheep?: number
}

export function createDay(options: DayOptions): DayState {
  const recipe = recipeForDay(options.day)
  const upgrades = options.upgrades ?? []
  const rand = seeded(options.seed)
  const valley = createValley(recipe, options.seed, upgrades.includes('fence'))
  const count = options.sheep ?? recipe.sheep
  const gateX = (valley.gate.x0 + valley.gate.x1) / 2
  const sheep: Sheep[] = []
  for (let i = 0; i < count; i++) {
    // Morning: the flock waits in a loose bunch just outside the gate.
    const angle = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * (3 + count * 0.18)
    const kind: SheepKind = i === 0 ? 'leader' : i % 6 === 3 ? 'straggler' : 'follower'
    sheep.push({
      id: i,
      x: gateX + Math.cos(angle) * r,
      y: PEN.y0 - 12 + Math.sin(angle) * r * 0.6,
      vx: 0,
      vy: 0,
      heading: -Math.PI / 2 + (rand() - 0.5),
      kind,
      greed: kind === 'straggler' ? 0.85 + rand() * 0.15 : kind === 'leader' ? 0.5 : 0.15 + rand() * 0.3,
      wool: 0,
      state: 'out',
      wentOut: false,
      grazing: false,
      following: false,
      wander: rand() * Math.PI * 2,
      bolt: null,
    })
  }
  const dogCount = upgrades.includes('dog2') ? 2 : 1
  const dogs: Dog[] = []
  for (let i = 0; i < dogCount; i++) {
    dogs.push({ x: gateX + (i === 0 ? -6 : 6), y: PEN.y0 - 5, vx: 0, vy: 0, heading: -Math.PI / 2, job: 'heel', target: -1, command: null, commandUntil: 0, barkCooldown: 0 })
  }
  const state: DayState = {
    day: options.day,
    seed: options.seed,
    recipe,
    upgrades,
    valley,
    length: DAY_SECONDS,
    time: 0,
    started: false,
    accumulator: 0,
    shepherd: { x: gateX, y: PEN.y0 - 4, vx: 0, vy: 0, heading: -Math.PI / 2, dest: null, path: [], chase: -1, swing: 0, repath: 0 },
    sheep,
    dogs,
    wolves: [],
    wolvesSpawned: 0,
    prizeWolf: false,
    whistle: { active: 0, cooldown: 0 },
    flock: { x: gateX, y: PEN.y0 - 12, spread: 4, out: count },
    rand,
    result: null,
    homeFor: 0,
    golden: false,
    dusk: false,
    night: false,
  }
  state.flock = flockCentre(state)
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
    if (!input.target && !(input.dir && (input.dir.x || input.dir.y)) && !input.sendDog && !input.whistle && !input.goto && input.chase == null) return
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

  moveShepherd(state, input, dt)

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
  regrow(state)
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
  // Sunset is not the end: a short moonlit walk home, with the wolves still about.
  if (state.homeFor >= 1.2 || state.time >= state.length + NIGHT_GRACE) finishDay(state, events)
}

/** Steps between grass regrowth passes (twice a second is plenty, and keeps the loop cheap). */
const REGROW_EVERY = 30

/** Grazed tiles slowly grow back, so a meadow left alone for a while is worth coming back to. */
function regrow(state: DayState): void {
  if (Math.round(state.time / STEP) % REGROW_EVERY !== 0) return
  const grass = state.valley.grass
  const add = GRASS_REGROW * STEP * REGROW_EVERY
  for (let i = 0; i < grass.length; i++) if (grass[i] < 1) grass[i] = Math.min(1, grass[i] + add)
}

/** Speed factor when the shepherd runs at a wolf he was sent after: a sprint. */
const CHASE_RUN = SHEPHERD_SPRINT
/** Distance at which a tapped destination counts as reached. */
const ARRIVE = 0.4

function moveShepherd(state: DayState, input: DayInput, dt: number): void {
  const s = state.shepherd
  s.swing = Math.max(0, s.swing - dt)
  if (input.goto) {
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
  if (input.chase != null) {
    const wolf = state.wolves[input.chase]
    if (wolf && wolf.state !== 'waiting') {
      s.chase = wolf.id
      s.repath = 0
    }
  }
  let wantX = 0
  let wantY = 0
  const steerBy = (gx: number, gy: number, slow: number, run = 1) => {
    const dx = gx - s.x
    const dy = gy - s.y
    const d = Math.hypot(dx, dy)
    const speed = SHEPHERD_SPEED * run * Math.min(1, Math.max(0, (d - slow) / 3.5))
    if (d > 0.01) {
      wantX = (dx / d) * speed
      wantY = (dy / d) * speed
    }
  }
  if (input.dir && (input.dir.x || input.dir.y)) {
    const len = Math.hypot(input.dir.x, input.dir.y)
    wantX = (input.dir.x / len) * SHEPHERD_SPEED
    wantY = (input.dir.y / len) * SHEPHERD_SPEED
    s.dest = null
    s.path = []
    s.chase = -1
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
  } else if (s.chase >= 0) {
    const wolf = state.wolves[s.chase]
    if (!wolf || (wolf.state !== 'stalking' && wolf.state !== 'herding' && wolf.state !== 'warning')) {
      s.chase = -1
      s.dest = null
      s.path = []
    } else {
      s.repath -= dt
      if (s.repath <= 0 || !s.path.length) {
        s.repath = 0.4
        s.path = findPath(state.valley, s, wolf)
      }
      s.dest = { x: wolf.x, y: wolf.y }
      const next = s.path[0] ?? wolf
      // He runs at a wolf, a little faster than he walks.
      steerBy(next.x, next.y, 0, CHASE_RUN)
      if (s.path.length && Math.hypot(next.x - s.x, next.y - s.y) < 1.2) s.path.shift()
    }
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
  const k = Math.min(1, (SHEPHERD_ACCEL * dt) / SHEPHERD_SPEED)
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
  const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
  for (const s of state.sheep) {
    const nearHome = s.state === 'out' && Math.hypot(s.x - gateX, s.y - state.valley.gate.y) < NIGHT_HOME_RADIUS
    if (s.state === 'penned' || nearHome) {
      home++
      wool += s.wool
      if (nearHome) slippedIn++
    } else if (s.state === 'out') ranAway++
    else chased++
  }
  const allHome = home === state.sheep.length
  const beforeDark = state.time < state.length
  const stars = (beforeDark ? 1 : 0) + (ranAway + chased === 0 ? 1 : 0) + (wool >= state.recipe.woolTarget ? 1 : 0)
  state.result = { total: state.sheep.length, home, ranAway, chased, slippedIn, wool, allHome, stars }
  events.push({ type: 'end' })
}

/** Flock pace on the way home, metres per second, with stops and the squeeze through the gate. */
const HOMEWARD_PACE = 4
const HOMEWARD_SLACK = 8

/**
 * Whether the flock can still make it home before dark from where it is: 'ok', 'go' (time to set off now),
 * or 'late'. Drives the lantern marker, so leaving too late is the player's call, never a surprise.
 */
export function homeward(state: DayState): 'ok' | 'go' | 'late' {
  const { flock, valley } = state
  if (flock.out === 0) return 'ok'
  const gateX = (valley.gate.x0 + valley.gate.x1) / 2
  const need = Math.hypot(flock.x - gateX, flock.y - valley.gate.y) / HOMEWARD_PACE
  // 'go' aims at sunset; only missing the moonlit grace as well counts as 'late'.
  const toSunset = state.length - state.time
  if (toSunset + NIGHT_GRACE < need) return 'late'
  if (toSunset < need + HOMEWARD_SLACK) return 'go'
  return 'ok'
}
