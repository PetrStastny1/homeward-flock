import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDay, NO_INPUT, step } from './day.ts'

/** look2: the collie rests (and the view shows it lying) while the shepherd stands among a calm, grazing flock. */
function calmDay() {
  const state = createDay({ day: 1, seed: 7 })
  state.started = true
  for (const w of state.wolves) w.state = 'waiting'
  const sh = state.shepherd
  sh.x = 100
  sh.y = 150
  state.sheep.forEach((s, i) => {
    s.x = 100 + Math.cos(i * 2.4) * (2 + (i % 4))
    s.y = 146 + Math.sin(i * 2.4) * (2 + (i % 4))
    s.wentOut = true
  })
  state.dogs[0].x = 108
  state.dogs[0].y = 142
  return state
}

test('dog: rests by a calm flock while the shepherd stands', () => {
  const state = calmDay()
  for (let i = 0; i < 180; i++) step(state, NO_INPUT, [])
  const d = state.dogs[0]
  assert.ok(Math.hypot(d.vx, d.vy) < 0.3, `dog still moving at ${Math.hypot(d.vx, d.vy).toFixed(2)} m/s`)
})

test('dog: gets up and circles again when the shepherd walks on', () => {
  const state = calmDay()
  for (let i = 0; i < 180; i++) step(state, NO_INPUT, [])
  let fastest = 0
  for (let i = 0; i < 300; i++) {
    step(state, { ...NO_INPUT, dir: { x: 0, y: -1 } }, [])
    fastest = Math.max(fastest, Math.hypot(state.dogs[0].vx, state.dogs[0].vy))
  }
  assert.ok(fastest > 1, `dog never moved (${fastest.toFixed(2)} m/s)`)
})
