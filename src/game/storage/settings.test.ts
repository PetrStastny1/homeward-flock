import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSettings } from './save.ts'

test('settings: joystick by default, tap kept, anything else falls back to the joystick', () => {
  assert.equal(readSettings(undefined).controls, 'joystick')
  assert.equal(readSettings({ controls: 'tap' }).controls, 'tap')
  assert.equal(readSettings({ controls: 'mouse' as never }).controls, 'joystick')
})

test('settings: the remembered quality step is an index in range, or null', () => {
  assert.equal(readSettings(undefined).quality, null)
  assert.equal(readSettings({ quality: 2 }).quality, 2)
  for (const bad of [-1, 9, 1.5, '2']) assert.equal(readSettings({ quality: bad as never }).quality, null)
})
