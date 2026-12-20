import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SHEARS_BONUS, WOOL_PRICE } from './config.ts'
import type { DayResult } from './day.ts'
import { NEW_PROGRESS, buyUpgrade, canBuy, completeDay, lambsAfter, priceOf, shearCoins } from './economy.ts'

const result = (wool: number, home = 20): DayResult => ({ total: 20, home, ranAway: 20 - home, chased: 0, slippedIn: 0, wool, allHome: home === 20, stars: 2, milk: 0, cheese: 0, lambsHome: 0, herbs: 0, cabbageCost: 0, ramHome: false, ramWool: 0, goalMet: true, beforeDark: true, bonks: 0, villageWool: 0 })

test('shearing turns the fleece of the sheep that came home into coins', () => {
  assert.equal(shearCoins(result(10), []), 10 * WOOL_PRICE)
  assert.equal(shearCoins(result(10), ['shears']), Math.round(10 * WOOL_PRICE * SHEARS_BONUS))
})

test('finishing a day pays out, moves to the next day and keeps a history', () => {
  const { progress, earned } = completeDay(NEW_PROGRESS, result(7.5, 18))
  assert.equal(earned, Math.round(7.5 * WOOL_PRICE))
  assert.equal(progress.day, 2)
  assert.equal(progress.coins, earned)
  assert.deepEqual(progress.history[0], { day: 1, home: 18, total: 20, wool: 7.5, coins: earned, stars: 2 })
  assert.equal(NEW_PROGRESS.coins, 0)
})

test('an upgrade costs its price once and cannot be bought twice or on credit', () => {
  const rich = { ...NEW_PROGRESS, coins: 500 }
  const bought = buyUpgrade(rich, 'fence')
  assert.ok(bought)
  assert.equal(bought.coins, 500 - priceOf('fence'))
  assert.deepEqual(bought.upgrades, ['fence'])
  assert.equal(buyUpgrade(bought, 'fence'), null)
  assert.equal(canBuy({ ...NEW_PROGRESS, coins: priceOf('dog2') - 1 }, 'dog2'), false)
})

test('lambs join overnight on days 1 and 2, the flock holds after', () => {
  assert.equal(lambsAfter(1), 6)
  assert.equal(lambsAfter(2), 6)
  assert.equal(lambsAfter(3), 0)
})

test('prices pace the salaš: one day of good wool does not buy the cheapest upgrade', () => {
  // About 30 fleeces is a careful day 1 (tools/sim.ts); the first upgrade should take two days.
  assert.ok(shearCoins(result(30), []) < priceOf('shears'))
  assert.ok(shearCoins(result(30), []) * 2 >= priceOf('shears'))
  assert.ok(priceOf('dog2') > priceOf('fence'))
})
