import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CORE, SHEPHERD_SCARE } from './config.ts'
import { createDay, NO_INPUT, step, type DayEvent, type DayInput, type DayState } from './day.ts'
import { clearLine, findPath } from './path.ts'

function run(state: DayState, seconds: number, input: (s: DayState) => DayInput = () => NO_INPUT): DayEvent[] {
  const events: DayEvent[] = []
  for (let i = 0; i < Math.round(seconds * 60) && !state.result; i++) step(state, input(state), events)
  return events
}

test('a path walks round a rock instead of through it', () => {
  const state = createDay({ day: 1, seed: 3 })
  const rock = state.valley.rocks[0]
  const from = { x: rock.x - rock.r - 4, y: rock.y }
  const to = { x: rock.x + rock.r + 4, y: rock.y }
  assert.equal(clearLine(state.valley, from, to), false)
  const path = findPath(state.valley, from, to)
  assert.ok(path.length >= 2, `legs ${path.length}`)
  let prev = from
  for (const p of path) {
    assert.ok(clearLine(state.valley, prev, p))
    prev = p
  }
  assert.ok(Math.hypot(path[path.length - 1].x - to.x, path[path.length - 1].y - to.y) < 0.01)
})

test('a tap sends the shepherd to the spot, where he stops; a tap on himself stops him', () => {
  const state = createDay({ day: 1, seed: 5 })
  const goal = { x: state.shepherd.x - 10, y: state.shepherd.y - 30 }
  run(state, 1 / 60, () => ({ ...NO_INPUT, goto: goal }))
  assert.ok(state.started)
  run(state, 10)
  assert.ok(Math.hypot(state.shepherd.x - goal.x, state.shepherd.y - goal.y) < 0.6)
  assert.equal(state.shepherd.dest, null)
  run(state, 1 / 60, () => ({ ...NO_INPUT, goto: { x: 30 + CORE.x, y: 40 + CORE.y } }))
  run(state, 1)
  run(state, 1 / 60, () => ({ ...NO_INPUT, goto: { x: state.shepherd.x, y: state.shepherd.y } }))
  assert.equal(state.shepherd.dest, null)
})

test('a tap on a wolf: the shepherd goes after it, the crook lands and the wolf runs for the forest', () => {
  const state = createDay({ day: 1, seed: 23 })
  state.started = true
  state.time = state.length * 0.6
  run(state, 0.1)
  const wolf = state.wolves[0]
  wolf.state = 'stalking'
  wolf.x = state.shepherd.x + 14
  wolf.y = state.shepherd.y - 14
  state.dogs[0].x = 10 + CORE.x
  state.dogs[0].y = 20 + CORE.y
  const events = run(state, 1 / 60, () => ({ ...NO_INPUT, chase: wolf.id }))
  events.push(...run(state, 6))
  assert.ok(events.some((e) => e.type === 'bonk' && e.wolf === wolf.id))
  assert.ok(['fleeing', 'waiting', 'warning'].includes(state.wolves[0].state as string))
  assert.ok(SHEPHERD_SCARE >= 3)
})
