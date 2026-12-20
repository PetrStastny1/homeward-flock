import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ASSIST_RANGE, HERD_SPEED, PURSUIT_TIMEOUT, WOLF_SPEED } from './config.ts'
import { createDay, NO_INPUT, step, type DayEvent, type DayInput, type DayState, type Wolf } from './day.ts'
import { boltSheep } from './flock.ts'
import { interceptPoint, interceptTime, PURSUIT_SPEED } from './pursuit.ts'

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`)

test('intercept: a standing target is met after distance / speed', () => {
  near(interceptTime({ x: 0, y: 0 }, 5, { x: 30, y: 40 }, { x: 0, y: 0 }), 10)
  near(interceptTime({ x: 1, y: 1 }, 5, { x: 1, y: 1 }, { x: 3, y: 0 }), 0)
})

test('intercept: a crossing target is met where both arrive at the same time, ahead of where it is now', () => {
  const from = { x: 0, y: 0 }
  const at = { x: 20, y: 0 }
  const vel = { x: 0, y: 6 }
  const t = interceptTime(from, 10, at, vel)
  // 20² + (6t)² = (10t)²  →  t = 2.5
  near(t, 2.5)
  const p = interceptPoint(from, 10, at, vel, 10)
  near(p.x, 20)
  near(p.y, 15)
  near(Math.hypot(p.x - from.x, p.y - from.y), 10 * t)
})

test('intercept: a target running away faster cannot be met; the aim is capped at the lead', () => {
  assert.equal(interceptTime({ x: 0, y: 0 }, 5, { x: 10, y: 0 }, { x: 8, y: 0 }), Infinity)
  const p = interceptPoint({ x: 0, y: 0 }, 5, { x: 10, y: 0 }, { x: 8, y: 0 }, 2)
  near(p.x, 26)
  // A slower target running straight away is caught: 10 + 3t = 5t.
  near(interceptTime({ x: 0, y: 0 }, 5, { x: 10, y: 0 }, { x: 3, y: 0 }), 5)
  // Equal speeds, target coming towards him: they meet in the middle.
  near(interceptTime({ x: 0, y: 0 }, 5, { x: 10, y: 0 }, { x: -5, y: 0 }), 1)
})

test('the shepherd outruns a wolf driving a sheep and a running wolf', () => {
  assert.ok(PURSUIT_SPEED > HERD_SPEED * 1.4, `${PURSUIT_SPEED}`)
  assert.ok(PURSUIT_SPEED > WOLF_SPEED, `${PURSUIT_SPEED}`)
})

function run(state: DayState, seconds: number, input: (s: DayState) => DayInput = () => NO_INPUT): DayEvent[] {
  const events: DayEvent[] = []
  for (let i = 0; i < Math.round(seconds * 60) && !state.result; i++) step(state, input(state), events)
  return events
}

/** A dusk with one wolf out and the dog far off, so only the shepherd deals with it. */
function dusk(seed = 5, assist = true): { state: DayState; wolf: Wolf } {
  const state = createDay({ day: 1, seed, assist })
  state.started = true
  state.time = state.length * 0.6
  run(state, 0.05)
  const wolf = state.wolves[0]
  assert.ok(wolf)
  for (const dog of state.dogs) {
    dog.x = 20
    dog.y = state.valley.length - 10
  }
  return { state, wolf }
}

const once = (input: DayInput) => {
  let sent = false
  return (): DayInput => {
    if (sent) return NO_INPUT
    sent = true
    return input
  }
}

const bonked = (events: DayEvent[], wolf: number) => events.some((e) => e.type === 'bonk' && e.wolf === wolf)

test('a tap on a wolf driving a sheep off: he heads it off, gives it the crook and walks back to the flock', () => {
  const { state, wolf } = dusk()
  const sh = state.shepherd
  const prey = state.sheep[3]
  // A sheep grabbed 16 m to his side, driven off across his front.
  sh.x = 100
  sh.y = 160
  sh.vx = sh.vy = 0
  prey.x = 116
  prey.y = 150
  wolf.x = prey.x + 1.5
  wolf.y = prey.y + 1.5
  wolf.state = 'herding'
  wolf.target = prey.id
  wolf.timer = 0
  boltSheep(prey, wolf.x, wolf.y, [])
  const events = run(state, 0.2, once({ ...NO_INPUT, chase: wolf.id }))
  assert.ok(events.some((e) => e.type === 'pursue' && !e.auto))
  assert.equal(sh.chase, wolf.id)
  let hit = false
  for (let i = 0; i < 300 && !hit; i++) hit = bonked(run(state, 1 / 60), wolf.id)
  assert.ok(hit, 'the crook should land within 5 s')
  assert.equal(wolf.state, 'fleeing')
  assert.equal(sh.chase, -1)
  // Back to his sheep: a walk to the near edge of the flock.
  assert.ok(sh.dest, 'he should be walking back')
  const toFlock = Math.hypot(sh.dest!.x - state.flock.x, sh.dest!.y - state.flock.y)
  assert.ok(toFlock < state.flock.spread + 4, `${toFlock}`)
})

test('leading the wolf catches a crossing wolf sooner than running at where it is', () => {
  // Same scene twice: the real pursuit, and a tail-chase made by re-tapping the ground under the wolf.
  const scene = () => {
    const { state, wolf } = dusk(9)
    const sh = state.shepherd
    sh.x = 100
    sh.y = 170
    wolf.x = 80
    wolf.y = 150
    wolf.state = 'stalking'
    // Its prey is far across, so it keeps running across the shepherd's front.
    const prey = state.sheep[0]
    prey.x = 140
    prey.y = 150
    wolf.target = prey.id
    wolf.timer = 99
    for (const s of state.sheep) if (s !== prey) s.state = 'penned'
    return { state, wolf }
  }
  const timeTo = (state: DayState, wolf: Wolf, input: (s: DayState) => DayInput) => {
    for (let i = 0; i < 600; i++) {
      const events: DayEvent[] = []
      step(state, input(state), events)
      if (bonked(events, wolf.id)) return i / 60
    }
    return Infinity
  }
  const a = scene()
  let first = true
  const lead = timeTo(a.state, a.wolf, () => {
    if (!first) return NO_INPUT
    first = false
    return { ...NO_INPUT, chase: a.wolf.id }
  })
  const b = scene()
  const tail = timeTo(b.state, b.wolf, () => ({ ...NO_INPUT, target: { x: b.wolf.x, y: b.wolf.y } }))
  assert.ok(Number.isFinite(lead), 'pursuit should catch it')
  assert.ok(lead < tail, `lead ${lead.toFixed(2)} s vs tail-chase ${tail.toFixed(2)} s`)
})

test('he runs round a rock in the way instead of into it', () => {
  const { state, wolf } = dusk(5)
  const sh = state.shepherd
  sh.x = 100
  sh.y = 170
  wolf.x = 100
  wolf.y = 140
  wolf.state = 'warning'
  wolf.timer = 99
  state.valley.rocks.push({ x: 100, y: 155, r: 3 } as (typeof state.valley.rocks)[number])
  // The path grid is cached per valley: a fresh copy of the valley object sees the new rock.
  state.valley = { ...state.valley }
  const events = run(state, 6, once({ ...NO_INPUT, chase: wolf.id }))
  assert.ok(bonked(events, wolf.id))
})

test('a tap on the ground ends a pursuit; so does the time-out', () => {
  const { state, wolf } = dusk()
  const sh = state.shepherd
  wolf.state = 'warning'
  wolf.timer = 99
  run(state, 0.1, once({ ...NO_INPUT, chase: wolf.id }))
  assert.equal(sh.chase, wolf.id)
  run(state, 0.1, once({ ...NO_INPUT, goto: { x: sh.x - 10, y: sh.y } }))
  assert.equal(sh.chase, -1)

  // A wolf he can never reach (kept just out of range in front of him): he gives up and goes back.
  run(state, 0.1, once({ ...NO_INPUT, chase: wolf.id }))
  assert.equal(sh.chase, wolf.id)
  run(state, PURSUIT_TIMEOUT + 0.5, (s) => {
    wolf.x = s.shepherd.x + 6
    wolf.y = s.shepherd.y
    return NO_INPUT
  })
  assert.equal(sh.chase, -1)
})

test('assist: a sheep grabbed next to him sends him after the wolf; off, he stays put', () => {
  for (const assist of [true, false]) {
    const { state, wolf } = dusk(5, assist)
    const sh = state.shepherd
    const prey = state.sheep[2]
    sh.x = 100
    sh.y = 160
    prey.x = sh.x + ASSIST_RANGE - 2
    prey.y = sh.y
    prey.vx = prey.vy = 0
    wolf.state = 'stalking'
    wolf.target = prey.id
    wolf.timer = 99
    wolf.x = prey.x + 2
    wolf.y = prey.y
    const events = run(state, 1 / 60)
    assert.equal(wolf.state, 'herding')
    assert.equal(sh.chase === wolf.id, assist, `assist ${assist}`)
    assert.equal(events.some((e) => e.type === 'pursue' && e.auto), assist)
  }
})
