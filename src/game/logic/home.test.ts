import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createThumbBot, thumbInput } from './bot.ts'
import { CORE, HOME_CALL_LEAD, HOME_PACE, HOME_SLACK, PEN, WOLF_BONK_REST, WOLF_REST } from './config.ts'
import { advance, createDay, NO_INPUT, step, type DayEvent, type DayInput, type DayState } from './day.ts'
import { homeGoal, pathLength, safeDeparture, travelTime, updateHomeTrip } from './home.ts'
import { findPath } from './path.ts'
import { wolvesMayStart } from './wolves.ts'

function run(state: DayState, seconds: number, input: (s: DayState) => DayInput = () => NO_INPUT): DayEvent[] {
  const events: DayEvent[] = []
  for (let i = 0; i < Math.round(seconds * 60) && !state.result; i++) step(state, input(state), events)
  return events
}

const gate = (state: DayState) => ({ x: (state.valley.gate.x0 + state.valley.gate.x1) / 2, y: state.valley.gate.y })

test('safe departure: sunset minus the walk home along the path at the homing pace, plus slack', () => {
  const state = createDay({ day: 1, seed: 3 })
  // Straight down the open middle of the valley: the path is the straight line.
  const from = { x: gate(state).x, y: PEN.y0 - 60 }
  const metres = Math.hypot(homeGoal(state).x - from.x, homeGoal(state).y - from.y)
  assert.ok(Math.abs(pathLength(from, findPath(state.valley, from, homeGoal(state))) - metres) < 2)
  assert.ok(Math.abs(travelTime(state, from) - (metres / HOME_PACE + HOME_SLACK)) < 0.5)
  assert.ok(Math.abs(safeDeparture(state, from) - (state.length - travelTime(state, from))) < 1e-9)
  // Farther out means leaving earlier.
  const far = { x: gate(state).x, y: PEN.y0 - 140 }
  assert.ok(safeDeparture(state, far) < safeDeparture(state, from) - 10)
})

test('safe departure counts the detour round the pen fence, not the straight line', () => {
  const state = createDay({ day: 1, seed: 3 })
  // Behind the pen: the way in goes round the fence to the gate on the far side.
  const behind = { x: (PEN.x0 + PEN.x1) / 2, y: PEN.y1 + 4 }
  const straight = Math.hypot(homeGoal(state).x - behind.x, homeGoal(state).y - behind.y)
  assert.ok(travelTime(state, behind) > straight / HOME_PACE + HOME_SLACK + 3)
})

test('the safe departure moves live with the flock and the home call comes HOME_CALL_LEAD s before it, once', () => {
  const state = createDay({ day: 1, seed: 5 })
  state.started = true
  state.flock = { x: 60 + CORE.x, y: 40 + CORE.y, spread: 4, out: 20 }
  state.home.checkedAt = -1
  updateHomeTrip(state, [])
  const farDepart = state.home.departAt
  state.flock = { ...state.flock, y: PEN.y0 - 30 }
  state.time = 1
  updateHomeTrip(state, [])
  assert.ok(state.home.departAt > farDepart + 15, 'nearer home leaves later')
  state.flock = { ...state.flock, y: 40 + CORE.y }
  state.time = 2
  updateHomeTrip(state, [])
  const events: DayEvent[] = []
  state.time = state.home.departAt - HOME_CALL_LEAD - 0.1
  state.home.checkedAt = state.time
  updateHomeTrip(state, events)
  assert.equal(events.length, 0)
  state.time += 0.2
  updateHomeTrip(state, events)
  state.time += 0.2
  updateHomeTrip(state, events)
  assert.deepEqual(events, [{ type: 'homeCall' }])
  assert.equal(state.home.called, true)
})

test('no wolf attack starts after the home call', () => {
  const state = createDay({ day: 3, seed: 8 })
  state.started = true
  assert.equal(wolvesMayStart(state), true)
  state.home.called = true
  assert.equal(wolvesMayStart(state), false)
  // The day's wolves whose time comes after the call never show.
  state.time = state.length * 0.5
  run(state, 1)
  assert.equal(state.wolves.filter((w) => w.state === 'warning').length, 0)
})

test('the Home button leads the whole flock into the pen in about the predicted time', () => {
  const state = createDay({ day: 1, seed: 12 })
  const bot = createThumbBot(12, 'careful')
  // Out to the far meadows first.
  while (state.time < 40) advance(state, 1 / 30, (s) => thumbInput(bot, s))
  const predicted = state.home.travel
  const start = state.time
  let pressed = false
  run(state, 60, () => {
    if (pressed) return NO_INPUT
    pressed = true
    return { ...NO_INPUT, home: true }
  })
  const penned = state.sheep.filter((s) => s.state === 'penned').length
  assert.ok(penned >= state.sheep.length - 1, `penned ${penned}/${state.sheep.length}`)
  const inAt = state.result ? state.time : Infinity
  assert.ok(inAt - start < predicted + 3, `in after ${(inAt - start).toFixed(1)} s, predicted ${predicted.toFixed(1)} s`)
})

test('a wolf tap interrupts Home; after the bonk the shepherd resumes heading home on his own', () => {
  const state = createDay({ day: 2, seed: 21 })
  const bot = createThumbBot(21, 'careful')
  while (state.time < 30) advance(state, 1 / 30, (s) => thumbInput(bot, s))
  for (const w of state.wolves) w.state = 'waiting'
  let first = true
  run(state, 0.5, () => {
    const once = first
    first = false
    return once ? { ...NO_INPUT, home: true } : NO_INPUT
  })
  assert.equal(state.homing, true)
  // A wolf at the forest edge near the shepherd: tap it.
  const sh = state.shepherd
  state.wolves.push({ id: state.wolves.length, x: sh.x + 12, y: sh.y, vx: 0, vy: 0, heading: 0, state: 'warning', timer: 7, den: { x: sh.x + 12, y: sh.y }, target: -1, hit: 0, bonked: false })
  const id = state.wolves.length - 1
  first = true
  const events = run(state, 4, () => {
    const once = first
    first = false
    return once ? { ...NO_INPUT, chase: id } : NO_INPUT
  })
  assert.ok(events.some((e) => e.type === 'bonk' && e.wolf === id))
  assert.equal(state.homing, true, 'still heading home')
  assert.equal(state.shepherd.chase, -1)
  const goal = homeGoal(state)
  const before = Math.hypot(state.shepherd.x - goal.x, state.shepherd.y - goal.y)
  run(state, 3)
  assert.ok(Math.hypot(state.shepherd.x - goal.x, state.shepherd.y - goal.y) < before - 5, 'walking home again')
})

test('a ground tap cancels Home', () => {
  const state = createDay({ day: 1, seed: 2 })
  run(state, 0.1, () => ({ ...NO_INPUT, home: true }))
  assert.equal(state.homing, true)
  run(state, 0.1, () => ({ ...NO_INPUT, goto: { x: state.shepherd.x + 10, y: state.shepherd.y - 10 } }))
  assert.equal(state.homing, false)
})

test('a human-like player (chases every wolf after 1 s, goes home on the home call) brings ≥ 90 % home; one who lingers loses some', () => {
  const share = (style: 'human' | 'linger') => {
    let home = 0
    let total = 0
    for (const seed of [1, 2, 3]) {
      for (const day of [1, 2, 3]) {
        const state = createDay({ day, seed: 700 + seed * 3 + day })
        const bot = createThumbBot(state.seed, style)
        while (!state.result) advance(state, 1 / 30, (s) => thumbInput(bot, s))
        home += state.result.home
        total += state.result.total
      }
    }
    return home / total
  }
  const human = share('human')
  assert.ok(human >= 0.9, `human ${human.toFixed(2)}`)
  const linger = share('linger')
  assert.ok(linger < human && linger < 0.98, `linger ${linger.toFixed(2)}`)
})

test('a wolf given the crook stays away WOLF_BONK_REST s; one the dog chased off comes back sooner', () => {
  const state = createDay({ day: 1, seed: 4 })
  state.started = true
  state.time = 25
  const sh = state.shepherd
  state.wolves.push({ id: 0, x: sh.x + 2, y: sh.y, vx: 0, vy: 0, heading: 0, state: 'warning', timer: 7, den: { x: 46, y: sh.y }, target: -1, hit: 0, bonked: false })
  state.wolvesSpawned = state.recipe.wolves
  const events = run(state, 0.1)
  assert.ok(events.some((e) => e.type === 'bonk'))
  // Until it is back in the wood.
  run(state, 12)
  assert.equal(state.wolves[0].state, 'waiting')
  assert.ok(state.wolves[0].timer > WOLF_BONK_REST - 12 && state.wolves[0].timer > WOLF_REST)
})
