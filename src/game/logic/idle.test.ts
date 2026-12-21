import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SHEAR_SPOT, advanceIdle, createIdle, currentQuest, guide, toSave, type IdleEvent, type IdleState } from './idle.ts'
import { idleBotInput } from './idlebot.ts'

function run(state: IdleState, seconds: number, input = (s: IdleState) => idleBotInput(s)): IdleEvent[] {
  const events: IdleEvent[] = []
  for (let i = 0; i < seconds * 10; i++) events.push(...advanceIdle(state, 0.1, input(state)))
  return events
}

test('a new salaš: four sheep in the paddock, three ready to shear, the first quest and the guide at the shearing spot', () => {
  const s = createIdle(7)
  assert.equal(s.day.sheep.length, 4)
  assert.equal(s.day.sheep.filter((x) => x.wool >= 1).length, 3)
  assert.equal(s.carry.length, 0)
  assert.equal(currentQuest(s)?.kind, 'shear')
  assert.deepEqual(guide(s), SHEAR_SPOT)
})

test('the ready sheep come to the shearing spot on their own', () => {
  const s = createIdle(7)
  s.day.shepherd.x = 70
  s.day.shepherd.y = 255
  run(s, 6, () => ({ dir: null }))
  const near = s.day.sheep.filter((x) => x.wool >= 1 && Math.hypot(x.x - SHEAR_SPOT.x, x.y - SHEAR_SPOT.y) < 6)
  assert.ok(near.length >= 3, `${near.length} at the spot`)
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
  s.day.shepherd.x = SHEAR_SPOT.x
  s.day.shepherd.y = SHEAR_SPOT.y
  const events = run(s, 3, () => ({ dir: null }))
  assert.equal(s.carry.length, 4)
  assert.ok(events.some((e) => e.type === 'full'))
})

test('waves: a wolf nobody stops takes a sheep; the shepherd beside it drives it off and the wave pays', () => {
  const alone = createIdle(3)
  alone.questIndex = 4
  alone.wave.next = 0.1
  alone.day.shepherd.x = 64
  alone.day.shepherd.y = 256
  const events = run(alone, 60, () => ({ dir: null }))
  assert.ok(events.some((e) => e.type === 'waveStart'))
  assert.ok(events.some((e) => e.type === 'sheepLost'))
  const guarded = createIdle(3)
  guarded.questIndex = 4
  guarded.wave.next = 0.1
  const coins = guarded.coins
  const saved = run(guarded, 40, (s) => {
    const w = s.day.wolves.find((x) => x.state === 'stalking' || x.state === 'herding')
    if (!w) return { dir: null }
    const dx = w.x - s.day.shepherd.x
    const dy = w.y - s.day.shepherd.y
    const d = Math.hypot(dx, dy) || 1
    return { dir: { x: dx / d, y: dy / d } }
  })
  assert.ok(saved.some((e) => e.type === 'hit' && e.by === 'shepherd'))
  assert.ok(saved.some((e) => e.type === 'wolfScared'))
  assert.ok(saved.some((e) => e.type === 'waveCleared'))
  assert.ok(!saved.some((e) => e.type === 'sheepLost'))
  assert.ok(guarded.coins > coins)
})

test('the quests teach the loop in order and pay out', () => {
  const s = createIdle(7)
  const events = run(s, 40)
  const done = events.filter((e) => e.type === 'questDone').map((e) => (e.type === 'questDone' ? e.quest.kind : ''))
  assert.deepEqual(done.slice(0, 5), ['shear', 'spin', 'pickYarn', 'sell', 'cash'])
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

test('the salaš bot buys something about every half minute, reaches the dairy and then the bridge within 30 minutes', () => {
  const s = createIdle(7)
  let dairyAt = -1
  let bought = 0
  for (let t = 0; t < 30 * 60 && !s.bridge; t += 10) {
    bought += run(s, 0).length

    bought += run(s, 10).filter((e) => e.type === 'bought').length
    if (dairyAt < 0 && s.stations[1].built) dairyAt = s.time
  }
  assert.ok(s.time / bought < 45, `${bought} purchases in ${s.time.toFixed(0)} s`)
  assert.ok(dairyAt > 0 && dairyAt < 15 * 60, `dairy at ${dairyAt.toFixed(0)} s`)
  assert.ok(s.bridge, `bridge not bought by ${s.time.toFixed(0)} s`)
  assert.ok(s.sold.cheese > 0)
})
