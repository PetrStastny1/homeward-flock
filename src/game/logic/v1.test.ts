import assert from 'node:assert/strict'
import { test } from 'node:test'
import data from '../../content/levels.json' with { type: 'json' }
import { chapterDrafts, levelFromDraft } from './campaign.ts'
import { RAM_FLEECE, STEP, TRAVEL_BOOST } from './config.ts'
import { NO_INPUT, advance, cheeseFrom, createDay, step, type DayEvent, type DayInput } from './day.ts'
import type { LevelSpec } from './level.ts'
import { createLevelBot, levelBotInput } from './levelbot.ts'
import { buyBuilding, completeLevel, isOpen, newProgress, offers, takeGifts } from './progress.ts'
import { NO_BUILDINGS, PEN_CAPACITY, perksFor, rankOf } from './salas.ts'
import { migrateV1, readProgress } from '../storage/save.ts'

const LEVELS = (data as unknown as { levels: LevelSpec[] }).levels
const level = (id: number) => LEVELS[id - 1]
const gifts = (id: number) => perksFor({ ...NO_BUILDINGS, dairy: id >= 10 ? 1 : 0 })
const goto = (x: number, y: number): DayInput => ({ ...NO_INPUT, goto: { x, y } })

function run(state: ReturnType<typeof createDay>, seconds: number, input: (s: typeof state) => DayInput = () => NO_INPUT): DayEvent[] {
  const events: DayEvent[] = []
  const steps = Math.round(seconds / STEP)
  for (let i = 0; i < steps && !state.result; i++) step(state, input(state), events)
  return events
}

test('chapter 1: 20 levels, fairs on 5/10/15, the finale on 20, every level but the finale unlocks something', () => {
  assert.equal(LEVELS.length, 20)
  assert.deepEqual(LEVELS.filter((l) => l.fair).map((l) => l.id), [5, 10, 15])
  assert.equal(LEVELS[19].finale, true)
  for (const l of LEVELS.slice(0, 19)) assert.ok(l.unlock.length > 0, `level ${l.id} unlocks nothing`)
  // The file is what the recipe makes (only the measured numbers differ).
  const drafts = chapterDrafts()
  for (const l of LEVELS) {
    const d = levelFromDraft(l.id, drafts[l.id - 1])
    assert.equal(d.goal.type, l.goal.type)
    assert.equal(d.event, l.event)
    assert.equal(d.sheep, l.sheep)
  }
})

test('variety: no two levels in a row share goal and event; all goals and the three events appear; wolves vary', () => {
  for (let i = 1; i < LEVELS.length; i++) assert.ok(!(LEVELS[i].goal.type === LEVELS[i - 1].goal.type && LEVELS[i].event === LEVELS[i - 1].event), `levels ${i} and ${i + 1}`)
  assert.deepEqual([...new Set(LEVELS.map((l) => l.goal.type))].sort(), ['cheese', 'fog', 'herbs', 'home', 'lambs', 'ram', 'wool'])
  for (const e of ['fog', 'lamb', 'cabbage']) assert.ok(LEVELS.some((l) => l.event === e), e)
  assert.ok(new Set(LEVELS.map((l) => l.wolfTimes.join())).size >= 8)
  // Cheese goals come only once the dairy is a gift (won with level 9).
  assert.ok(LEVELS.filter((l) => l.goal.type === 'cheese').every((l) => l.id >= 10))
})

test('the bot check: every level is won by a careful player without bought upgrades in ≥ 80 % of runs', () => {
  for (const l of LEVELS) {
    assert.ok(l.check, `level ${l.id} has no bot check`)
    assert.ok(l.check!.bare >= 0.8, `level ${l.id}: ${l.check!.bare}`)
    assert.ok(l.bonusWool > 0)
  }
})

test('a level plays to the end with the careful bot and meets its goal (level 1, no upgrades)', () => {
  const state = createDay({ day: 1, seed: 1, level: level(1), perks: gifts(1) })
  const bot = createLevelBot(7, 'careful')
  while (!state.result) advance(state, 1 / 20, (s) => levelBotInput(bot, s))
  assert.equal(state.result.goalMet, true)
  assert.ok(state.result.stars >= 1)
})

test('a day is 3.5 minutes; grazing one spot gives less and less (local depletion)', () => {
  const l = level(1)
  assert.equal(l.length, 210)
  const state = createDay({ day: 1, seed: 1, level: l, perks: gifts(1) })
  const meadow = state.valley.patches.find((p) => p.quality >= 0.85 && p.kind === 'grass')!
  state.shepherd.x = meadow.x
  state.shepherd.y = meadow.y
  for (const s of state.sheep) {
    s.x = meadow.x + (s.id % 4) * 1.5 - 2
    s.y = meadow.y + Math.floor(s.id / 4) * 1.5 - 2
    s.wentOut = true
  }
  state.started = true
  state.recipe = { ...state.recipe, wolfTimes: [] }
  const wool = () => state.sheep.reduce((a, s) => a + s.wool, 0)
  run(state, 30)
  const first = wool()
  run(state, 30)
  const second = wool() - first
  run(state, 30)
  const third = wool() - first - second
  assert.ok(second < first * 0.85, `${first} then ${second}`)
  assert.ok(third < second, `${second} then ${third}`)
})

test('the drove road: on a long walk the flock closes up and keeps a faster pace', () => {
  const state = createDay({ day: 1, seed: 3, level: { ...level(1), wolfTimes: [] }, perks: gifts(1) })
  run(state, 0.5, () => goto(100, 90))
  let travel = 0
  let speed = 0
  let n = 0
  run(state, 12, (s) => {
    if (s.travel) travel++
    for (const sh of s.sheep) {
      speed += Math.hypot(sh.vx, sh.vy)
      n++
    }
    return NO_INPUT
  })
  assert.ok(travel > 300)
  assert.ok(speed / n > 4.6, `mean ${speed / n}`)
  assert.ok(TRAVEL_BOOST > 1)
})

test('a lost lamb: found by walking up to it, it follows the shepherd and counts at home', () => {
  const l = LEVELS.find((x) => x.goal.type === 'lambs')!
  const state = createDay({ day: l.id, seed: 1, level: { ...l, wolfTimes: [] }, perks: gifts(l.id) })
  const lamb = state.lambs[0]
  const events = run(state, 60, (s) => (s.lambs[0].state === 'lost' ? goto(lamb.x, lamb.y) : NO_INPUT))
  assert.ok(events.some((e) => e.type === 'lambFound'))
  assert.equal(state.lambs[0].state, 'following')
  run(state, 80, (s) => ({ ...NO_INPUT, home: !s.homing }))
  assert.equal(state.lambs[0].state, 'home')
})

test('herbs are picked by walking past; the cabbage costs coins while sheep are in it; fog rolls in and out', () => {
  const herbsLevel = LEVELS.find((x) => x.goal.type === 'herbs')!
  const h = createDay({ day: herbsLevel.id, seed: 1, level: { ...herbsLevel, wolfTimes: [] }, perks: gifts(herbsLevel.id) })
  const herb = h.valley.herbs[0]
  h.shepherd.x = herb.x + 1
  h.shepherd.y = herb.y
  const picked = run(h, 0.2, () => goto(herb.x, herb.y))
  assert.ok(picked.some((e) => e.type === 'herb'))

  const cabLevel = LEVELS.find((x) => x.event === 'cabbage')!
  const c = createDay({ day: cabLevel.id, seed: 1, level: { ...cabLevel, wolfTimes: [] }, perks: gifts(cabLevel.id) })
  const field = c.valley.cabbage!
  for (const sh of c.sheep.slice(2, 6)) {
    sh.x = (field.x0 + field.x1) / 2 + (sh.id - 4) * 2
    sh.y = (field.y0 + field.y1) / 2
  }
  c.started = true
  const bites = run(c, 2)
  assert.ok(c.cabbage > 0.5)
  assert.ok(bites.some((e) => e.type === 'cabbage'))

  const fogLevel = LEVELS.find((x) => x.event === 'fog')!
  const f = createDay({ day: fogLevel.id, seed: 1, level: { ...fogLevel, wolfTimes: [] }, perks: gifts(fogLevel.id) })
  f.started = true
  f.time = f.length * (fogLevel.fog!.from + 0.05)
  const on = run(f, 6)
  assert.ok(on.some((e) => e.type === 'fog' && e.on))
  assert.equal(f.fog, 1)
  f.time = f.length * fogLevel.fog!.to + 0.1
  run(f, 6)
  assert.equal(f.fog, 0)
})

test('clover gives milk; the dairy turns it into cheese (none without a dairy); the ram grows a show fleece only on alpine grass', () => {
  assert.equal(cheeseFrom(7, 0), 0)
  assert.equal(cheeseFrom(7, 1), 2)
  assert.equal(cheeseFrom(7, 3), 3)
  const cl = LEVELS.find((x) => x.goal.type === 'cheese')!
  const state = createDay({ day: cl.id, seed: 1, level: { ...cl, wolfTimes: [] }, perks: gifts(cl.id) })
  const clover = state.valley.patches.find((p) => p.kind === 'clover')!
  const alpine = state.valley.patches.find((p) => p.kind === 'alpine')!
  for (const s of state.sheep) {
    s.x = clover.x + (s.id % 5) * 1.6 - 3
    s.y = clover.y + Math.floor(s.id / 5) * 1.6 - 3
    s.wentOut = true
  }
  state.shepherd.x = clover.x
  state.shepherd.y = clover.y
  state.started = true
  run(state, 25)
  assert.ok(state.sheep.reduce((a, s) => a + s.milk, 0) > 3)

  const rl = LEVELS.find((x) => x.goal.type === 'ram')!
  const r = createDay({ day: rl.id, seed: 1, level: { ...rl, wolfTimes: [] }, perks: gifts(rl.id) })
  const ram = r.sheep.find((s) => s.kind === 'ram')!
  const top = r.valley.patches.find((p) => p.kind === 'alpine')!
  r.shepherd.x = top.x
  r.shepherd.y = top.y
  ram.x = top.x + 2
  ram.y = top.y
  ram.wentOut = true
  r.started = true
  run(r, 25)
  assert.ok(ram.wool >= RAM_FLEECE, `ram ${ram.wool}`)
  assert.ok(alpine.quality > 1)
})

test('progress: a won level banks stars, coins, XP and unlocks; a lost one pays the wool but opens nothing', () => {
  let p = newProgress()
  assert.equal(isOpen(p, 2), false)
  const state = createDay({ day: 1, seed: 1, level: level(1), perks: gifts(1) })
  const bot = createLevelBot(7, 'careful')
  while (!state.result) advance(state, 1 / 20, (s) => levelBotInput(bot, s))
  const won = completeLevel(p, LEVELS, level(1), state.result)
  assert.ok(won.payout.coins > 0)
  assert.ok(won.payout.xp > 40)
  assert.deepEqual(won.payout.unlocked, level(1).unlock)
  assert.equal(isOpen(won.progress, 2), true)
  const lost = completeLevel(p, LEVELS, level(2), { ...state.result, goalMet: false, stars: 0 })
  assert.equal(isOpen(lost.progress, 3), false)
  assert.ok(lost.payout.coins > 0)
  p = won.progress
  // Replaying with fewer stars keeps the best.
  const again = completeLevel(p, LEVELS, level(1), { ...state.result, stars: 1 })
  assert.equal(again.progress.stars[0], Math.max(1, state.result.stars))
})

test('the salaš: tiers open with levels and rank, cost coins once; the dairy is a gift; pens grow the own flock', () => {
  let p = { ...newProgress(), coins: 5000 }
  assert.equal(buyBuilding(p, LEVELS, 'shed'), null, 'nothing before level 1 is won')
  p = { ...p, stars: [1] }
  const shed = buyBuilding(p, LEVELS, 'shed')!
  assert.equal(shed.buildings.shed, 1)
  assert.equal(shed.coins, 5000 - 110)
  assert.equal(buyBuilding({ ...shed, stars: Array(8).fill(1) }, LEVELS, 'shed'), null, 'tier 2 needs rank 3')
  const ranked = { ...shed, stars: Array(8).fill(1), xp: 1000 }
  assert.ok(rankOf(ranked.xp) >= 3)
  assert.equal(buyBuilding(ranked, LEVELS, 'shed')!.buildings.shed, 2)
  const nine = takeGifts({ ...newProgress(), stars: Array(9).fill(1) }, LEVELS)
  assert.equal(nine.buildings.dairy, 1)
  assert.ok(offers(nine, LEVELS).every((o) => o.kind === 'cosmetic' || o.price > 0 || o.state === 'owned' || o.id === 'dairy'))
  // Pens: lambs join after a won level, up to the pens' capacity.
  const full = { ...newProgress(), buildings: { ...NO_BUILDINGS, pens: 1 }, flock: PEN_CAPACITY[1] }
  const state = createDay({ day: 1, seed: 1, level: level(1), perks: gifts(1) })
  const result = { ...(state.result ?? { total: 12, home: 12, ranAway: 0, chased: 0, slippedIn: 0, wool: 6, allHome: true, stars: 2, milk: 0, cheese: 0, lambsHome: 0, herbs: 0, cabbageCost: 0, ramHome: false, ramWool: 0, goalMet: true, beforeDark: true, bonks: 0, villageWool: 0 }) }
  assert.equal(completeLevel(full, LEVELS, level(1), result).progress.flock, PEN_CAPACITY[1])
  assert.equal(completeLevel({ ...full, flock: 12 }, LEVELS, level(1), result).progress.flock, 13)
})

test('save v2: the prototype save migrates (coins kept, upgrades become first tiers), odd values are cleaned', () => {
  const m = migrateV1({ progress: { day: 9, coins: 812, upgrades: ['shears', 'fence', 'dog2'], history: [] }, sound: false, locale: 'cs', settings: { zoom: 'far' } })
  assert.equal(m.progress.coins, 812)
  assert.deepEqual(m.progress.buildings, { ...NO_BUILDINGS, shed: 1, fences: 1, kennel: 1 })
  assert.equal(m.locale, 'cs')
  assert.equal(m.settings.zoom, 'far')
  assert.equal(m.settings.sfx, 0)
  const clean = readProgress({ coins: -5, stars: [3, 9, 'x' as unknown as number], buildings: { shed: 7 } as never, hat: 'hatBlack', cosmetics: [] })
  assert.equal(clean.coins, 0)
  assert.deepEqual(clean.stars, [3, 3, 0])
  assert.equal(clean.buildings.shed, 3)
  assert.equal(clean.hat, null, 'a hat not owned is not worn')
})
