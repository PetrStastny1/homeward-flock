import { UPGRADES, type UpgradeId } from '../logic/config.ts'
import { NEW_PROGRESS, type Progress } from '../logic/economy.ts'
import type { Locale } from '../../i18n/i18n.ts'

const KEY = 'homeward-flock.v1'

export interface Saved {
  progress: Progress
  sound: boolean
  locale: Locale | null
}

const FRESH: Saved = { progress: NEW_PROGRESS, sound: true, locale: null }

/** Reads the save; anything unreadable or from another shape starts fresh rather than half-loading. */
export function loadSave(): Saved {
  let data: Partial<Saved> & { progress?: Partial<Progress> }
  try {
    // Storage can be blocked (sandboxed portal iframe) and a save can be damaged: both mean a fresh start.
    const raw = localStorage.getItem(KEY)
    if (!raw) return FRESH
    data = JSON.parse(raw) as typeof data
  } catch {
    return FRESH
  }
  const p = data.progress
  const ids = new Set<string>(UPGRADES.map((u) => u.id))
  if (!p || typeof p.day !== 'number' || typeof p.coins !== 'number' || !Array.isArray(p.upgrades) || !Array.isArray(p.history)) return FRESH
  return {
    progress: { day: Math.max(1, Math.floor(p.day)), coins: Math.max(0, p.coins), upgrades: p.upgrades.filter((u): u is UpgradeId => ids.has(u)), history: p.history },
    sound: data.sound !== false,
    locale: data.locale === 'cs' || data.locale === 'en' ? data.locale : null,
  }
}

/** False when the browser refused to store (private mode, full quota): the game goes on without saving. */
export function writeSave(saved: Saved): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
    return true
  } catch {
    return false
  }
}
