import type { DayResult } from './day.ts'
import type { LevelSpec, UnlockId } from './level.ts'
import { BUILDINGS, CHEESE_PRICE, COSMETICS, HERB_PRICE, NO_BUILDINGS, PEN_CAPACITY, PEN_LAMBS, SHED_PRICE, STAR_COINS, VILLAGE_SHARE, rankOf, unlockTarget, type BuildingId, type Buildings, type CosmeticId } from './salas.ts'

/**
 * v1 progress (save v2): the best stars per level, the salaš, the shepherd's XP, the own flock, coins and the
 * cosmetics. Pure functions; the app persists the object (storage/save.ts).
 */
export interface Progress2 {
  version: 2
  coins: number
  /** Best stars per level id − 1 (0 = not won yet). */
  stars: number[]
  buildings: Buildings
  xp: number
  /** The player's own sheep (lambs from the pens and the lambs found join it). */
  flock: number
  cosmetics: CosmeticId[]
  hat: CosmeticId | null
  cloak: CosmeticId | null
  /** The level the map was last on (the next to play). */
  current: number
  /** Totals for the results and the docs. */
  totals: { wool: number; cheese: number; lambs: number; days: number }
}

export const START_FLOCK = 12

export function newProgress(): Progress2 {
  return { version: 2, coins: 0, stars: [], buildings: { ...NO_BUILDINGS }, xp: 0, flock: START_FLOCK, cosmetics: [], hat: null, cloak: null, current: 1, totals: { wool: 0, cheese: 0, lambs: 0, days: 0 } }
}

export function starsOf(p: Progress2, level: number): number {
  return p.stars[level - 1] ?? 0
}

/** Level 1 is open; every later level opens when the one before it has a star. */
export function isOpen(p: Progress2, level: number): boolean {
  return level === 1 || starsOf(p, level - 1) >= 1
}

/** The first level without a star (the one the map points at), capped at the chapter's end. */
export function nextLevel(p: Progress2, count: number): number {
  for (let i = 1; i <= count; i++) if (starsOf(p, i) === 0) return i
  return count
}

export function totalStars(p: Progress2): number {
  return p.stars.reduce((a, b) => a + (b ?? 0), 0)
}

/** Everything the won levels have unlocked. */
export function unlocked(p: Progress2, levels: readonly LevelSpec[]): Set<UnlockId> {
  const out = new Set<UnlockId>()
  for (const l of levels) if (starsOf(p, l.id) >= 1) for (const u of l.unlock) out.add(u)
  return out
}

export type Offer =
  | { kind: 'building'; id: BuildingId; tier: number; price: number; rank: number; state: 'owned' | 'buy' | 'locked-rank' | 'locked-level' | 'poor' }
  | { kind: 'cosmetic'; id: CosmeticId; price: number; state: 'owned' | 'buy' | 'locked-level' | 'poor' }

/** Next tier of each building, and each cosmetic, with what stands in the way. */
export function offers(p: Progress2, levels: readonly LevelSpec[]): Offer[] {
  const open = unlocked(p, levels)
  const rank = rankOf(p.xp)
  const out: Offer[] = []
  for (const b of BUILDINGS) {
    const have = p.buildings[b.id]
    const tier = Math.min(b.tiers.length, have + 1)
    const t = b.tiers[tier - 1]
    const id = `${b.id}${tier}` as UnlockId
    const state = have >= b.tiers.length ? 'owned' : !open.has(id) ? 'locked-level' : rank < t.rank ? 'locked-rank' : p.coins < t.price ? 'poor' : 'buy'
    out.push({ kind: 'building', id: b.id, tier, price: t.price, rank: t.rank, state })
  }
  for (const c of COSMETICS) {
    const state = p.cosmetics.includes(c.id) ? 'owned' : !open.has(c.id) ? 'locked-level' : p.coins < c.price ? 'poor' : 'buy'
    out.push({ kind: 'cosmetic', id: c.id, price: c.price, state })
  }
  return out
}

export function buyBuilding(p: Progress2, levels: readonly LevelSpec[], id: BuildingId): Progress2 | null {
  const o = offers(p, levels).find((x) => x.kind === 'building' && x.id === id)
  if (!o || o.state !== 'buy') return null
  return { ...p, coins: p.coins - o.price, buildings: { ...p.buildings, [id]: p.buildings[id] + 1 } }
}

export function buyCosmetic(p: Progress2, levels: readonly LevelSpec[], id: CosmeticId): Progress2 | null {
  const o = offers(p, levels).find((x) => x.kind === 'cosmetic' && x.id === id)
  if (!o || o.state !== 'buy') return null
  const next = { ...p, coins: p.coins - o.price, cosmetics: [...p.cosmetics, id] }
  if (id.startsWith('hat')) next.hat = id
  else if (id.startsWith('cloak')) next.cloak = id
  return next
}

/** Gifts (price 0, like the first dairy) are taken as soon as they are unlocked. */
export function takeGifts(p: Progress2, levels: readonly LevelSpec[]): Progress2 {
  let next = p
  for (const u of unlocked(p, levels)) {
    const t = unlockTarget(u)
    if (!('building' in t)) continue
    const b = BUILDINGS.find((x) => x.id === t.building)!
    if (b.tiers[t.tier - 1].price === 0 && next.buildings[t.building] === t.tier - 1) next = { ...next, buildings: { ...next.buildings, [t.building]: t.tier } }
  }
  return next
}

export interface Payout {
  /** Coins for the stars won for the first time. */
  stars: number
  wool: number
  cheese: number
  herbs: number
  cabbage: number
  coins: number
  xp: number
  newStars: number
  lambsBorn: number
  lambsFound: number
  rankBefore: number
  rankAfter: number
  /** Unlocks this result opened for the first time. */
  unlocked: UnlockId[]
}

/** Coins for a day: fleece by the shed's price (village fleece at half), cheese, herbs, minus the cabbage. */
export function coinsFor(result: DayResult, b: Buildings): { wool: number; cheese: number; herbs: number; cabbage: number; total: number } {
  const price = SHED_PRICE[Math.min(3, b.shed)]
  const ownWool = result.wool - result.villageWool
  const wool = Math.round((ownWool + result.villageWool * VILLAGE_SHARE) * price)
  const cheese = result.cheese * CHEESE_PRICE
  const herbs = result.herbs * HERB_PRICE
  const cabbage = result.cabbageCost
  return { wool, cheese, herbs, cabbage, total: Math.max(0, wool + cheese + herbs - cabbage) }
}

/** Banks a played level: coins, XP, best stars, lambs into the own flock, gifts. A lost level still pays the wool. */
export function completeLevel(p: Progress2, levels: readonly LevelSpec[], level: LevelSpec, result: DayResult): { progress: Progress2; payout: Payout } {
  const before = starsOf(p, level.id)
  const newStars = Math.max(0, result.stars - before)
  const day = coinsFor(result, p.buildings)
  const coins = { ...day, stars: newStars * STAR_COINS, total: day.total + newStars * STAR_COINS }
  const xp = 20 + newStars * 40 + Math.round(result.wool * 2) + result.cheese * 6 + result.lambsHome * 15 + result.herbs * 5 + result.bonks * 10
  const openBefore = unlocked(p, levels)
  const stars = [...p.stars]
  while (stars.length < level.id) stars.push(0)
  stars[level.id - 1] = Math.max(before, result.stars)
  const cap = PEN_CAPACITY[Math.min(3, p.buildings.pens)]
  const lambsBorn = result.goalMet ? Math.max(0, Math.min(PEN_LAMBS[Math.min(3, p.buildings.pens)], cap - p.flock)) : 0
  const lambsFound = Math.max(0, Math.min(result.lambsHome, cap - p.flock - lambsBorn))
  let next: Progress2 = {
    ...p,
    coins: p.coins + coins.total,
    stars,
    xp: p.xp + xp,
    flock: p.flock + lambsBorn + lambsFound,
    current: result.goalMet ? Math.min(levels.length, level.id + 1) : level.id,
    totals: { wool: p.totals.wool + Math.round(result.wool * 10) / 10, cheese: p.totals.cheese + result.cheese, lambs: p.totals.lambs + result.lambsHome, days: p.totals.days + 1 },
  }
  next = takeGifts(next, levels)
  const openAfter = unlocked(next, levels)
  return {
    progress: next,
    payout: { ...coins, coins: coins.total, xp, newStars, lambsBorn, lambsFound, rankBefore: rankOf(p.xp), rankAfter: rankOf(next.xp), unlocked: [...openAfter].filter((u) => !openBefore.has(u)) },
  }
}
