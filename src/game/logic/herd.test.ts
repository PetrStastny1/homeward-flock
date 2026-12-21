import assert from 'node:assert/strict'
import { test } from 'node:test'
import data from '../../content/levels.json' with { type: 'json' }
import { createDay, step, NO_INPUT, type DayEvent, type DayInput, type DayState } from './day.ts'
import { herdLevels } from './herdCampaign.ts'
import { herdInput } from './herdbot.ts'
import type { LevelSpec } from './level.ts'
import { NO_BUILDINGS, perksFor } from './salas.ts'

const LEVELS = herdLevels((data as unknown as { levels: LevelSpec[] }).levels)

function day(id: number, seedOffset = 0): DayState {
  const level = { ...LEVELS[id - 1], seed: LEVELS[id - 1].seed + seedOffset }
  return createDay({ day: id, seed: level.seed, level, perks: perksFor(NO_BUILDINGS) })
}

function play(state: DayState, input: (s: DayState) => DayInput, seconds = Infinity): DayEvent[] {
  const events: DayEvent[] = []
  for (let i = 0; !state.result && i < seconds * 60; i++) step(state, input(state), events)
  return events
}

test('a herding day starts out on the pasture with the flock in its groups and nobody in the pen', () => {
  const state = day(2)
  assert.equal(state.herd, true)
  assert.equal(state.sheep.length, 10)
  assert.ok(state.sheep.every((s) => s.state === 'out' && s.y < state.valley.gate.y - 30))
  assert.ok(Math.hypot(state.shepherd.x - 100, state.shepherd.y - 160) < 1)
})

test('sheep move away from the shepherd instead of following him', () => {
  const state = day(1)
  const sh = state.shepherd
  const before = state.sheep.reduce((a, s) => a + Math.hypot(s.x - sh.x, s.y - sh.y), 0) / state.sheep.length
  const startY = state.sheep.reduce((a, s) => a + s.y, 0) / state.sheep.length
  // He walks straight at the group.
  play(state, () => ({ ...NO_INPUT, dir: { x: 0, y: 1 } }), 5)
  const meanY = state.sheep.reduce((a, s) => a + s.y, 0) / state.sheep.length
  assert.ok(meanY > startY + 8, `group pushed down the valley (mean y ${startY.toFixed(1)} → ${meanY.toFixed(1)})`)
  const after = state.sheep.reduce((a, s) => a + Math.hypot(s.x - state.shepherd.x, s.y - state.shepherd.y), 0) / state.sheep.length
  assert.ok(after > 3, `they keep ahead of him (${before.toFixed(1)} → ${after.toFixed(1)} m)`)
})

test('left alone, the sheep stay out and the time runs out without a star', () => {
  const state = day(1)
  play(state, (s) => (s.started ? NO_INPUT : { ...NO_INPUT, dir: { x: 0.01, y: 0 } }))
  assert.ok(state.result)
  assert.equal(state.result.home, 0)
  assert.equal(state.result.stars, 0)
})

test('a wolf nobody stops drives sheep off into the forest', () => {
  const state = day(3)
  // He stands far away at the edge of the valley.
  play(state, (s) => (s.time < 2 ? { ...NO_INPUT, dir: { x: -1, y: 0 } } : NO_INPUT))
  assert.ok(state.result)
  assert.ok(state.result.chased >= 1, `taken by the wolf: ${state.result.chased}`)
})

test('the herding bot pens the flock on every level in time (a quick and a slow reaction)', () => {
  for (const level of LEVELS) {
    for (const react of [0, 2]) {
      const state = day(level.id, react * 101)
      play(state, (s) => herdInput(s, react))
      assert.ok(state.result?.goalMet, `level ${level.id} react ${react}: ${state.result?.home}/${level.goal.target} in ${state.time.toFixed(0)} s`)
    }
  }
})
