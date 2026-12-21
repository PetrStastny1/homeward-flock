import {
  DOG_FEAR,
  FOG_STRAGGLER_LEASH,
  MILK_RATE,
  RAM_WOOL_BOOST,
  TRAVEL_BOOST,
  HOME_HERD_BOOST,
  WOODS,
  GRAZE_MIN,
  HERD_SPEED,
  PEN,
  SHEEP_ACCEL,
  SHEEP_FLEE,
  SHEEP_FOLLOW_FROM,
  SHEEP_LEASH,
  SHEEP_PERSONAL,
  SHEEP_RADIUS,
  SHEEP_WALK,
  STRAGGLER_LEASH,
  WOLF_FEAR,
  WOOL_CAP,
  WOOL_CAP_PRIZE,
  SHEEP_TRAIL,
  SHEEP_YIELD,
  HERD_COHESION,
  HERD_DRIVE,
  HERD_PRESSURE,
} from './config.ts'
import type { DayEvent, DayState, Sheep } from './day.ts'
import { KIND, grassAt, pushOut, streamAt, tileIndex } from './valley.ts'

const SEPARATION = 2.4
const NEIGHBOUR = 9
/** Directions sampled for better grass, as unit vectors; rotated per sheep by its wander angle. */
const PROBES = Array.from({ length: 8 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 4), y: Math.sin((i * Math.PI) / 4) }))

/**
 * Robust flock centre: the mean of the sheep out on the pasture, then the mean of those within 1.6× the median
 * distance, so one straggler does not drag the centre (the dog judges strays against it).
 */
export function flockCentre(state: DayState): DayState['flock'] {
  const out = state.sheep.filter((s) => s.state === 'out')
  if (out.length === 0) return { x: state.valley.home.x, y: state.valley.home.y, spread: 0, out: 0 }
  let mx = 0
  let my = 0
  for (const s of out) {
    mx += s.x
    my += s.y
  }
  mx /= out.length
  my /= out.length
  const d = out.map((s) => Math.hypot(s.x - mx, s.y - my)).sort((a, b) => a - b)
  const median = d[Math.floor(d.length / 2)]
  let cx = 0
  let cy = 0
  let n = 0
  for (const s of out) {
    if (Math.hypot(s.x - mx, s.y - my) <= median * 1.6 + 0.5) {
      cx += s.x
      cy += s.y
      n++
    }
  }
  cx /= n
  cy /= n
  const spread = out.map((s) => Math.hypot(s.x - cx, s.y - cy)).sort((a, b) => a - b)[Math.floor(out.length / 2)]
  return { x: cx, y: cy, spread, out: out.length }
}

function insidePen(x: number, y: number): boolean {
  return x > PEN.x0 && x < PEN.x1 && y > PEN.y0 && y < PEN.y1
}

/** Nearest point in the forest, where a bolting sheep hides until morning. */
function forestRefuge(s: Sheep, fromX: number, fromY: number): { x: number; y: number } {
  const awayX = s.x - fromX
  const awayY = s.y - fromY
  const options = [
    { x: WOODS.x0 - 3, y: s.y },
    { x: WOODS.x1 + 3, y: s.y },
    { x: s.x, y: WOODS.y0 - 3 },
  ]
  let best = options[0]
  let bestScore = Infinity
  for (const o of options) {
    // Prefer the near forest that lies away from the wolf.
    const dx = o.x - s.x
    const dy = o.y - s.y
    const towardWolf = -(dx * awayX + dy * awayY) > 0 ? 40 : 0
    const score = Math.hypot(dx, dy) + towardWolf
    if (score < bestScore) {
      bestScore = score
      best = o
    }
  }
  return best
}

export function boltSheep(s: Sheep, fromX: number, fromY: number, events: DayEvent[]): void {
  s.state = 'bolting'
  s.grazing = false
  s.bolt = forestRefuge(s, fromX, fromY)
  events.push({ type: 'bolt', sheep: s.id })
}

export function stepSheep(state: DayState, dt: number, events: DayEvent[]): void {
  const { shepherd, valley, sheep } = state
  // The Home button keeps the flock tight and moving like the whistle does, and a little quicker (HOME_HERD_BOOST).
  // v6: while the shepherd runs after a wolf the flock stays where it is (the dog minds it) instead of trailing
  // after him to the forest; he walks back to it, or picks the walk home up again, afterwards.
  const minding = shepherd.chase < 0
  const homing = state.homing && minding
  // v1: on a long walk (TRAVEL_FROM) the flock closes up behind the shepherd and keeps his pace.
  const travel = state.travel && minding
  const regroup = (state.whistle.active > 0 && minding) || homing || travel
  const { eat: eatRate, wool: woolRate } = state.rates
  const gateX = (valley.gate.x0 + valley.gate.x1) / 2
  const gateY = valley.gate.y
  const shepherdHome = insidePen(shepherd.x, shepherd.y)
  const anyPenned = sheep.some((o) => o.state === 'penned')
  const leader = sheep.find((o) => o.kind === 'leader' && o.state === 'out')
  const shepherdSide = (shepherdHome ? gateY : shepherd.y) < streamAt(shepherdHome ? gateX : shepherd.x)
  // Walking, he is followed from a few metres behind; standing, the flock comes up to him as before.
  const walkSpeed = Math.hypot(shepherd.vx, shepherd.vy)
  const walkX = walkSpeed > 0.8 ? shepherd.vx / walkSpeed : 0
  const walkY = walkSpeed > 0.8 ? shepherd.vy / walkSpeed : 0
  // In fog or on a regroup (whistle, Home, a long walk) they stay closer behind, so nobody is lost.
  const trail = Math.min(1, walkSpeed / 3) * SHEEP_TRAIL * (regroup || state.fog > 0.3 ? 0.4 : 1)
  for (const s of sheep) {
    if (s.state === 'gone') continue
    if (s.state === 'bolting') {
      const dx = s.bolt!.x - s.x
      const dy = s.bolt!.y - s.y
      const d = Math.hypot(dx, dy)
      if (d < 1.5) {
        s.state = 'gone'
        continue
      }
      s.vx = (dx / d) * HERD_SPEED
      s.vy = (dy / d) * HERD_SPEED
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.heading = Math.atan2(s.vy, s.vx)
      continue
    }

    let wantX = 0
    let wantY = 0
    let sepX = 0
    let sepY = 0
    let cohX = 0
    let cohY = 0
    let aliX = 0
    let aliY = 0
    let n = 0
    // O(n²) over at most 40 sheep is 1 600 cheap pairs a step; a spatial grid would cost more than it saves.
    for (const o of sheep) {
      if (o === s || o.state === 'gone' || o.state === 'bolting') continue
      const dx = s.x - o.x
      const dy = s.y - o.y
      const d2 = dx * dx + dy * dy
      if (d2 < SEPARATION * SEPARATION && d2 > 1e-8) {
        const d = Math.sqrt(d2)
        const push = (SEPARATION - d) / SEPARATION
        sepX += (dx / d) * push
        sepY += (dy / d) * push
      }
      if (d2 < NEIGHBOUR * NEIGHBOUR && o.state === s.state) {
        cohX += o.x
        cohY += o.y
        aliX += o.vx
        aliY += o.vy
        n++
      }
    }

    if (s.state === 'penned') {
      // Home: mill about inside, away from the open gate.
      const tx = valley.home.x + Math.cos(s.wander) * 7
      const ty = valley.home.y + 2 + Math.sin(s.wander) * 3
      s.wander += (state.rand() - 0.5) * dt * 2
      wantX = (tx - s.x) * 0.3 + sepX * 4
      wantY = (ty - s.y) * 0.3 + sepY * 4
      integrate(s, wantX, wantY, SHEEP_WALK * 0.5, dt)
      pushOut(valley, s, SHEEP_RADIUS, false)
      s.x = Math.min(PEN.x1 - 0.8, Math.max(PEN.x0 + 0.8, s.x))
      s.y = Math.min(PEN.y1 - 0.8, Math.max(PEN.y0 + 0.8, s.y))
      continue
    }

    // Fear first: a dog nearby pushes, a stalking wolf makes it run.
    let fleeX = 0
    let fleeY = 0
    let threat = false
    for (const dog of state.dogs) {
      const dx = s.x - dog.x
      const dy = s.y - dog.y
      const d = Math.hypot(dx, dy)
      if (d < DOG_FEAR && d > 1e-6) {
        const k = (1 - d / DOG_FEAR) * 6
        fleeX += (dx / d) * k
        fleeY += (dy / d) * k
      }
    }
    for (const wolf of state.wolves) {
      if (wolf.state !== 'stalking') continue
      const dx = s.x - wolf.x
      const dy = s.y - wolf.y
      const d = Math.hypot(dx, dy)
      if (d < WOLF_FEAR && d > 1e-6) {
        const k = (1 - d / WOLF_FEAR) * 9
        fleeX += (dx / d) * k
        fleeY += (dy / d) * k
        threat = true
      }
    }

    if (state.herd) {
      herdSheep(state, s, { sepX, sepY, cohX, cohY, aliX, aliY, n, fleeX, fleeY, threat }, dt, events)
      continue
    }

    // The shepherd: home, or the gate when he is inside the pen (the fence is in the way).
    let inviteX = shepherdHome ? gateX : shepherd.x - walkX * trail
    let inviteY = shepherdHome ? gateY + 2 : shepherd.y - walkY * trail
    // v1: the stream between a sheep and him: it makes for the nearest bridge instead of standing at the bank.
    const sheepSide = s.y < streamAt(s.x)
    if (sheepSide !== shepherdSide && valley.bridges.length) {
      const b = valley.bridges.reduce((a, c) => (Math.abs(c.x - s.x) + Math.abs(c.x - inviteX) < Math.abs(a.x - s.x) + Math.abs(a.x - inviteX) ? c : a))
      inviteX = b.x
      inviteY = b.y + (Math.abs(s.x - b.x) < 2.5 ? (sheepSide ? 6 : -6) : 0)
    }
    const tsx = inviteX - s.x
    const tsy = inviteY - s.y
    const ds = Math.hypot(tsx, tsy)
    const leash = s.kind === 'straggler' ? (state.fog > 0.5 ? FOG_STRAGGLER_LEASH : STRAGGLER_LEASH) : SHEEP_LEASH
    if (!minding) s.following = false
    else if (ds > leash || (regroup && !(s.kind === 'straggler' && state.fog > 0.5 && ds > leash * 0.6))) s.following = true
    else if (ds < SHEEP_FOLLOW_FROM + 3) s.following = false

    const here = grassAt(valley, s.x, s.y)
    // Better grass round about: eight probes at 3 m and 7 m.
    let bestX = 0
    let bestY = 0
    let bestValue = here
    const cos = Math.cos(s.wander)
    const sin = Math.sin(s.wander)
    for (const p of PROBES) {
      const px = p.x * cos - p.y * sin
      const py = p.x * sin + p.y * cos
      for (const r of [3, 7]) {
        const v = grassAt(valley, s.x + px * r, s.y + py * r) * (r === 7 ? 0.9 : 1)
        if (v > bestValue) {
          bestValue = v
          bestX = px
          bestY = py
        }
      }
    }
    s.wander += (state.rand() - 0.5) * dt * 3

    const graze = !s.following && !threat && here > GRAZE_MIN
    if (graze) {
      s.grazing = true
      // Nibble along towards the better tufts, slowly.
      const drift = bestValue > here * 1.15 ? 0.8 : 0.25
      wantX = (bestValue > here * 1.15 ? bestX : Math.cos(s.wander)) * drift
      wantY = (bestValue > here * 1.15 ? bestY : Math.sin(s.wander)) * drift
      const i = tileIndex(valley, s.x, s.y)
      const left = valley.grass[i]
      const q = valley.quality[i]
      const eaten = Math.min(left, eatRate * dt)
      valley.grass[i] = left - eaten
      const before = Math.floor(s.wool * 4)
      // Wool grows with the square of grass quality: the far flower meadows are worth the walk.
      const kind = valley.kind[i]
      const cap = q > 1 && kind !== KIND.cabbage ? WOOL_CAP_PRIZE : WOOL_CAP
      s.wool = Math.max(s.wool, Math.min(cap, s.wool + woolRate * (s.kind === 'ram' ? RAM_WOOL_BOOST : 1) * q * q * (eaten / (eatRate * dt)) * dt))
      if (Math.floor(s.wool * 4) > before) events.push({ type: 'woolUp', sheep: s.id })
      // v1: clover fills the udder (every ewe; the ram gives none).
      if (kind === KIND.clover && s.kind !== 'ram' && s.milk < 1) {
        const m = Math.floor(s.milk * 4)
        s.milk = Math.min(1, s.milk + MILK_RATE * q * (eaten / (eatRate * dt)) * dt)
        if (Math.floor(s.milk * 4) > m) events.push({ type: 'milkUp', sheep: s.id })
      }
    } else {
      s.grazing = false
      let pull = 0
      if (ds > SHEEP_FOLLOW_FROM && minding) pull = Math.min(1, (ds - SHEEP_FOLLOW_FROM) / 8)
      if (s.following) pull = Math.max(pull, 0.75)
      const speed = SHEEP_WALK * (homing ? HOME_HERD_BOOST : travel ? TRAVEL_BOOST : regroup ? 1.15 : 1) * (s.kind === 'leader' ? 1.1 : 1)
      const follow = s.kind === 'straggler' && !homing ? 0.75 : 1
      if (ds > 1e-6) {
        wantX = (tsx / ds) * pull * speed * follow
        wantY = (tsy / ds) * pull * speed * follow
      }
      if (ds < SHEEP_PERSONAL && ds > 1e-6 && !shepherdHome) {
        wantX -= (tsx / ds) * 2
        wantY -= (tsy / ds) * 2
      }
      // The flock runs out to good grass on the way rather than trailing behind like a line of ducklings.
      if (!regroup && bestValue > GRAZE_MIN * 1.2 && ds < leash) {
        wantX += bestX * s.greed * 2.2
        wantY += bestY * s.greed * 2.2
      }
      if (n > 0) {
        const cx = cohX / n - s.x
        const cy = cohY / n - s.y
        const cd = Math.hypot(cx, cy)
        if (cd > 1e-6) {
          const k = Math.min(1, cd / 4) * (regroup ? 2 : 1.1)
          wantX += (cx / cd) * k + (aliX / n) * 0.25
          wantY += (cy / cd) * k + (aliY / n) * 0.25
        }
      }
      // The bell ewe: the others drift after her.
      if (leader && leader !== s) {
        const lx = leader.x - s.x
        const ly = leader.y - s.y
        const ld = Math.hypot(lx, ly)
        if (ld < 18 && ld > 3) {
          wantX += (lx / ld) * 0.6
          wantY += (ly / ld) * 0.6
        }
      }
    }
    // Near the pen with the flock going in, the gate draws them.
    const toGate = Math.hypot(gateX - s.x, gateY - s.y)
    if ((s.wentOut || homing) && toGate < 14 && (shepherdHome || anyPenned)) {
      wantX += ((gateX - s.x) / toGate) * 3
      wantY += ((gateY + 3 - s.y) / toGate) * 3
    }
    // Out of his way: a sheep close to him keeps its distance, and one ahead of him while he walks steps aside.
    if (!shepherdHome && minding) {
      const ax = s.x - shepherd.x
      const ay = s.y - shepherd.y
      const ad = Math.hypot(ax, ay)
      if (ad < SHEEP_PERSONAL && ad > 1e-6 && graze) {
        wantX += (ax / ad) * 1.6
        wantY += (ay / ad) * 1.6
      }
      const ahead = ax * walkX + ay * walkY
      if (walkSpeed > 0.8 && ahead > 0 && ad < SHEEP_YIELD) {
        // Side-step perpendicular to his walk, to whichever side the sheep already is.
        const side = ax * -walkY + ay * walkX >= 0 ? 1 : -1
        const k = (1 - ad / SHEEP_YIELD) * 4
        wantX += -walkY * side * k + walkX * k * 0.3
        wantY += walkX * side * k + walkY * k * 0.3
      }
    }
    wantX += sepX * 6 + fleeX
    wantY += sepY * 6 + fleeY
    integrate(s, wantX, wantY, threat ? SHEEP_FLEE : SHEEP_WALK * (homing ? HOME_HERD_BOOST * 1.1 : travel ? TRAVEL_BOOST * 1.1 : 1.2), dt)
    pushOut(valley, s, SHEEP_RADIUS, false)

    if (!s.wentOut && Math.hypot(s.x - gateX, s.y - gateY) > 22) s.wentOut = true
    // With the Home button on, walking in counts even for a sheep that never left the gate area.
    if ((s.wentOut || state.homing) && insidePen(s.x, s.y)) {
      s.state = 'penned'
      s.following = false
      s.grazing = false
      events.push({ type: 'penned', sheep: s.id })
    }
  }
}

interface Neighbourhood {
  sepX: number
  sepY: number
  cohX: number
  cohY: number
  aliX: number
  aliY: number
  n: number
  fleeX: number
  fleeY: number
  threat: boolean
}

/**
 * Herding: the sheep move away from the shepherd (within HERD_PRESSURE, harder the closer he is) and from the
 * dog, keep with the sheep round them, and graze when nobody presses them. Driven, a group moves as one (they
 * match their neighbours' heading), slower than he walks, so he can get round them.
 */
function herdSheep(state: DayState, s: Sheep, nb: Neighbourhood, dt: number, events: DayEvent[]): void {
  const { shepherd, valley } = state
  let wantX = 0
  let wantY = 0
  const px = s.x - shepherd.x
  const py = s.y - shepherd.y
  const pd = Math.hypot(px, py)
  let pressure = 0
  if (pd < HERD_PRESSURE && pd > 1e-6) {
    pressure = 1 - pd / HERD_PRESSURE
    const k = 1.5 + pressure * 6
    // A group is driven as a group: mostly along the line from him through the group's centre, a little
    // straight away from him; a sheep off on its own just moves away from him.
    // Its group: itself and the sheep within NEIGHBOUR metres.
    const gx = (nb.cohX + s.x) / (nb.n + 1)
    const gy = (nb.cohY + s.y) / (nb.n + 1)
    const fx = gx - shepherd.x
    const fy = gy - shepherd.y
    const fd = Math.hypot(fx, fy)
    const inFlock = nb.n >= 2 && fd > 1
    let dx = px / pd
    let dy = py / pd
    if (inFlock) {
      dx = dx * 0.45 + fx / fd
      dy = dy * 0.45 + fy / fd
      const l = Math.hypot(dx, dy)
      dx /= l
      dy /= l
    }
    wantX += dx * k
    wantY += dy * k
  }
  const dogPush = Math.hypot(nb.fleeX, nb.fleeY)
  const driven = pressure > 0 || dogPush > 0.05
  if (nb.n > 0) {
    const cx = nb.cohX / nb.n - s.x
    const cy = nb.cohY / nb.n - s.y
    const c = HERD_COHESION * (driven ? 1.4 : 1)
    wantX += cx * c
    wantY += cy * c
    if (driven) {
      // Neighbours that are being driven pull this one along the same way.
      wantX += (nb.aliX / nb.n) * 0.55
      wantY += (nb.aliY / nb.n) * 0.55
    }
  }
  if (!driven && !nb.threat) {
    s.wander += (state.rand() - 0.5) * dt * 1.5
    s.grazing = Math.hypot(s.vx, s.vy) < 0.6
    wantX += Math.cos(s.wander) * 0.35
    wantY += Math.sin(s.wander) * 0.35
  } else s.grazing = false
  wantX += nb.sepX * 6 + nb.fleeX
  wantY += nb.sepY * 6 + nb.fleeY
  integrate(s, wantX, wantY, nb.threat ? SHEEP_FLEE : driven ? HERD_DRIVE : 1.1, dt)
  pushOut(valley, s, SHEEP_RADIUS, false)
  if (insidePen(s.x, s.y)) {
    s.state = 'penned'
    s.following = false
    s.grazing = false
    events.push({ type: 'penned', sheep: s.id })
  }
}

function integrate(s: Sheep, wantX: number, wantY: number, max: number, dt: number): void {
  const k = Math.min(1, SHEEP_ACCEL * dt)
  s.vx += (wantX - s.vx) * k
  s.vy += (wantY - s.vy) * k
  const v = Math.hypot(s.vx, s.vy)
  if (v > max) {
    s.vx *= max / v
    s.vy *= max / v
  }
  s.x += s.vx * dt
  s.y += s.vy * dt
  if (v > 0.25) s.heading = Math.atan2(s.vy, s.vx)
}
