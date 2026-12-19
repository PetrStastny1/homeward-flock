import { DUSK_AT, FOREST_MARGIN, HOME_MEADOW_RADIUS, PEN, SHEPHERD_SCARE, WOLF_CATCH, WOLF_FLEE_SPEED, WOLF_LUNGE, WOLF_LUNGE_SPEED, WOLF_REST, WOLF_SPEED, WOLF_STAGGER, WOLF_WARNING } from './config.ts'
import type { DayEvent, DayState, Wolf } from './day.ts'
import { boltSheep } from './flock.ts'
import type { Vec } from './vec.ts'

/** Wolves never come out of the forest below this line: the pen side of the valley is open pasture. */
const DEN_LOWEST = PEN.y0 - 24

/**
 * The `rank`-th nearest forest edge to the flock (left, right or the top), so the wolves of one evening come
 * from different sides. The den is on the forest edge, where the eyes show for the warning.
 */
export function denFor(state: DayState, rank: number): Vec {
  const { flock, valley } = state
  const y = Math.min(DEN_LOWEST, Math.max(FOREST_MARGIN + 4, flock.y))
  const x = Math.min(valley.width - FOREST_MARGIN - 4, Math.max(FOREST_MARGIN + 4, flock.x))
  const edges = [
    { x: FOREST_MARGIN - 1, y },
    { x: valley.width - FOREST_MARGIN + 1, y },
    { x, y: FOREST_MARGIN - 1 },
  ].sort((a, b) => Math.hypot(a.x - flock.x, a.y - flock.y) - Math.hypot(b.x - flock.x, b.y - flock.y))
  return edges[rank % edges.length]
}

export function stepWolves(state: DayState, dt: number, events: DayEvent[]): void {
  const duskAt = state.length * DUSK_AT
  while (state.wolvesSpawned < state.recipe.wolves && state.time >= duskAt + state.wolvesSpawned * WOLF_STAGGER) {
    const den = denFor(state, state.wolvesSpawned)
    const wolf: Wolf = { id: state.wolvesSpawned, x: den.x, y: den.y, vx: 0, vy: 0, heading: 0, state: 'warning', timer: WOLF_WARNING, den, target: -1 }
    state.wolves.push(wolf)
    state.wolvesSpawned++
    events.push({ type: 'wolfWarn', wolf: wolf.id })
  }
  const fenced = state.upgrades.includes('fence')
  const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
  for (const wolf of state.wolves) {
    switch (wolf.state) {
      case 'warning':
        // Eyes at the forest edge, facing the flock: the 3–4 s the player gets to react.
        wolf.heading = Math.atan2(state.flock.y - wolf.y, state.flock.x - wolf.x)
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
        const lunge = Math.hypot(prey.x - wolf.x, prey.y - wolf.y) < WOLF_LUNGE
        moveWolf(wolf, prey.x, prey.y, lunge ? WOLF_LUNGE_SPEED : WOLF_SPEED, dt)
        const shepherd = Math.hypot(wolf.x - state.shepherd.x, wolf.y - state.shepherd.y)
        const homeMeadow = fenced && Math.hypot(wolf.x - gateX, wolf.y - state.valley.gate.y) < HOME_MEADOW_RADIUS
        if (shepherd < SHEPHERD_SCARE || homeMeadow) {
          wolf.state = 'fleeing'
          events.push({ type: 'wolfScared', wolf: wolf.id })
        } else if (Math.hypot(prey.x - wolf.x, prey.y - wolf.y) < WOLF_CATCH) {
          // Nobody is hurt: the sheep bolts into the forest and the wolf, satisfied with the chase, goes back.
          boltSheep(state, prey, wolf.x, wolf.y, events)
          wolf.state = 'fleeing'
        }
        break
      }
      case 'fleeing':
        moveWolf(wolf, wolf.den.x, wolf.den.y, WOLF_FLEE_SPEED, dt)
        if (Math.hypot(wolf.den.x - wolf.x, wolf.den.y - wolf.y) < 1.5) {
          wolf.state = 'waiting'
          wolf.timer = WOLF_REST
        }
        break
      case 'waiting':
        wolf.timer -= dt
        if (wolf.timer <= 0 && state.time < state.length - WOLF_WARNING) {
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

/** The nearest sheep, favouring those on the outside of the flock. */
function pickPrey(state: DayState, wolf: Wolf): number {
  let best = -1
  let bestScore = Infinity
  for (const s of state.sheep) {
    if (s.state !== 'out') continue
    const score = Math.hypot(s.x - wolf.x, s.y - wolf.y) - 0.8 * Math.hypot(s.x - state.flock.x, s.y - state.flock.y)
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
