import { SHEARS_BONUS, UPGRADES, WOOL_PRICE, recipeForDay, type UpgradeId } from './config.ts'
import type { DayResult } from './day.ts'

export interface Progress {
  /** The day to play next, from 1. */
  day: number
  coins: number
  upgrades: UpgradeId[]
  /** Results of the days played, oldest first. */
  history: { day: number; home: number; total: number; wool: number; coins: number; stars: number }[]
}

export const NEW_PROGRESS: Progress = { day: 1, coins: 0, upgrades: [], history: [] }

export function priceOf(id: UpgradeId): number {
  return UPGRADES.find((u) => u.id === id)!.price
}

/** Coins for the wool of the sheep that came home; the shears upgrade sells more of each fleece. */
export function shearCoins(result: DayResult, upgrades: readonly UpgradeId[]): number {
  return Math.round(result.wool * WOOL_PRICE * (upgrades.includes('shears') ? SHEARS_BONUS : 1))
}

/** Lambs born overnight: the next day's flock is bigger. */
export function lambsAfter(day: number): number {
  return Math.max(0, recipeForDay(day + 1).sheep - recipeForDay(day).sheep)
}

export function completeDay(progress: Progress, result: DayResult): { progress: Progress; earned: number } {
  const earned = shearCoins(result, progress.upgrades)
  return {
    earned,
    progress: {
      ...progress,
      day: progress.day + 1,
      coins: progress.coins + earned,
      history: [...progress.history, { day: progress.day, home: result.home, total: result.total, wool: Math.round(result.wool * 10) / 10, coins: earned, stars: result.stars }],
    },
  }
}

export function canBuy(progress: Progress, id: UpgradeId): boolean {
  return !progress.upgrades.includes(id) && progress.coins >= priceOf(id)
}

export function buyUpgrade(progress: Progress, id: UpgradeId): Progress | null {
  if (!canBuy(progress, id)) return null
  return { ...progress, coins: progress.coins - priceOf(id), upgrades: [...progress.upgrades, id] }
}
