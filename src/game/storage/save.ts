import { newProgress, type Progress2 } from '../logic/progress.ts'
import { BUILDINGS, COSMETICS, NO_BUILDINGS, type BuildingId, type CosmeticId } from '../logic/salas.ts'
import type { DaySnapshot } from '../logic/snapshot.ts'
import type { Locale } from '../../i18n/i18n.ts'

/** v1 save (version 2): levels, salaš, rank. The prototype's save (KEY_V1) is migrated once. */
const KEY = 'homeward-flock.v2'
const KEY_V1 = 'homeward-flock.v1'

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
  /** Look pass: a floating joystick (default) or the tap-to-move scheme. Keys and a gamepad work with both. */
  controls: Controls
  /** Look pass: the render quality step the adaptive loop settled on (0 = full), null until measured. */
  quality: number | null
}

export type Controls = 'joystick' | 'tap'
/** Quality steps: full, lower resolution, no shadow maps, no grading pass, thinner vegetation. */
export const QUALITY_STEPS = 5

export interface Saved {
  version: 2
  progress: Progress2
  locale: Locale | null
  settings: Settings
  /** The level being played when the player quit or the tab went away: Continue resumes it. */
  dayInProgress: DaySnapshot | null
}

export const DEFAULT_SETTINGS: Settings = { sfx: 0.8, music: 0.5, zoom: 'normal', reduceMotion: null, autoDefend: true, controls: 'joystick', quality: null }
export function freshSave(): Saved {
  return { version: 2, progress: newProgress(), locale: null, settings: DEFAULT_SETTINGS, dayInProgress: null }
}

const unit = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback)
const count = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : fallback)

export function readSettings(s: Partial<Settings> | undefined, sound = true): Settings {
  return {
    sfx: unit(s?.sfx, sound ? DEFAULT_SETTINGS.sfx : 0),
    music: unit(s?.music, sound ? DEFAULT_SETTINGS.music : 0),
    zoom: s?.zoom === 'near' || s?.zoom === 'far' ? s.zoom : 'normal',
    reduceMotion: typeof s?.reduceMotion === 'boolean' ? s.reduceMotion : null,
    autoDefend: s?.autoDefend !== false,
    controls: s?.controls === 'tap' ? 'tap' : 'joystick',
    quality: typeof s?.quality === 'number' && Number.isInteger(s.quality) && s.quality >= 0 && s.quality < QUALITY_STEPS ? s.quality : null,
  }
}

/** A stored progress, every field checked; anything odd falls back to a fresh value, never half a save. */
export function readProgress(p: Partial<Progress2> | undefined): Progress2 {
  const fresh = newProgress()
  if (!p || typeof p !== 'object') return fresh
  const buildings = { ...NO_BUILDINGS }
  for (const b of BUILDINGS) buildings[b.id] = Math.min(b.tiers.length, count((p.buildings as Record<BuildingId, unknown> | undefined)?.[b.id]))
  const cosmetics = Array.isArray(p.cosmetics) ? p.cosmetics.filter((c): c is CosmeticId => COSMETICS.some((x) => x.id === c)) : []
  const owned = (c: unknown) => (typeof c === 'string' && cosmetics.includes(c as CosmeticId) ? (c as CosmeticId) : null)
  const totals = (p.totals ?? {}) as Partial<Progress2['totals']>
  return {
    version: 2,
    coins: count(p.coins),
    stars: Array.isArray(p.stars) ? p.stars.slice(0, 200).map((s) => Math.min(3, count(s))) : [],
    buildings,
    xp: count(p.xp),
    flock: Math.max(fresh.flock, Math.min(60, count(p.flock, fresh.flock))),
    cosmetics,
    hat: owned(p.hat),
    cloak: owned(p.cloak),
    current: Math.max(1, count(p.current, 1)),
    totals: { wool: typeof totals.wool === 'number' ? totals.wool : 0, cheese: count(totals.cheese), lambs: count(totals.lambs), days: count(totals.days) },
  }
}

function read(key: string): Record<string, unknown> | null {
  // Storage can be blocked (sandboxed portal iframe) and a save can be damaged: both mean a fresh start.
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * The prototype's save (v1: days, coins, three one-off upgrades) becomes a v2 save: coins kept, the upgrades
 * become the first tier of their building (shears → shearing shed, fence → fences, second dog → kennel), the
 * settings and the language kept. The levels start at 1 (the prototype's days were not levels).
 */
export function migrateV1(old: Record<string, unknown>): Saved {
  const p = (old.progress ?? {}) as { coins?: unknown; upgrades?: unknown }
  const upgrades = Array.isArray(p.upgrades) ? p.upgrades : []
  const progress = newProgress()
  progress.coins = count(p.coins)
  if (upgrades.includes('shears')) progress.buildings.shed = 1
  if (upgrades.includes('fence')) progress.buildings.fences = 1
  if (upgrades.includes('dog2')) progress.buildings.kennel = 1
  const sound = old.sound !== false
  return {
    version: 2,
    progress,
    locale: old.locale === 'cs' || old.locale === 'en' ? old.locale : null,
    settings: readSettings(old.settings as Partial<Settings> | undefined, sound),
    dayInProgress: null,
  }
}

/** Reads the save; a prototype save is migrated once; anything unreadable starts fresh rather than half-loading. */
export function loadSave(): Saved {
  const data = read(KEY)
  if (!data) {
    const old = read(KEY_V1)
    if (!old) return freshSave()
    const migrated = migrateV1(old)
    writeSave(migrated)
    return migrated
  }
  const snap = data.dayInProgress as DaySnapshot | null | undefined
  return {
    version: 2,
    progress: readProgress(data.progress as Partial<Progress2> | undefined),
    locale: data.locale === 'cs' || data.locale === 'en' ? data.locale : null,
    settings: readSettings(data.settings as Partial<Settings> | undefined),
    // Only a snapshot of a level can be resumed.
    dayInProgress: snap && typeof snap === 'object' && snap.version === 1 && snap.state?.level ? snap : null,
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
