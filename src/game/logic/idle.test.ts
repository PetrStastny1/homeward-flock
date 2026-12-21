import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advanceIdle, createIdle, guide, toSave, type IdleEvent, type IdleState } from './idle.ts'
import { idleBotInput } from './idlebot.ts'

function run(state: IdleState, seconds: number, input = (s: IdleState) => idleBotInput(s)): IdleEvent[] {
  const events: IdleEvent[] = []
  for (let i = 0; i < seconds * 10; i++) events.push(...advanceIdle(state, 0.1, input(state)))
  return events
}

test('a new salaš: four sheep in the meadow, three ready to shear, an empty basket, the guide on a sheep', () => {
  const s = createIdle(7)
  assert.equal(s.day.sheep.length, 4)
  assert.equal(s.day.sheep.filter((x) => x.wool >= 1).length, 3)
  assert.equal(s.carry.length, 0)
  assert.equal(guide(s)?.step, 'sheep')
})

test('the loop: shear, spin, sell and the first ring within a minute', () => {
  const s = createIdle(7)
  const events = run(s, 60)
  for (const type of ['shear', 'drop', 'made', 'pick', 'sold', 'cash', 'bought'] as const) assert.ok(events.some((e) => e.type === type), `no ${type}`)
  assert.ok(s.day.sheep.length >= 6, 'the +2 sheep ring was bought')
})

test('a full basket takes no more', () => {
  const s = createIdle(7)
  for (const sh of s.day.sheep) sh.wool = 1
  s.carry = ['wool', 'wool', 'wool', 'wool']
  const sheep = s.day.sheep[0]
  s.day.shepherd.x = sheep.x
  s.day.shepherd.y = sheep.y
  const events = run(s, 0.5, () => ({ dir: null }))
  assert.equal(s.carry.length, 4)
  assert.ok(events.some((e) => e.type === 'full'))
})

test('a wolf nobody stops takes a sheep; the shepherd next to it chases it off', () => {
  const alone = createIdle(3)
  alone.nextWolf = 0.1
  alone.day.shepherd.x = 60
  alone.day.shepherd.y = 255
  const events = run(alone, 40, () => ({ dir: null }))
  assert.ok(events.some((e) => e.type === 'sheepLost'))
  const guarded = createIdle(3)
  guarded.nextWolf = 0.1
  const saved = run(guarded, 40, (s) => {
    const w = s.day.wolves.find((x) => x.state === 'stalking' || x.state === 'herding')
    if (!w) return { dir: null }
    const dx = w.x - s.day.shepherd.x
    const dy = w.y - s.day.shepherd.y
    const d = Math.hypot(dx, dy) || 1
    return { dir: { x: dx / d, y: dy / d } }
  })
  assert.ok(saved.some((e) => e.type === 'wolfScared' && e.by === 'shepherd'))
  assert.ok(!saved.some((e) => e.type === 'sheepLost'))
})

test('the save keeps coins, rings and the flock', () => {
  const s = createIdle(7)
  run(s, 240)
  const save = toSave(s)
  const back = createIdle(7, save)
  assert.equal(Math.floor(back.coins), save.coins)
  for (const o of back.offers) assert.equal(o.level, save.levels[o.id] ?? 0)
  assert.equal(back.day.sheep.filter((x) => x.state !== 'gone').length, save.sheep)
  assert.equal(back.basket, s.basket)
  assert.equal(back.stations[1].built, s.stations[1].built)
})

test('the salaš bot reaches the dairy and then the bridge (the end of the prototype) within 35 minutes', () => {
  const s = createIdle(7)
  let dairyAt = -1
  for (let t = 0; t < 35 * 60 && !s.bridge; t += 10) {
    run(s, 10)
    if (dairyAt < 0 && s.stations[1].built) dairyAt = s.time
  }
  assert.ok(dairyAt > 0 && dairyAt < 15 * 60, `dairy at ${dairyAt.toFixed(0)} s`)
  assert.ok(s.bridge, `bridge not bought by ${s.time.toFixed(0)} s`)
  assert.ok(s.sold.cheese > 0)
})
