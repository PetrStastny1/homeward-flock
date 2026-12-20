import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createThumbBot, thumbInput } from './bot.ts'
import { DOG_SPEED, SHEPHERD_SPEED, SHEPHERD_SPRINT, WOLF_APPROACH_SPEED, WOLF_WARNING } from './config.ts'
import { advance, createDay, NO_INPUT, step, type DayEvent, type DayInput, type DayState } from './day.ts'
import { restoreDay, snapshotDay } from './snapshot.ts'
import { tileIndex } from './valley.ts'
import { wolfEta } from './wolves.ts'

function run(state: DayState, seconds: number, input: (s: DayState) => DayInput = () => NO_INPUT): DayEvent[] {
  const events: DayEvent[] = []
  for (let i = 0; i < Math.round(seconds * 60) && !state.result; i++) step(state, input(state), events)
  return events
}

test('a day saved mid-way and restored plays on exactly like the original', () => {
  const state = createDay({ day: 2, seed: 77 })
  const bot = createThumbBot(77)
  while (state.time < 40) advance(state, 1 / 30, (s) => thumbInput(bot, s))
  const snap = JSON.parse(JSON.stringify(snapshotDay(state)))
  const copy = restoreDay(snap)!
  assert.ok(copy)
  // The snapshot keeps grass to a thousandth: put the original on the same footing.
  for (let i = 0; i < state.valley.grass.length; i++) state.valley.grass[i] = Math.round(state.valley.grass[i] * 1000) / 1000
  const walk = (s: DayState): DayInput => ({ target: null, dir: null, whistle: false, sendDog: null, goto: s.time < 40.1 ? { x: s.shepherd.x + 10, y: s.shepherd.y - 12 } : null })
  run(state, 20, walk)
  run(copy, 20, walk)
  assert.equal(JSON.stringify(copy.sheep), JSON.stringify(state.sheep))
  assert.equal(copy.rand(), state.rand())
})

test('a snapshot from another shape is refused, not half-loaded', () => {
  assert.equal(restoreDay({ version: 2 } as never), null)
})

test('grazed grass grows back', () => {
  const state = createDay({ day: 1, seed: 3 })
  state.started = true
  const i = tileIndex(state.valley, 100, 120)
  state.valley.grass[i] = 0.1
  run(state, 20, () => ({ target: null, dir: { x: 0, y: 0.0001 }, whistle: false, sendDog: null }))
  assert.ok(state.valley.grass[i] > 0.25, `${state.valley.grass[i]}`)
})

test('a wolf gives a 6–8 s heads-up and trots in slower than the shepherd sprints; the dog is faster still', () => {
  assert.ok(WOLF_WARNING >= 6 && WOLF_WARNING <= 8)
  assert.ok(WOLF_APPROACH_SPEED < SHEPHERD_SPEED * SHEPHERD_SPRINT)
  assert.ok(DOG_SPEED > SHEPHERD_SPEED * SHEPHERD_SPRINT)
  const state = createDay({ day: 3, seed: 11 })
  state.started = true
  state.time = state.length * 0.6 - 0.05
  run(state, 0.2)
  const wolf = state.wolves[0]
  assert.equal(wolf.state, 'warning')
  assert.ok(wolfEta(state, wolf) > WOLF_WARNING, `${wolfEta(state, wolf)}`)
})
