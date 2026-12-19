import { DOG_SCARE, DUSK_AT, FOREST_MARGIN, PRIZE_WOLF_AT, HERD_SECONDS, HOME_MEADOW_RADIUS, PEN, RESCUE_REACH, SHEPHERD_SCARE, WOLF_CATCH, WOLF_FLEE_SPEED, WOLF_LUNGE, WOLF_LUNGE_SPEED, WOLF_REST, WOLF_SPEED, WOLF_STAGGER, WOLF_WARNING } from './config.ts'
import type { DayEvent, DayState, Wolf } from './day.ts'
import { boltSheep } from './flock.ts'
import type { Vec } from './vec.ts'

/** Wolves never come out of the forest below this line: the pen side of the valley is open pasture. */
const DEN_LOWEST = PEN.y0 - 24
const DEN_AHEAD = 22

/**
 * The `rank`-th nearest forest edge to the flock (left, right or the top), so the wolves of one evening come
 * from different sides. The den is on the forest edge, where the eyes show for the warning.
 */
export function denFor(state: DayState, rank: number): Vec {
  const { flock, valley } = state
  // A little ahead of the flock on its way home, so wolves cut across the route instead of trailing behind it.
  const y = Math.min(DEN_LOWEST, Math.max(FOREST_MARGIN + 4, flock.y + DEN_AHEAD))
  const x = Math.min(valley.width - FOREST_MARGIN - 4, Math.max(FOREST_MARGIN + 4, flock.x))
  const edges = [
    { x: FOREST_MARGIN - 1, y },
    { x: valley.width - FOREST_MARGIN + 1, y },
    { x, y: FOREST_MARGIN - 1 },
  ].sort((a, b) => Math.hypot(a.x - flock.x, a.y - flock.y) - Math.hypot(b.x - flock.x, b.y - flock.y))
  return edges[rank % edges.length]
}

/** Forest edge point nearest the alpine meadow, where its early wolf comes out. */
function prizeDen(state: DayState, prize: Vec): Vec {
  const { valley } = state
  const edges = [
    { x: FOREST_MARGIN - 1, y: prize.y },
    { x: valley.width - FOREST_MARGIN + 1, y: prize.y },
    { x: prize.x, y: FOREST_MARGIN - 1 },
  ]
  return edges.reduce((a, b) => (Math.hypot(b.x - prize.x, b.y - prize.y) < Math.hypot(a.x - prize.x, a.y - prize.y) ? b : a))
}

function spawn(state: DayState, den: Vec, events: DayEvent[]): void {
  const wolf: Wolf = { id: state.wolves.length, x: den.x, y: den.y, vx: 0, vy: 0, heading: 0, state: 'warning', timer: WOLF_WARNING, den, target: -1, hit: 0 }
  state.wolves.push(wolf)
  events.push({ type: 'wolfWarn', wolf: wolf.id })
}

export function stepWolves(state: DayState, dt: number, events: DayEvent[]): void {
  const duskAt = state.length * DUSK_AT
  while (state.wolvesSpawned < state.recipe.wolves && state.time >= duskAt + state.wolvesSpawned * WOLF_STAGGER) {
    spawn(state, denFor(state, state.wolvesSpawned), events)
    state.wolvesSpawned++
  }
  // The alpine meadow's price: a flock grazing there draws a wolf from the near forest long before dusk.
  const prize = state.valley.patches.find((p) => p.prize)
  if (prize && !state.prizeWolf && state.time >= state.length * PRIZE_WOLF_AT && Math.hypot(state.flock.x - prize.x, state.flock.y - prize.y) < prize.r + 12 && state.flock.out > 0) {
    state.prizeWolf = true
    spawn(state, prizeDen(state, prize), events)
  }
  const fenced = state.upgrades.includes('fence')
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
        moveWolf(wolf, prey.x + prey.vx * lead, prey.y + prey.vy * lead, lunge ? WOLF_LUNGE_SPEED : WOLF_SPEED, dt)
        const shepherd = Math.hypot(wolf.x - state.shepherd.x, wolf.y - state.shepherd.y)
        const homeMeadow = fenced && Math.hypot(wolf.x - gateX, wolf.y - state.valley.gate.y) < HOME_MEADOW_RADIUS
        if (shepherd < SHEPHERD_SCARE) bonk(state, wolf, events)
        else if (homeMeadow) {
          wolf.state = 'fleeing'
          events.push({ type: 'wolfScared', wolf: wolf.id })
        } else if (Math.hypot(prey.x - wolf.x, prey.y - wolf.y) < WOLF_CATCH) {
          // Nobody is hurt: the wolf cuts the sheep off and drives it towards the forest, where it hides till dawn.
          boltSheep(state, prey, wolf.x, wolf.y, events)
          wolf.state = 'herding'
          wolf.timer = 0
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
        const shepherdReach = Math.min(Math.hypot(prey.x - state.shepherd.x, prey.y - state.shepherd.y), Math.hypot(wolf.x - state.shepherd.x, wolf.y - state.shepherd.y))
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
          if (shepherdReach < RESCUE_REACH && Math.hypot(wolf.x - state.shepherd.x, wolf.y - state.shepherd.y) < RESCUE_REACH) bonk(state, wolf, events)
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
        const hide = hideout(state, wolf.den)
        moveWolf(wolf, hide.x, hide.y, WOLF_FLEE_SPEED, dt)
        if (Math.hypot(hide.x - wolf.x, hide.y - wolf.y) < 1.5) {
          wolf.state = 'waiting'
          wolf.timer = WOLF_REST
        }
        break
      }
      case 'waiting':
        wolf.timer -= dt
        if (wolf.timer <= 0) {
          wolf.den = denFor(state, wolf.id)
          wolf.x = wolf.den.x
          wolf.y = wolf.den.y
          wolf.state = 'warning'
          wolf.timer = WOLF_WARNING
          events.push({ type: 'wolfWarn', wolf: wolf.id })
        }
        break
    }
  }
}

/** The crook lands: the shepherd swings, the wolf yelps, is knocked back and runs for the forest. */
function bonk(state: DayState, wolf: Wolf, events: DayEvent[]): void {
  const sh = state.shepherd
  sh.swing = SWING_SECONDS
  sh.heading = Math.atan2(wolf.y - sh.y, wolf.x - sh.x)
  if (sh.chase === wolf.id) {
    sh.chase = -1
    sh.dest = null
    sh.path = []
  }
  wolf.state = 'fleeing'
  wolf.hit = HIT_SECONDS
  events.push({ type: 'bonk', wolf: wolf.id }, { type: 'wolfScared', wolf: wolf.id })
}

const SWING_SECONDS = 0.55
/** The wolf stands dazed for the first part of the hit (while the crook comes down), then dashes off. */
const HIT_SECONDS = 0.7
const HIT_DASH = 0.45

function hideout(state: DayState, den: Vec): Vec {
  if (den.x < FOREST_MARGIN + 2) return { x: den.x - 9, y: den.y }
  if (den.x > state.valley.width - FOREST_MARGIN - 2) return { x: den.x + 9, y: den.y }
  return { x: den.x, y: den.y - 9 }
}

/** The nearest sheep, favouring those on the outside of the flock and away from the shepherd's lantern. */
function pickPrey(state: DayState, wolf: Wolf): number {
  let best = -1
  let bestScore = Infinity
  for (const s of state.sheep) {
    if (s.state !== 'out') continue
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
