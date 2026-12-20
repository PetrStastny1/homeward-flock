import { HOME_MEADOW_RADIUS } from './config.ts'
import type { Perks } from './goals.ts'
import type { UnlockId } from './level.ts'

/**
 * v1 salaš: tiered buildings that stand by the pen in the valley and change the pasture, the shepherd's rank,
 * and the cosmetic hats and cloaks. Levels unlock things (a tier is offered once the level that brings it is
 * won), the rank gates the stronger tiers, coins pay. Stars are never spent.
 */

export type BuildingId = 'shed' | 'pens' | 'kennel' | 'fences' | 'dairy' | 'bridge'
export type CosmeticId = 'hatBlack' | 'hatStraw' | 'hatGreen' | 'cloakBlue' | 'cloakOchre' | 'bellGold'

export interface Tier {
  price: number
  /** Shepherd rank needed. */
  rank: number
}

export const BUILDINGS: readonly { id: BuildingId; tiers: readonly Tier[] }[] = [
  { id: 'shed', tiers: [{ price: 110, rank: 1 }, { price: 340, rank: 3 }, { price: 720, rank: 6 }] },
  { id: 'pens', tiers: [{ price: 90, rank: 1 }, { price: 300, rank: 3 }, { price: 640, rank: 6 }] },
  { id: 'kennel', tiers: [{ price: 200, rank: 2 }, { price: 420, rank: 4 }, { price: 780, rank: 7 }] },
  { id: 'fences', tiers: [{ price: 140, rank: 1 }, { price: 360, rank: 4 }, { price: 620, rank: 6 }] },
  // The dairy's first tier is a gift with the clover meadow (cheese goals must be playable without buying).
  { id: 'dairy', tiers: [{ price: 0, rank: 1 }, { price: 400, rank: 4 }, { price: 760, rank: 7 }] },
  { id: 'bridge', tiers: [{ price: 320, rank: 2 }] },
]

export const COSMETICS: readonly { id: CosmeticId; price: number }[] = [
  { id: 'hatBlack', price: 120 },
  { id: 'hatStraw', price: 180 },
  { id: 'hatGreen', price: 240 },
  { id: 'cloakBlue', price: 260 },
  { id: 'cloakOchre', price: 300 },
  { id: 'bellGold', price: 340 },
]

export type Buildings = Record<BuildingId, number>
export const NO_BUILDINGS: Buildings = { shed: 0, pens: 0, kennel: 0, fences: 0, dairy: 0, bridge: 0 }

/** Coins per fleece by shearing-shed tier. */
export const SHED_PRICE = [8, 10, 12, 14.5] as const
/** Own flock the pens hold, and lambs born after each level won, by pens tier. */
export const PEN_CAPACITY = [12, 16, 22, 30] as const
export const PEN_LAMBS = [0, 1, 2, 3] as const
/** A village sheep's fleece sells for this share. */
export const VILLAGE_SHARE = 0.5
export const CHEESE_PRICE = 20
export const HERB_PRICE = 10
/** Coins for every star won for the first time (replays pay the wool, not the stars again). */
export const STAR_COINS = 30

export function perksFor(b: Buildings): Perks {
  return {
    fenced: b.fences >= 1,
    wolfFence: b.fences >= 2,
    meadowRadius: b.fences >= 3 ? HOME_MEADOW_RADIUS * 1.5 : HOME_MEADOW_RADIUS,
    dogs: b.kennel >= 3 ? 3 : b.kennel >= 1 ? 2 : 1,
    dogSpeed: b.kennel >= 2 ? 1.15 : 1,
    bridge: b.bridge >= 1,
    dairy: b.dairy,
  }
}

/** What each unlock id offers. */
export function unlockTarget(id: UnlockId): { building: BuildingId; tier: number } | { cosmetic: CosmeticId } {
  const m = /^(shed|pens|kennel|fences|dairy|bridge)(\d)$/.exec(id)
  if (m) return { building: m[1] as BuildingId, tier: Number(m[2]) }
  return { cosmetic: id as CosmeticId }
}

// ---------------------------------------------------------------- rank

export const RANKS = ['pasacek', 'honak', 'valach', 'baca', 'staryBaca'] as const
export type RankTitle = (typeof RANKS)[number]

/** XP needed to reach rank `r` (rank 1 at 0). */
export function xpForRank(r: number): number {
  return 40 * (r - 1) * r
}

export function rankOf(xp: number): number {
  let r = 1
  while (xp >= xpForRank(r + 1)) r++
  return r
}

/** Pasáček 1–4, Honák 5–9, Valach 10–14, Bača 15–19, Starý bača 20+. */
export function rankTitle(rank: number): RankTitle {
  return RANKS[Math.min(4, Math.floor(rank / 5))]
}
