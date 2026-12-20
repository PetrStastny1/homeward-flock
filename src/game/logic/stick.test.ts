import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDay, NO_INPUT, step, type DayEvent, type DayInput } from './day.ts'
import { knobOffset, padDir, stickDir, STICK_DEAD_ZONE, STICK_RADIUS, tilt } from './stick.ts'

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`)

test('stick: inside the dead zone nothing moves; past it the tilt starts from zero', () => {
  assert.equal(stickDir(0, 0), null)
  assert.equal(stickDir(STICK_RADIUS * STICK_DEAD_ZONE * 0.9, 0), null)
  const just = stickDir(STICK_RADIUS * (STICK_DEAD_ZONE + 0.01), 0)!
  assert.ok(just.x > 0 && just.x < 0.05, `${just.x}`)
})

test('stick: full tilt is length 1 however far the thumb goes; direction is kept', () => {
  const full = stickDir(0, -STICK_RADIUS * 3)!
  near(full.x, 0)
  near(full.y, -1)
  const diag = stickDir(STICK_RADIUS, STICK_RADIUS)!
  near(Math.hypot(diag.x, diag.y), 1)
  near(diag.x, diag.y)
})

test('stick: half way past the dead zone is half speed', () => {
  const r = STICK_RADIUS * (STICK_DEAD_ZONE + (1 - STICK_DEAD_ZONE) / 2)
  const half = stickDir(-r, 0)!
  near(half.x, -0.5)
  near(half.y, 0)
})

test('gamepad: the same mapping on axes with a wider dead zone', () => {
  assert.equal(padDir(0.15, -0.1), null)
  const p = padDir(1, 0)!
  near(p.x, 1)
  near(tilt(0.6, 0.8, 0)!.y, 0.8)
})

test('knob: follows the thumb, held inside the ring', () => {
  assert.deepEqual(knobOffset(10, -20), { x: 10, y: -20 })
  const k = knobOffset(STICK_RADIUS * 4, 0)
  near(k.x, STICK_RADIUS)
  near(k.y, 0)
})

/** Walks the shepherd 2 s with one direction input on an open meadow and returns the distance covered. */
function walk(dir: { x: number; y: number } | null): number {
  const state = createDay({ day: 1, seed: 7 })
  for (const w of state.wolves) w.state = 'waiting'
  const meadow = state.valley.patches.reduce((a, b) => (b.quality > a.quality ? b : a))
  state.shepherd.x = meadow.x
  state.shepherd.y = meadow.y
  const from = { x: state.shepherd.x, y: state.shepherd.y }
  const events: DayEvent[] = []
  const input: DayInput = { ...NO_INPUT, dir }
  for (let i = 0; i < 120; i++) step(state, input, events)
  return Math.hypot(state.shepherd.x - from.x, state.shepherd.y - from.y)
}

test('day: stick tilt scales the walking speed; keys (length ≥ 1) walk at full speed', () => {
  const full = walk({ x: 1, y: 0 })
  const half = walk(stickDir(STICK_RADIUS * (STICK_DEAD_ZONE + (1 - STICK_DEAD_ZONE) / 2), 0))
  const keysDiagonal = walk({ x: 1, y: -1 })
  assert.ok(full > 8, `full ${full}`)
  assert.ok(half > full * 0.4 && half < full * 0.6, `half ${half} vs full ${full}`)
  near(keysDiagonal, full, 0.6)
})

test('day: a stick resting in the dead zone does not start the day', () => {
  const state = createDay({ day: 1, seed: 7 })
  const events: DayEvent[] = []
  step(state, { ...NO_INPUT, dir: stickDir(2, 1) }, events)
  assert.equal(state.started, false)
})
