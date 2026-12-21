import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createThumbBot, thumbInput } from './bot.ts'
import { CORE, DOG_SCARE, HERD_SECONDS, NIGHT_GRACE, WOLF_WARNING } from './config.ts'
import { advance, createDay, homeward, NO_INPUT, step, type DayEvent, type DayInput, type DayState } from './day.ts'
import { flockCentre } from './flock.ts'
import { grassAt } from './valley.ts'
import { updateHomeTrip } from './home.ts'

function run(state: DayState, seconds: number, input: (s: DayState) => DayInput = () => NO_INPUT): DayEvent[] {
  const events: DayEvent[] = []
  const steps = Math.round(seconds * 60)
  for (let i = 0; i < steps && !state.result; i++) step(state, input(state), events)
  return events
}

const walkTo = (x: number, y: number) => (): DayInput => ({ target: { x, y }, dir: null, whistle: false, sendDog: null })

test('the same seed and input replay the same day', () => {
  const play = () => {
    const state = createDay({ day: 2, seed: 41 })
    const bot = createThumbBot(41)
    while (!state.result) advance(state, 1 / 30, (s) => thumbInput(bot, s))
    return JSON.stringify({ r: state.result, x: state.sheep.map((s) => [s.x.toFixed(4), s.y.toFixed(4), s.wool.toFixed(4)]) })
  }
  assert.equal(play(), play())
})

test('the sun waits for the first move', () => {
  const state = createDay({ day: 1, seed: 1 })
  run(state, 5)
  assert.equal(state.time, 0)
  run(state, 1, () => ({ target: null, dir: { x: 0, y: -1 }, whistle: false, sendDog: null }))
  assert.ok(state.time > 0.9)
})

test('sheep grow wool on good grass and eat it down', () => {
  const state = createDay({ day: 1, seed: 3 })
  const meadow = state.valley.patches.reduce((a, b) => (b.quality > a.quality ? b : a))
  state.started = true
  // Put the shepherd and flock on the flower meadow and let them graze.
  state.shepherd.x = meadow.x
  state.shepherd.y = meadow.y
  for (const s of state.sheep) {
    s.x = meadow.x + ((s.id % 5) - 2) * 2
    s.y = meadow.y + (Math.floor(s.id / 5) - 2) * 2
    s.wentOut = true
  }
  // The meadow round him, not the spot under his feet: the sheep keep a step away from the shepherd.
  const meadowGrass = () => {
    let sum = 0
    for (let dx = -8; dx <= 8; dx += 2) for (let dy = -8; dy <= 8; dy += 2) sum += grassAt(state.valley, meadow.x + dx, meadow.y + dy)
    return sum
  }
  const before = meadowGrass()
  run(state, 15)
  const wool = state.sheep.reduce((a, s) => a + s.wool, 0) / state.sheep.length
  assert.ok(wool > 0.25, `mean wool ${wool}`)
  assert.ok(meadowGrass() < before)
})

test('the flock spreads for grass but keeps apart and does not collapse into a line', () => {
  const state = createDay({ day: 1, seed: 5 })
  state.started = true
  run(state, 20, walkTo(60 + CORE.x, 120 + CORE.y))
  for (let i = 0; i < state.sheep.length; i++) {
    for (let j = i + 1; j < state.sheep.length; j++) {
      const d = Math.hypot(state.sheep[i].x - state.sheep[j].x, state.sheep[i].y - state.sheep[j].y)
      assert.ok(d > 0.5, `sheep ${i} and ${j} overlap (${d.toFixed(2)} m)`)
    }
  }
  assert.ok(state.flock.spread > 2.5, `spread ${state.flock.spread}`)
})

test('a sheep far from the shepherd stops grazing and follows (nobody gets stuck)', () => {
  const state = createDay({ day: 1, seed: 7 })
  state.started = true
  const s = state.sheep[5]
  s.x = 20 + CORE.x
  s.y = 60 + CORE.y
  const start = Math.hypot(s.x - state.shepherd.x, s.y - state.shepherd.y)
  run(state, 12)
  assert.ok(Math.hypot(s.x - state.shepherd.x, s.y - state.shepherd.y) < start - 20)
})

test('the dog brings a stray back towards the flock on its own', () => {
  const state = createDay({ day: 1, seed: 9 })
  state.started = true
  const s = state.sheep[3]
  s.x = state.flock.x + 26
  s.y = state.flock.y - 10
  s.kind = 'straggler'
  run(state, 0.1)
  assert.equal(state.dogs[0].job, 'fetch')
  assert.equal(state.dogs[0].target, 3)
  const before = Math.hypot(s.x - state.flock.x, s.y - state.flock.y)
  run(state, 10)
  const centre = flockCentre(state)
  assert.ok(Math.hypot(s.x - centre.x, s.y - centre.y) < before - 8)
})

test('wolves show at the forest edge for the warning before they move', () => {
  const state = createDay({ day: 3, seed: 11 })
  state.started = true
  state.time = state.length * 0.6 - 0.05
  const events = run(state, 0.2)
  assert.ok(events.some((e) => e.type === 'wolfWarn'))
  const wolf = state.wolves[0]
  const at = { x: wolf.x, y: wolf.y }
  run(state, WOLF_WARNING - 0.3)
  assert.equal(wolf.state, 'warning')
  assert.deepEqual({ x: wolf.x, y: wolf.y }, at)
  assert.ok(WOLF_WARNING >= 6 && WOLF_WARNING <= 8)
})

test('the dog scares a stalking wolf off; nothing is hurt', () => {
  const state = createDay({ day: 1, seed: 13 })
  state.started = true
  state.time = state.length * 0.6
  run(state, 0.1)
  const wolf = state.wolves[0]
  wolf.state = 'stalking'
  wolf.x = state.dogs[0].x + DOG_SCARE * 0.5
  wolf.y = state.dogs[0].y
  const events = run(state, 0.2)
  assert.ok(events.some((e) => e.type === 'wolfScared'))
  assert.equal(wolf.state, 'fleeing')
})

test('a caught sheep left to the wolf ends up in the forest (back at dawn, without wool)', () => {
  const state = createDay({ day: 1, seed: 15 })
  state.started = true
  state.time = state.length * 0.6
  run(state, 0.1)
  const wolf = state.wolves[0]
  const prey = state.sheep[2]
  // Far from the shepherd and the dog.
  prey.x = 100 + CORE.x
  prey.y = 60 + CORE.y
  prey.wentOut = true
  state.dogs[0].x = 20 + CORE.x
  state.dogs[0].y = 170 + CORE.y
  wolf.state = 'stalking'
  wolf.target = 2
  wolf.timer = 5
  wolf.x = 101 + CORE.x
  wolf.y = 60 + CORE.y
  const events = run(state, 0.2)
  assert.ok(events.some((e) => e.type === 'bolt' && e.sheep === 2))
  run(state, 15)
  assert.equal(prey.state, 'gone')
})

test('nightfall: penned sheep count, those near the gate slip in, the far ones run off till dawn', () => {
  const state = createDay({ day: 1, seed: 17 })
  state.started = true
  for (const s of state.sheep.slice(0, 14)) {
    s.x = state.valley.home.x + ((s.id % 5) - 2) * 3
    s.y = state.valley.home.y
    s.wentOut = true
  }
  const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
  // One straggler just outside the gate, five far up the valley.
  state.sheep[14].x = gateX + 12
  state.sheep[14].y = state.valley.gate.y - 14
  for (const s of state.sheep.slice(15)) {
    s.x = 30 + CORE.x + s.id
    s.y = 40 + CORE.y
  }
  state.shepherd.x = state.valley.home.x
  state.shepherd.y = state.valley.home.y + 4
  // Sunset does not end the day: there is a moonlit grace.
  state.time = state.length - 0.1
  run(state, 0.5)
  assert.equal(state.night, true)
  assert.equal(state.homeFor, 0)
  state.time = state.length + NIGHT_GRACE - 0.05
  run(state, 0.2)
  assert.ok(state.result)
  assert.equal(state.result.home, 15)
  assert.equal(state.result.ranAway, 5)
  assert.equal(state.result.allHome, false)
})

test('a sheep being herded off is saved when the shepherd gets there in time', () => {
  const state = createDay({ day: 1, seed: 21 })
  state.started = true
  state.time = state.length * 0.6
  run(state, 0.1)
  const wolf = state.wolves[0]
  const prey = state.sheep[4]
  prey.x = 60 + CORE.x
  prey.y = 80 + CORE.y
  prey.wentOut = true
  state.dogs[0].x = 60 + CORE.x
  state.dogs[0].y = 190 + CORE.y
  wolf.state = 'stalking'
  wolf.target = 4
  wolf.timer = 5
  wolf.x = 61 + CORE.x
  wolf.y = 80 + CORE.y
  run(state, 0.1)
  assert.equal(prey.state, 'bolting')
  assert.equal(wolf.state, 'herding')
  // The shepherd walks over within the window.
  state.shepherd.x = prey.x + 3
  state.shepherd.y = prey.y
  const events = run(state, 0.1)
  assert.ok(events.some((e) => e.type === 'rescued' && e.sheep === 4))
  assert.equal(prey.state, 'out')
  assert.ok(HERD_SECONDS >= 4)
})

test('the lantern says when it is time to head home', () => {
  const state = createDay({ day: 1, seed: 19 })
  state.started = true
  state.flock = { x: 60 + CORE.x, y: 30 + CORE.y, spread: 4, out: 20 }
  state.home.checkedAt = -1
  updateHomeTrip(state, [])
  state.time = 10
  assert.equal(homeward(state), 'ok')
  state.time = state.home.departAt - 2
  assert.equal(homeward(state), 'go')
  state.time = state.length + 5
  assert.equal(homeward(state), 'late')
})

test('a simple one-thumb player brings at least 80% home on day 3 (kill criterion b, logic only)', () => {
  let shares = 0
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const state = createDay({ day: 3, seed: 500 + seed })
    const bot = createThumbBot(seed)
    while (!state.result) advance(state, 1 / 30, (s) => thumbInput(bot, s))
    shares += state.result.home / state.result.total
  }
  assert.ok(shares / 6 >= 0.8, `mean ${(shares / 6).toFixed(2)}`)
})
