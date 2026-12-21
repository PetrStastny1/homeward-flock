import { ASSIST_RANGE, DOG_SCARE, HOME_CALL_LEAD, WOLF_BONK_REST, WOLF_FROM, WOLF_SPACING, WOODS, PRIZE_WOLF_AT, HERD_SECONDS, PEN, RESCUE_REACH, SHEPHERD_SCARE, WOLF_CATCH, WOLF_FLEE_SPEED, WOLF_LUNGE, WOLF_LUNGE_SPEED, WOLF_REST, WOLF_SPEED, WOLF_WARNING, WOLF_APPROACH_SPEED, WOLF_CLOSE } from './config.ts'
import type { DayEvent, DayState, Wolf } from './day.ts'
import { boltSheep } from './flock.ts'
import { returnToFlock, startPursuit } from './pursuit.ts'
import type { Vec } from './vec.ts'

/** Wolves never come out of the forest below this line: the pen side of the valley is open pasture. */
const DEN_LOWEST = PEN.y0 - 24
const DEN_AHEAD = 22

/**
 * The `rank`-th nearest forest edge to the flock (left, right or the top), so the wolves of one evening come
 * from different sides. The den is on the forest edge, where the eyes show for the warning.
 */
export function denFor(state: DayState, rank: number): Vec {
  const { flock } = state
  // A little ahead of the flock on its way home, so wolves cut across the route instead of trailing behind it.
  const y = Math.min(DEN_LOWEST, Math.max(WOODS.y0 + 5, flock.y + DEN_AHEAD))
  const x = Math.min(WOODS.x1 - 5, Math.max(WOODS.x0 + 5, flock.x))
  const edges = [
    { x: WOODS.x0, y },
    { x: WOODS.x1, y },
    { x, y: WOODS.y0 },
  ].sort((a, b) => Math.hypot(a.x - flock.x, a.y - flock.y) - Math.hypot(b.x - flock.x, b.y - flock.y))
  const pick = edges[rank % edges.length]
  if (rank === 0 || Math.hypot(pick.x - flock.x, pick.y - flock.y) <= DEN_REACH) return pick
  // v6: a far edge would send the shepherd on a long run (and a long walk back); come from the near edge instead,
  // a little to one side of the first wolf.
  const near = edges[0]
  const side = rank % 2 ? 1 : -1
  const along = 16 * side
  if (near.y === WOODS.y0) return { x: Math.min(WOODS.x1 - 5, Math.max(WOODS.x0 + 5, near.x + along)), y: near.y }
  return { x: near.x, y: Math.min(DEN_LOWEST, Math.max(WOODS.y0 + 5, near.y - along)) }
}

/** v6: farther than this from the flock, a wolf comes out at the near forest edge instead. */
const DEN_REACH = 45

/** Woodland edge point nearest the alpine meadow, where its early wolf comes out. */
function prizeDen(prize: Vec): Vec {
  const edges = [
    { x: WOODS.x0, y: prize.y },
    { x: WOODS.x1, y: prize.y },
    { x: prize.x, y: WOODS.y0 },
  ]
  return edges.reduce((a, b) => (Math.hypot(b.x - prize.x, b.y - prize.y) < Math.hypot(a.x - prize.x, a.y - prize.y) ? b : a))
}

/** Herding (Dec 2026): the eyes show for a shorter while, a wolf is on the flock in a few seconds. */
const HERD_WARNING = 3.5

function warningFor(state: DayState): number {
  return state.herd ? HERD_WARNING : WOLF_WARNING
}

function spawn(state: DayState, den: Vec, events: DayEvent[]): void {
  const wolf: Wolf = { id: state.wolves.length, x: den.x, y: den.y, vx: 0, vy: 0, heading: 0, state: 'warning', timer: warningFor(state), den, target: -1, hit: 0, bonked: false }
  state.wolves.push(wolf)
  events.push({ type: 'wolfWarn', wolf: wolf.id })
}

/**
 * v6: whether a new wolf attack may start now. Not once the home call has been given, nor in the few seconds
 * before it, nor while the Home button leads the flock in: the walk home is the player's to plan, and a wolf
 * chased off at the last moment must not cost the whole flock.
 */
export function wolvesMayStart(state: DayState): boolean {
  if (state.herd) return state.flock.out > 0
  return !state.home.called && !state.homing && state.time < state.home.departAt - HOME_CALL_LEAD - 2 && state.flock.out > 0
}

/** Day clock (seconds) at which the day's wolf `i` shows at the forest edge: spread through the middle of the day. */
export function wolfTime(state: DayState, i: number): number {
  const times = state.recipe.wolfTimes
  return state.length * (times ? times[i] : WOLF_FROM + i * WOLF_SPACING)
}

export function stepWolves(state: DayState, dt: number, events: DayEvent[]): void {
  const mayStart = wolvesMayStart(state)
  const count = state.recipe.wolfTimes?.length ?? state.recipe.wolves
  while (state.wolvesSpawned < count && state.time >= wolfTime(state, state.wolvesSpawned)) {
    // A wolf whose time comes after the home call stays in the wood: it is not owed later.
    if (mayStart) spawn(state, denFor(state, state.wolvesSpawned), events)
    state.wolvesSpawned++
  }
  // The alpine meadow's price: a flock grazing there draws a wolf from the near forest long before dusk.
  const prize = state.valley.patches.find((p) => p.prize)
  if (prize && mayStart && state.recipe.prizeWolf !== false && !state.prizeWolf && state.time >= state.length * PRIZE_WOLF_AT && Math.hypot(state.flock.x - prize.x, state.flock.y - prize.y) < prize.r + 12 && state.flock.out > 0) {
    state.prizeWolf = true
    spawn(state, prizeDen(prize), events)
  }
  const fenced = state.perks.wolfFence
  const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
  for (const wolf of state.wolves) {
    switch (wolf.state) {
      case 'warning':
        // Eyes at the forest edge, facing the flock: the 3–4 s the player gets to react.
        wolf.heading = Math.atan2(state.flock.y - wolf.y, state.flock.x - wolf.x)
        if (Math.hypot(wolf.x - state.shepherd.x, wolf.y - state.shepherd.y) < SHEPHERD_SCARE) {
          bonk(state, wolf, events)
          break
        }
        wolf.timer -= dt
        if (wolf.timer <= 0) {
          wolf.state = 'stalking'
          wolf.timer = 0
        }
        break
      case 'stalking': {
        wolf.timer -= dt
        if (wolf.timer <= 0 || state.sheep[wolf.target]?.state !== 'out') {
          wolf.target = pickPrey(state, wolf)
          wolf.timer = 2.5
        }
        const prey = state.sheep[wolf.target]
        if (!prey) {
          wolf.state = 'fleeing'
          break
        }
        const gap = Math.hypot(prey.x - wolf.x, prey.y - wolf.y)
        const lunge = gap < WOLF_LUNGE
        // Aim where the sheep will be, so a walking flock can be cut off, not just followed.
        const lead = Math.min(2.5, gap / WOLF_SPEED)
        // It trots in while far off (time for the player and the dog), then runs, then lunges.
        // Herding: no slow trot in; the short level has no time for it.
        const approach = state.herd ? WOLF_SPEED : WOLF_APPROACH_SPEED
        moveWolf(wolf, prey.x + prey.vx * lead, prey.y + prey.vy * lead, lunge ? WOLF_LUNGE_SPEED : gap > WOLF_CLOSE ? approach : WOLF_SPEED, dt)
        const shepherd = Math.hypot(wolf.x - state.shepherd.x, wolf.y - state.shepherd.y)
        const homeMeadow = fenced && Math.hypot(wolf.x - gateX, wolf.y - state.valley.gate.y) < state.perks.meadowRadius
        if (shepherd < SHEPHERD_SCARE) bonk(state, wolf, events)
        else if (homeMeadow) {
          wolf.state = 'fleeing'
          events.push({ type: 'wolfScared', wolf: wolf.id })
        } else if (Math.hypot(prey.x - wolf.x, prey.y - wolf.y) < WOLF_CATCH) {
          // Nobody is hurt: the wolf cuts the sheep off and drives it towards the forest, where it hides till dawn.
          boltSheep(prey, wolf.x, wolf.y, events)
          wolf.state = 'herding'
          wolf.timer = 0
          // Assist: a sheep grabbed right next to the shepherd, and he goes after the wolf without being told.
          const sh = state.shepherd
          if (state.assist && sh.chase < 0 && Math.hypot(prey.x - sh.x, prey.y - sh.y) <= ASSIST_RANGE) startPursuit(state, wolf.id, true, events)
        }
        break
      }
      case 'herding': {
        wolf.timer += dt
        const prey = state.sheep[wolf.target]
        if (prey.state !== 'bolting') {
          wolf.state = 'fleeing'
          break
        }
        // Trail behind the sheep, on the side away from the forest it is driven to.
        const bx = prey.bolt!.x - prey.x
        const by = prey.bolt!.y - prey.y
        const bd = Math.hypot(bx, by) || 1
        moveWolf(wolf, prey.x - (bx / bd) * 2, prey.y - (by / bd) * 2, WOLF_SPEED, dt)
        // A shepherd running after this very wolf goes for the wolf, not the sheep: the crook lands, then the sheep turns back.
        const toWolf = Math.hypot(wolf.x - state.shepherd.x, wolf.y - state.shepherd.y)
        const shepherdReach = state.shepherd.chase === wolf.id ? toWolf : Math.min(Math.hypot(prey.x - state.shepherd.x, prey.y - state.shepherd.y), toWolf)
        const dogReach = Math.min(...state.dogs.map((d) => Math.hypot(wolf.x - d.x, wolf.y - d.y)))
        if (wolf.timer > HERD_SECONDS) {
          // Too late: the sheep runs on into the dark wood and the wolf slinks off.
          wolf.state = 'fleeing'
        } else if (shepherdReach < RESCUE_REACH || dogReach < DOG_SCARE) {
          // Saved: the wolf gives up and the sheep turns back to the flock.
          prey.state = 'out'
          prey.bolt = null
          prey.following = true
          events.push({ type: 'rescued', sheep: prey.id })
          if (shepherdReach < RESCUE_REACH && toWolf < RESCUE_REACH) bonk(state, wolf, events)
          else {
            wolf.state = 'fleeing'
            events.push({ type: 'wolfScared', wolf: wolf.id })
          }
        }
        break
      }
      case 'fleeing': {
        if (wolf.hit > 0) {
          // Hit by the crook: a moment dazed on the spot, then a dash straight away from the shepherd.
          wolf.hit = Math.max(0, wolf.hit - dt)
          if (wolf.hit > HIT_DASH) break
          const ax = wolf.x - state.shepherd.x
          const ay = wolf.y - state.shepherd.y
          const ad = Math.hypot(ax, ay) || 1
          moveWolf(wolf, wolf.x + (ax / ad) * 5, wolf.y + (ay / ad) * 5, WOLF_FLEE_SPEED * 1.4, dt)
          break
        }
        // Into the trees, a few metres past the edge it came from.
        const hide = hideout(wolf.den)
        moveWolf(wolf, hide.x, hide.y, WOLF_FLEE_SPEED, dt)
        if (Math.hypot(hide.x - wolf.x, hide.y - wolf.y) < 1.5) {
          wolf.state = 'waiting'
          wolf.timer = wolf.bonked ? WOLF_BONK_REST : WOLF_REST
          wolf.bonked = false
        }
        break
      }
      case 'waiting':
        wolf.timer -= dt
        if (wolf.timer <= 0 && mayStart) {
          wolf.den = denFor(state, wolf.id)
          wolf.x = wolf.den.x
          wolf.y = wolf.den.y
          wolf.state = 'warning'
          wolf.timer = warningFor(state)
          events.push({ type: 'wolfWarn', wolf: wolf.id })
        }
        break
    }
  }
}

/**
 * Seconds until this wolf reaches the flock, if nobody stops it: what is left of the warning plus the trot and
 * the run in. Infinity for a wolf that is not coming. Drives the countdown ring on the HUD's wolf arrow.
 */
export function wolfEta(state: DayState, wolf: Wolf): number {
  if (wolf.state !== 'warning' && wolf.state !== 'stalking') return Infinity
  const gap = Math.max(0, Math.hypot(wolf.x - state.flock.x, wolf.y - state.flock.y) - state.flock.spread)
  const run = Math.max(0, gap - WOLF_CLOSE) / WOLF_APPROACH_SPEED + Math.min(gap, WOLF_CLOSE) / WOLF_SPEED
  return (wolf.state === 'warning' ? Math.max(0, wolf.timer) : 0) + run
}

/** The crook lands: the shepherd swings, the wolf yelps, is knocked back and runs for the forest. */
function bonk(state: DayState, wolf: Wolf, events: DayEvent[]): void {
  const sh = state.shepherd
  sh.swing = SWING_SECONDS
  sh.heading = Math.atan2(wolf.y - sh.y, wolf.x - sh.x)
  wolf.state = 'fleeing'
  // The pursuit is over: he walks back to his sheep (decision log, v5).
  if (sh.chase === wolf.id) returnToFlock(state)
  wolf.hit = HIT_SECONDS
  // A wolf that got the crook stays away a good while (in 'waiting' after it reaches the wood).
  wolf.bonked = true
  state.bonks++
  events.push({ type: 'bonk', wolf: wolf.id }, { type: 'wolfScared', wolf: wolf.id })
}

const SWING_SECONDS = 0.55
/** The wolf stands dazed for the first part of the hit (while the crook comes down), then dashes off. */
const HIT_SECONDS = 0.7
const HIT_DASH = 0.45

function hideout(den: Vec): Vec {
  if (den.x < WOODS.x0 + 3) return { x: den.x - 9, y: den.y }
  if (den.x > WOODS.x1 - 3) return { x: den.x + 9, y: den.y }
  return { x: den.x, y: den.y - 9 }
}

/** The nearest sheep, favouring those on the outside of the flock and away from the shepherd's lantern. */
function pickPrey(state: DayState, wolf: Wolf): number {
  let best = -1
  let bestScore = Infinity
  for (const s of state.sheep) {
    // v1: the ram is too big for a lone wolf: it goes for the ewes (a fair day hangs on the ram).
    if (s.state !== 'out' || s.kind === 'ram') continue
    const score = Math.hypot(s.x - wolf.x, s.y - wolf.y) - 0.8 * Math.hypot(s.x - state.flock.x, s.y - state.flock.y) - 0.4 * Math.min(20, Math.hypot(s.x - state.shepherd.x, s.y - state.shepherd.y))
    if (score < bestScore) {
      bestScore = score
      best = s.id
    }
  }
  return best
}

function moveWolf(wolf: Wolf, goalX: number, goalY: number, speed: number, dt: number): void {
  const dx = goalX - wolf.x
  const dy = goalY - wolf.y
  const d = Math.hypot(dx, dy)
  if (d < 1e-6) return
  wolf.vx = (dx / d) * speed
  wolf.vy = (dy / d) * speed
  wolf.x += wolf.vx * dt
  wolf.y += wolf.vy * dt
  wolf.heading = Math.atan2(wolf.vy, wolf.vx)
}
