import { DOG_HEEL_SPEED, DOG_SCARE, DOG_SPEED, STRAY_EXTRA, WHISTLE_SECONDS } from './config.ts'
import type { DayEvent, DayState, Dog } from './day.ts'
import { pushOut } from './valley.ts'

const DOG_ACCEL = 30
/** A stalking wolf this close to the flock centre is the dog's business before any stray (v4: 20 m, was 14). */
const WOLF_WATCH = 20
/** Seconds before the dog notices a sheep being herded off (v4: 2 s, was 3). */
const DOG_NOTICE = 2

/**
 * The dog helps on its own, so a day plays with one thumb: it chases off stalking wolves, otherwise it runs
 * round the farthest stray and drives it back, otherwise it circles behind the flock. A tap only sends it
 * somewhere first.
 */
export function stepDogs(state: DayState, dt: number, events: DayEvent[]): void {
  const { flock, valley } = state
  const gateX = (valley.gate.x0 + valley.gate.x1) / 2
  const penned = state.sheep.filter((s) => s.state === 'penned').length
  // Once half the flock is home the dog drives the rest to the gate, not to what is left of the flock.
  const homeward = penned * 2 >= state.sheep.length
  const cx = homeward ? gateX : flock.x
  const cy = homeward ? valley.gate.y - 4 : flock.y
  const claimed = new Set<number>()
  const claimedWolves = new Set<number>()

  if (state.herd) {
    state.dogs.forEach((dog, index) => herdDog(state, dog, index, dt, events))
    return
  }
  state.dogs.forEach((dog, index) => {
    dog.barkCooldown = Math.max(0, dog.barkCooldown - dt)
    let goalX = dog.x
    let goalY = dog.y
    let speed = DOG_HEEL_SPEED

    if (dog.job === 'command' && dog.command && state.time < dog.commandUntil) {
      goalX = dog.command.x
      goalY = dog.command.y
      speed = DOG_SPEED * 1.2
      if (Math.hypot(goalX - dog.x, goalY - dog.y) < 2.5) dog.commandUntil = 0
      moveDog(state, dog, goalX, goalY, speed, dt)
      scareWolves(state, dog, index, events)
      return
    }

    // A sheep being herded off comes before everything: the dog runs to free it.
    // It notices only after a moment: a quick player gets there first, a slow one needs the dog.
    const herder = state.wolves.find((w) => w.state === 'herding' && w.timer > DOG_NOTICE && !claimedWolves.has(w.id))
    if (herder) {
      claimedWolves.add(herder.id)
      dog.job = 'wolf'
      dog.target = herder.id
      moveDog(state, dog, herder.x, herder.y, DOG_SPEED, dt)
      scareWolves(state, dog, index, events)
      return
    }
    // Wolves first, unless it is busy bringing back a stray (a tap or the whistle can still redirect it).
    const busy = dog.job === 'fetch' && state.sheep[dog.target]?.state === 'out' && Math.hypot(state.sheep[dog.target].x - cx, state.sheep[dog.target].y - cy) > flock.spread + 4
    let wolfId = -1
    let wolfDist = Infinity
    for (const wolf of state.wolves) {
      if (busy || wolf.state !== 'stalking' || claimedWolves.has(wolf.id)) continue
      const d = Math.hypot(wolf.x - flock.x, wolf.y - flock.y)
      if (d < WOLF_WATCH && Math.hypot(wolf.x - dog.x, wolf.y - dog.y) < wolfDist) {
        wolfDist = Math.hypot(wolf.x - dog.x, wolf.y - dog.y)
        wolfId = wolf.id
      }
    }
    if (wolfId >= 0) {
      const wolf = state.wolves.find((w) => w.id === wolfId)!
      claimedWolves.add(wolfId)
      dog.job = 'wolf'
      dog.target = wolfId
      moveDog(state, dog, wolf.x, wolf.y, DOG_SPEED, dt)
      scareWolves(state, dog, index, events)
      return
    }

    // Then the farthest stray (a whistle makes the dog stricter).
    const limit = (homeward ? 6 : flock.spread * 1.5 + STRAY_EXTRA) * (state.whistle.active > 0 || state.homing ? 0.6 : 1)
    let stray = -1
    let strayDist = limit
    for (const s of state.sheep) {
      if (s.state !== 'out' || claimed.has(s.id)) continue
      // v1: a sheep in the neighbour's cabbage is the dog's first business after the wolves.
      const c = valley.cabbage
      const inCabbage = !!c && s.x > c.x0 && s.x < c.x1 && s.y > c.y0 && s.y < c.y1
      const d = Math.hypot(s.x - cx, s.y - cy) + (inCabbage ? 60 : 0)
      if (d > strayDist) {
        strayDist = d
        stray = s.id
      }
    }
    if (stray >= 0) {
      const s = state.sheep[stray]
      claimed.add(stray)
      dog.job = 'fetch'
      dog.target = stray
      const away = Math.max(1e-3, Math.hypot(s.x - cx, s.y - cy))
      const ox = (s.x - cx) / away
      const oy = (s.y - cy) / away
      // Get round to the far side of the stray, never through it towards the flock side.
      const sideX = dog.x - s.x
      const sideY = dog.y - s.y
      const dogDist = Math.hypot(sideX, sideY)
      const behind = sideX * ox + sideY * oy
      if (behind < 2 && dogDist < 9) {
        const cross = ox * sideY - oy * sideX
        const turn = cross >= 0 ? 1 : -1
        goalX = s.x + (-oy * turn) * 7 + ox * 3
        goalY = s.y + (ox * turn) * 7 + oy * 3
      } else if (behind >= 2 && dogDist < 6.5) {
        // In position: walk the stray in.
        goalX = s.x - ox * 2
        goalY = s.y - oy * 2
        speed = DOG_HEEL_SPEED
      } else {
        goalX = s.x + ox * 4.5
        goalY = s.y + oy * 4.5
      }
      moveDog(state, dog, goalX, goalY, speed === DOG_HEEL_SPEED && dogDist < 6.5 ? speed : DOG_SPEED, dt)
      if (dog.barkCooldown === 0 && dogDist < 7) {
        dog.barkCooldown = 2.5
        events.push({ type: 'bark', dog: index })
      }
      return
    }

    // Otherwise circle behind the flock, opposite the shepherd, which keeps the tail moving.
    dog.job = 'heel'
    dog.target = -1
    // look2: while the shepherd stands and the flock grazes close round him, the dog rests where it is (the
    // pasture then shows it lying down, as in Petr's reference); it gets up the moment he walks or a sheep strays.
    const sh = state.shepherd
    if (Math.hypot(sh.vx, sh.vy) < 0.3 && !sh.dest && Math.hypot(dog.x - flock.x, dog.y - flock.y) < flock.spread + 14) {
      moveDog(state, dog, dog.x, dog.y, DOG_HEEL_SPEED, dt)
      return
    }
    const awayX = flock.x - state.shepherd.x
    const awayY = flock.y - state.shepherd.y
    const base = Math.hypot(awayX, awayY) > 1 ? Math.atan2(awayY, awayX) : Math.PI / 2
    const angle = base + Math.sin(state.time * 0.45 + index * 2.1) * 1.1
    const radius = flock.spread + 8
    moveDog(state, dog, flock.x + Math.cos(angle) * radius, flock.y + Math.sin(angle) * radius, DOG_HEEL_SPEED, dt)
  })
}

/** Seconds a whistled dog keeps after a stray before it comes back to heel. */
const HERD_FETCH_SECONDS = 7

/**
 * Herding: the dog is the player's second pair of legs, not an autopilot. It trots at the shepherd's side (its
 * push widens his), and the whistle sends it: at the nearest wolf that is after the sheep (it stays on it till
 * the wolf runs), else round the farthest stray to bring it back to the flock.
 */
function herdDog(state: DayState, dog: Dog, index: number, dt: number, events: DayEvent[]): void {
  dog.barkCooldown = Math.max(0, dog.barkCooldown - dt)
  const { flock, shepherd } = state
  const whistled = state.whistle.active > 0 && state.whistle.active > WHISTLE_FRESH
  if (whistled && dog.job !== 'wolf') {
    // Fresh whistle: a wolf after the sheep first, else the farthest stray.
    let wolfId = -1
    let best = Infinity
    for (const w of state.wolves) {
      if (w.state !== 'stalking' && w.state !== 'herding') continue
      const d = Math.hypot(w.x - dog.x, w.y - dog.y)
      if (d < best) {
        best = d
        wolfId = w.id
      }
    }
    if (wolfId >= 0) {
      dog.job = 'wolf'
      dog.target = wolfId
    } else if (dog.job !== 'fetch') {
      let stray = -1
      let far = flock.spread + 5
      for (const s of state.sheep) {
        if (s.state !== 'out') continue
        const d = Math.hypot(s.x - flock.x, s.y - flock.y)
        if (d > far) {
          far = d
          stray = s.id
        }
      }
      if (stray >= 0) {
        dog.job = 'fetch'
        dog.target = stray
        dog.commandUntil = state.time + HERD_FETCH_SECONDS
      }
    }
  }
  if (dog.job === 'wolf') {
    const wolf = state.wolves.find((w) => w.id === dog.target)
    if (wolf && (wolf.state === 'stalking' || wolf.state === 'herding' || wolf.state === 'warning')) {
      moveDog(state, dog, wolf.x, wolf.y, DOG_SPEED, dt)
      if (Math.hypot(wolf.x - dog.x, wolf.y - dog.y) < DOG_SCARE && wolf.state === 'herding') {
        const prey = state.sheep[wolf.target]
        if (prey && prey.state === 'bolting') {
          prey.state = 'out'
          prey.bolt = null
          events.push({ type: 'rescued', sheep: prey.id })
        }
        wolf.state = 'fleeing'
        events.push({ type: 'wolfScared', wolf: wolf.id })
      }
      scareWolves(state, dog, index, events)
      return
    }
    dog.job = 'heel'
    dog.target = -1
  }
  if (dog.job === 'fetch') {
    const s = state.sheep[dog.target]
    const away = s ? Math.hypot(s.x - flock.x, s.y - flock.y) : 0
    if (s && s.state === 'out' && state.time < dog.commandUntil && away > flock.spread + 3) {
      const ox = (s.x - flock.x) / Math.max(1e-3, away)
      const oy = (s.y - flock.y) / Math.max(1e-3, away)
      const sideX = dog.x - s.x
      const sideY = dog.y - s.y
      const behind = sideX * ox + sideY * oy
      const dogDist = Math.hypot(sideX, sideY)
      let gx = s.x + ox * 4.5
      let gy = s.y + oy * 4.5
      if (behind < 2 && dogDist < 9) {
        const turn = ox * sideY - oy * sideX >= 0 ? 1 : -1
        gx = s.x - oy * turn * 7 + ox * 3
        gy = s.y + ox * turn * 7 + oy * 3
      } else if (behind >= 2 && dogDist < 6.5) {
        gx = s.x - ox * 2
        gy = s.y - oy * 2
      }
      moveDog(state, dog, gx, gy, behind >= 2 && dogDist < 6.5 ? DOG_HEEL_SPEED : DOG_SPEED, dt)
      if (dog.barkCooldown === 0 && dogDist < 7) {
        dog.barkCooldown = 2.5
        events.push({ type: 'bark', dog: index })
      }
      return
    }
    dog.job = 'heel'
    dog.target = -1
  }
  // Heel: a few metres to the shepherd's side, a little behind; a second dog takes the other side.
  const h = Math.hypot(shepherd.vx, shepherd.vy) > 0.5 ? Math.atan2(shepherd.vy, shepherd.vx) : shepherd.heading
  const side = index % 2 ? -1 : 1
  const gx = shepherd.x + Math.cos(h + side * 1.9) * 3.2
  const gy = shepherd.y + Math.sin(h + side * 1.9) * 3.2
  moveDog(state, dog, gx, gy, Math.hypot(gx - dog.x, gy - dog.y) > 6 ? DOG_SPEED : DOG_HEEL_SPEED, dt)
  scareWolves(state, dog, index, events)
}

/** A whistle counts as fresh for its first moments (the dog takes its order then, not again every frame). */
const WHISTLE_FRESH = WHISTLE_SECONDS - 0.2

function scareWolves(state: DayState, dog: Dog, index: number, events: DayEvent[]): void {
  for (const wolf of state.wolves) {
    if ((wolf.state === 'stalking' || wolf.state === 'warning') && Math.hypot(wolf.x - dog.x, wolf.y - dog.y) < DOG_SCARE) {
      wolf.state = 'fleeing'
      events.push({ type: 'wolfScared', wolf: wolf.id })
      if (dog.barkCooldown === 0) {
        dog.barkCooldown = 1.5
        events.push({ type: 'bark', dog: index })
      }
    }
  }
}

function moveDog(state: DayState, dog: Dog, goalX: number, goalY: number, speed: number, dt: number): void {
  const dx = goalX - dog.x
  const dy = goalY - dog.y
  const d = Math.hypot(dx, dy)
  const v = d > 0.3 ? Math.min(speed * state.perks.dogSpeed, d * 3) : 0
  const wantX = d > 1e-6 ? (dx / d) * v : 0
  const wantY = d > 1e-6 ? (dy / d) * v : 0
  const k = Math.min(1, (DOG_ACCEL * state.perks.dogSpeed * dt) / DOG_SPEED)
  dog.vx += (wantX - dog.vx) * k
  dog.vy += (wantY - dog.vy) * k
  dog.x += dog.vx * dt
  dog.y += dog.vy * dt
  pushOut(state.valley, dog, 0.5, false)
  if (Math.hypot(dog.vx, dog.vy) > 0.4) dog.heading = Math.atan2(dog.vy, dog.vx)
}
