import { UPGRADES, type UpgradeId } from '../logic/config.ts'
import { NEW_PROGRESS, type Progress } from '../logic/economy.ts'
import type { DaySnapshot } from '../logic/snapshot.ts'
import type { Locale } from '../../i18n/i18n.ts'

const KEY = 'homeward-flock.v1'

export type CameraZoom = 'near' | 'normal' | 'far'

export interface Settings {
  /** Sound effects and music volume, 0 … 1. */
  sfx: number
  music: number
  /** The default camera distance a day starts at (pinch still changes it). */
  zoom: CameraZoom
  /** null follows the system setting. */
  reduceMotion: boolean | null
  /** v5: the shepherd goes after a wolf that grabs a sheep next to him, without a tap. */
  autoDefend: boolean
}

export interface Saved {
  progress: Progress
  /** Legacy (v3): kept so an old save keeps its muted sound; settings.sfx is the volume now. */
  sound: boolean
  locale: Locale | null
  settings: Settings
  /** The day being played when the player quit or the tab went away: Continue resumes it. */
  dayInProgress: DaySnapshot | null
}

export const DEFAULT_SETTINGS: Settings = { sfx: 0.8, music: 0.5, zoom: 'normal', reduceMotion: null, autoDefend: true }
const FRESH: Saved = { progress: NEW_PROGRESS, sound: true, locale: null, settings: DEFAULT_SETTINGS, dayInProgress: null }

const unit = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback)

function readSettings(s: Partial<Settings> | undefined, sound: boolean): Settings {
  return {
    sfx: unit(s?.sfx, sound ? DEFAULT_SETTINGS.sfx : 0),
    music: unit(s?.music, sound ? DEFAULT_SETTINGS.music : 0),
    zoom: s?.zoom === 'near' || s?.zoom === 'far' ? s.zoom : 'normal',
    reduceMotion: typeof s?.reduceMotion === 'boolean' ? s.reduceMotion : null,
    autoDefend: s?.autoDefend !== false,
  }
}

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
  const day = Math.max(1, Math.floor(p.day))
  const sound = data.sound !== false
  const snap = data.dayInProgress
  return {
    progress: { day, coins: Math.max(0, p.coins), upgrades: p.upgrades.filter((u): u is UpgradeId => ids.has(u)), history: p.history },
    sound,
    locale: data.locale === 'cs' || data.locale === 'en' ? data.locale : null,
    settings: readSettings(data.settings, sound),
    // Only a snapshot of the day the progress is on can be resumed.
    dayInProgress: snap && typeof snap === 'object' && snap.version === 1 && snap.day === day ? snap : null,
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
