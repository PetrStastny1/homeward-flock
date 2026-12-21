import '../styles/main.css'
import { createThumbBot, thumbInput, type ThumbBot } from '../game/logic/bot.ts'
import { createLevelBot, levelBotInput, type LevelBot, type LevelBotStyle } from '../game/logic/levelbot.ts'
import { herdInput } from '../game/logic/herdbot.ts'
import { advanceIdle, createIdle, toSave, type IdleEvent, type IdleSave, type IdleState } from '../game/logic/idle.ts'
import { idleBotInput } from '../game/logic/idlebot.ts'
import type { IdleProps } from '../game/render3d/idleProps.ts'
import { IdleHud } from '../ui/idleHud.ts'
import { STEP } from '../game/logic/config.ts'
import { NO_INPUT, advance, createDay, dayFraction, type DayEvent, type DayInput, type DayState } from '../game/logic/day.ts'
import { buyBuilding, buyCosmetic, completeLevel, nextLevel, offers, takeGifts, type Offer } from '../game/logic/progress.ts'
import { SHED_PRICE, perksFor, type CosmeticId } from '../game/logic/salas.ts'
import { LEVELS, levelById } from '../content/levels.ts'
import { Sound } from '../game/feedback/audio.ts'
import { freshSave, loadSave, writeSave, type CameraZoom, type Saved } from '../game/storage/save.ts'
import { restoreDay, snapshotDay } from '../game/logic/snapshot.ts'
import { knobOffset, padDir, stickDir } from '../game/logic/stick.ts'
import { findPath } from '../game/logic/path.ts'
import type { Pasture } from '../game/render3d/pasture.ts'
import { SHEPHERD_SCALE, WOLF_SCALE } from '../game/render3d/scale.ts'
import { Hud } from '../ui/hud.ts'
import { confirmScreen, noWebglScreen, pauseScreen, settingsScreen, titleScreen } from '../ui/screens.ts'
import { buildingIcon, cosmeticIcon, dayCard, levelResults, mapScreen, salasScreen, toast } from '../ui/levels-ui.ts'
import { currentLocale, detectLocale, setLocale, t, type TextKey } from '../i18n/i18n.ts'

type Mode = 'title' | 'map' | 'card' | 'day' | 'paused' | 'ending' | 'results' | 'shop' | 'settings'

const params = new URLSearchParams(location.search)
/** Frame-by-frame capture (store video, stepped-clock checks): the page draws only when told to. */
const manualClock = params.has('manual')
/** Dev and test hooks: the state, the projection and the frame cost, for tools/ and e2e/. */
const hooks = import.meta.env.DEV || params.has('test')
/** Day fraction the title backdrop is held at: early golden hour. */
const ATTRACT_HOUR = 0.5
const forcedSheep = params.has('sheep') ? Number(params.get('sheep')) : undefined

const canvas = document.querySelector<HTMLCanvasElement>('#world')!
const hudRoot = document.querySelector<HTMLElement>('#hud')!
const screen = document.querySelector<HTMLElement>('#screen')!
const sound = new Sound()
const systemReducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

let saved: Saved = loadSave()
setLocale(saved.locale ?? detectLocale())
sound.setVolumes(saved.settings.sfx, saved.settings.music)
/** The player's choice wins; otherwise the system's. */
function reduceMotion(): boolean {
  return saved.settings.reduceMotion ?? systemReducedMotion.matches
}
function applyMotion(): void {
  document.documentElement.classList.toggle('reduce-motion', reduceMotion())
}
applyMotion()
const ZOOM_PRESETS: Record<CameraZoom, number> = { near: 0.8, normal: 1, far: 1.3 }

let pasture: Pasture | null = null
let mode: Mode = 'title'
let day: DayState = createAttract()
let attractBot: ThumbBot = createThumbBot(1)
let hud: Hud | null = null
let lastFrame = 0
let endingFor = 0
let view = { x: day.shepherd.x, y: day.shepherd.y }
/** Capture tools can pull the camera in for close-ups (?test only). */
let captureZoom = 1
/** The player's zoom: pinch (touch) or scroll wheel and +/− (desktop); multiplies the camera distance. */
let userZoom = 1
const ZOOM_MIN = 0.6
const ZOOM_MAX = 1.7
function setZoom(z: number): void {
  userZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))
}
let captureLook: { x: number; y: number } | null = null
/** Main-thread milliseconds spent by the game, split so a frame's cost can be judged apart from catch-up steps. */
const frameCost = { ms: 0, frames: 0, logicMs: 0, steps: 0, renderMs: 0, drawMs: 0, hudMs: 0 }

// ---------- Input ----------

interface Finger {
  id: number
  x: number
  y: number
  startX: number
  startY: number
  downAt: number
  /** A finger or pen (the joystick is for touch; a mouse keeps tap-to-move). */
  touch: boolean
}
const fingers = new Map<number, Finger>()
const keys = new Set<string>()
/** Two fingers down: a pinch zooms the camera; neither finger taps or steers until both are lifted. */
let pinch: { distance: number; zoom: number } | null = null
const pinchedFingers = new Set<number>()
function fingerSpread(): number {
  const [a, b] = [...fingers.values()]
  return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
}
let pendingWhistle = false
let pendingGoto: { x: number; y: number } | null = null
let pendingChase: number | null = null
let pendingHome = false

/** A short buzz on phones that support it: the cues must work with the sound off (most people play muted). */
function buzz(pattern: number | number[]): void {
  if (reduceMotion()) return
  try {
    navigator.vibrate?.(pattern)
  } catch {
    // Not allowed here (no user gesture yet, or a desktop): the visual cue carries it alone.
  }
}
/** The shepherd is selected (tap on him): a gold ring, and on desktop a ghost follows the pointer. */
let selected = false
/** The pointer that steers by holding (quick move): the first one down, once it is held or dragged. */
let steering: number | null = null

const TAP_MS = 220
const TAP_MOVE = 14
/** Screen radius, px, of a tap that counts as on the shepherd or on a wolf. */
const HIT_SHEPHERD = 42
const HIT_WOLF = 56

function steerTarget(): { x: number; y: number } | null {
  if (steering === null || !pasture) return null
  const f = fingers.get(steering)
  if (!f) return null
  return pasture.toWorld(f.x, f.y, innerWidth, innerHeight)
}

/**
 * Look pass: the joystick scheme. A finger that drags (or holds) anywhere on the grass becomes a floating stick
 * centred where it landed; a quick tap still taps (a wolf: pursuit, the shepherd: select, the ground: walk there).
 */
const coarsePointer = matchMedia('(pointer: coarse)')
function joystickOn(): boolean {
  return saved.settings.controls === 'joystick'
}
function stickFinger(): Finger | null {
  if (steering === null || !joystickOn()) return null
  const f = fingers.get(steering)
  return f && f.touch ? f : null
}
function drawStick(): void {
  const f = stickFinger()
  ;(salas?.hud ?? hud)?.stick(f ? { x: f.startX, y: f.startY } : null, f ? knobOffset(f.x - f.startX, f.y - f.startY) : undefined)
}
function releaseStick(): void {
  ;(salas?.hud ?? hud)?.stick(null)
}

/** The first connected gamepad: left stick walks, A whistles, B or Y sends him home, Start pauses. */
const padWas = new Set<number>()
let padMove: { x: number; y: number } | null = null
function pollPad(): void {
  padMove = null
  const pad = navigator.getGamepads?.().find((p) => p?.connected)
  if (!pad) return
  padMove = padDir(pad.axes[0] ?? 0, pad.axes[1] ?? 0)
  const pressed = (i: number) => {
    const down = !!pad.buttons[i]?.pressed
    const edge = down && !padWas.has(i)
    if (down) padWas.add(i)
    else padWas.delete(i)
    return edge
  }
  if (pressed(0)) pendingWhistle = true
  if (pressed(1) || pressed(3)) pendingHome = true
  if (pressed(9)) pause()
}

function keyDir(): { x: number; y: number } | null {
  const x = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0)
  const y = (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0)
  return x || y ? { x, y } : null
}

/** Test hook: the herding bot plays (captures and browser checks of the herding levels). */
let herdAutoplay = false

/** Input for the next logic steps; one-shot actions go to the first step only. */
function currentInput(): DayInput {
  if (herdAutoplay && day.herd) return herdInput(day, 1.5)
  const thumb = stickFinger()
  const dir = keyDir() ?? (thumb ? stickDir(thumb.x - thumb.startX, thumb.y - thumb.startY) : null) ?? padMove
  const input: DayInput = { target: thumb ? null : steerTarget(), dir, whistle: pendingWhistle, sendDog: null, goto: pendingGoto, chase: pendingChase, home: pendingHome }
  pendingHome = false
  pendingWhistle = false
  pendingGoto = null
  pendingChase = null
  return input
}

function onShepherd(x: number, y: number): boolean {
  if (!pasture) return false
  const sh = day.shepherd
  return [0.3, 1.1, 1.9].some((lift) => {
    lift *= SHEPHERD_SCALE
    const p = pasture!.toScreen(sh.x, sh.y, innerWidth, innerHeight, lift)
    return Math.hypot(p.x - x, p.y - y) < HIT_SHEPHERD
  })
}

function wolfAt(x: number, y: number): number | null {
  if (!pasture) return null
  let best: number | null = null
  let bestD = HIT_WOLF
  for (const w of day.wolves) {
    if (w.state === 'waiting' || w.state === 'fleeing') continue
    const p = pasture.toScreen(w.x, w.y, innerWidth, innerHeight, 0.6 * WOLF_SCALE)
    const d = Math.hypot(p.x - x, p.y - y)
    if (d < bestD) {
      bestD = d
      best = w.id
    }
  }
  return best
}

/**
 * A tap: on the shepherd selects him (and stops him); on a wolf sends him after it; on the ground sends him
 * there. The taught way is select, then target; a direct tap on the ground works too.
 */
function tap(x: number, y: number): void {
  if (!pasture || salas) return
  // A wolf first: with the low look-pass camera the shepherd's tall hit area can reach up over a wolf behind him.
  const wolf = wolfAt(x, y)
  if (wolf !== null) {
    pendingChase = wolf
    sound.select()
    return
  }
  if (onShepherd(x, y)) {
    selected = !selected
    if (selected) pendingGoto = { x: day.shepherd.x, y: day.shepherd.y }
    sound.select()
    return
  }
  const at = pasture.toWorld(x, y, innerWidth, innerHeight)
  if (!at) return
  pendingGoto = at
  sound.tap()
}

canvas.addEventListener('pointerdown', (e) => {
  sound.unlock()
  if (mode !== 'day') return
  e.preventDefault()
  canvas.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, downAt: performance.now(), touch: e.pointerType !== 'mouse' })
  if (fingers.size === 2) {
    pinch = { distance: fingerSpread(), zoom: userZoom }
    steering = null
    for (const id of fingers.keys()) pinchedFingers.add(id)
  }
})
canvas.addEventListener('pointermove', (e) => {
  if (pasture && mode === 'day' && e.pointerType === 'mouse') pasture.hover = pasture.toWorld(e.clientX, e.clientY, innerWidth, innerHeight)
  const f = fingers.get(e.pointerId)
  if (!f) return
  f.x = e.clientX
  f.y = e.clientY
  if (pinch && fingers.size === 2) {
    setZoom((pinch.zoom * pinch.distance) / fingerSpread())
    return
  }
  if (pinchedFingers.has(e.pointerId)) return
  if (steering === null && Math.hypot(f.x - f.startX, f.y - f.startY) >= TAP_MOVE) steering = e.pointerId
})
canvas.addEventListener('pointerleave', () => {
  if (pasture) pasture.hover = null
})
for (const type of ['pointerup', 'pointercancel'] as const) {
  canvas.addEventListener(type, (e) => {
    const f = fingers.get(e.pointerId)
    if (!f) return
    fingers.delete(e.pointerId)
    if (pinchedFingers.delete(e.pointerId)) {
      if (fingers.size < 2) pinch = null
      return
    }
    const wasSteering = steering === e.pointerId
    if (wasSteering) steering = null
    const quick = performance.now() - f.downAt < TAP_MS * 2 && Math.hypot(f.x - f.startX, f.y - f.startY) < TAP_MOVE
    if (type === 'pointerup' && !wasSteering && quick && mode === 'day') tap(f.x, f.y)
  })
}

/** Holding still on the ground (no drag) also steers after a moment: the quick move. */
function promoteHolds(): void {
  if (steering !== null || pinch || pinchedFingers.size) return
  const nowMs = performance.now()
  for (const f of fingers.values()) {
    if (nowMs - f.downAt >= TAP_MS * 2) {
      steering = f.id
      return
    }
  }
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
canvas.addEventListener(
  'wheel',
  (e) => {
    if (mode !== 'day' && mode !== 'paused') return
    e.preventDefault()
    setZoom(userZoom * Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004))
  },
  { passive: false },
)
addEventListener('touchmove', (e) => e.target instanceof Element && e.target.closest('.panel') ? undefined : e.preventDefault(), { passive: false })

const MOVE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'])
addEventListener('keydown', (e) => {
  sound.unlock()
  // Esc or P: the menu, and back out of it.
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (mode === 'day') {
      e.preventDefault()
      pause()
      return
    }
    if (mode === 'paused') {
      e.preventDefault()
      resume()
      return
    }
    if (mode === 'settings' && e.code === 'Escape') {
      e.preventDefault()
      settingsBack?.()
      return
    }
  }
  if (mode !== 'day') return
  if (MOVE_KEYS.has(e.code)) {
    e.preventDefault()
    keys.add(e.code)
  } else if (e.code === 'Space') {
    e.preventDefault()
    pendingWhistle = true
  } else if (e.code === 'KeyH') pendingHome = true
  else if (e.code === 'Equal' || e.code === 'NumpadAdd') setZoom(userZoom / 1.15)
  else if (e.code === 'Minus' || e.code === 'NumpadSubtract') setZoom(userZoom * 1.15)
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => {
  keys.clear()
  fingers.clear()
  pinchedFingers.clear()
  pinch = null
  steering = null
  releaseStick()
  if (mode === 'day') pause()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    sound.suspend()
    saveSalas()
    if (mode === 'day') pause()
    else if (mode === 'paused') saveDay()
  } else sound.unlock()
})
addEventListener('resize', resize)

// ---------- Salaš (arcade idle, Dec 2026) ----------

/**
 * The salaš is the game now (the designer's third review); the herding levels stay on `?levels`, the grazing
 * chapter on `?grazing`.
 */
const salasGame = !params.has('levels') && !params.has('grazing')
const SALAS_KEY = 'homeward-flock.salas.v1'

interface SalasRun {
  state: IdleState
  hud: IdleHud
  props: IdleProps | null
  /** Test hook: the salaš bot plays. */
  bot: boolean
  savedAt: number
}
let salas: SalasRun | null = null

function loadSalas(): IdleSave | undefined {
  try {
    const raw = localStorage.getItem(SALAS_KEY)
    if (!raw) return undefined
    const s = JSON.parse(raw) as IdleSave
    return typeof s.coins === 'number' && s.levels && typeof s.sheep === 'number' ? s : undefined
  } catch {
    return undefined
  }
}

function saveSalas(): void {
  if (!salas) return
  try {
    localStorage.setItem(SALAS_KEY, JSON.stringify(toSave(salas.state)))
  } catch {
    // Private mode or a full store: the salaš just is not kept.
  }
}

function startSalas(fresh = false): void {
  sound.unlock()
  sound.tap()
  if (fresh) {
    try {
      localStorage.removeItem(SALAS_KEY)
    } catch {
      // nothing kept anyway
    }
  }
  const state = createIdle(7, fresh ? undefined : loadSalas())
  day = state.day
  salas?.props?.dispose()
  salas = { state, hud: new IdleHud(hudRoot, !coarsePointer.matches), props: null, bot: false, savedAt: 0 }
  hud = null
  pasture?.setSalas({ shed: 0, pens: 0, kennel: 0, fences: 0, dairy: 0, bridge: 0 })
  if (pasture) pasture.noPen = true
  const run = salas
  void import('../game/render3d/idleProps.ts').then((m) => {
    if (salas === run && pasture) run.props = new m.IdleProps(pasture.scene)
  })
  salas.hud.pause.addEventListener('click', pause)
  salas.hud.onEnd = () => {
    mode = 'day'
  }
  view = { x: state.day.shepherd.x, y: state.day.shepherd.y }
  userZoom = ZOOM_PRESETS[saved.settings.zoom]
  mode = 'day'
  fingers.clear()
  steering = null
  hudRoot.hidden = false
  show(null)
}

/** The walking direction for the salaš: keys, the joystick, a gamepad, or a held mouse/finger towards a point. */
function salasDir(): { x: number; y: number } | null {
  const thumb = stickFinger()
  const dir = keyDir() ?? (thumb ? stickDir(thumb.x - thumb.startX, thumb.y - thumb.startY) : null) ?? padMove
  if (dir) return dir
  if (steering === null || !pasture) return null
  const f = fingers.get(steering)
  if (!f) return null
  const at = pasture.toScreen(day.shepherd.x, day.shepherd.y, innerWidth, innerHeight, 1)
  const dx = f.x - at.x
  const dy = f.y - at.y
  const d = Math.hypot(dx, dy)
  return d < 12 ? null : { x: dx / d, y: dy / d }
}

function reactSalas(events: IdleEvent[]): void {
  if (!salas) return
  const s = salas.state
  for (const e of events) {
    switch (e.type) {
      case 'shear':
        sound.puff()
        pasture?.woolUp(e.sheep)
        break
      case 'milk':
        sound.woolTick(2)
        break
      case 'drop':
      case 'pick':
        sound.woolTick(e.type === 'drop' ? 0 : 3)
        break
      case 'sold':
        sound.coin(s.sold.yarn % 8)
        break
      case 'cash':
        for (let i = 0; i < Math.min(6, Math.ceil(e.amount / 10)); i++) setTimeout(() => sound.coin(i), i * 60)
        buzz(12)
        break
      case 'pay':
        sound.woolTick(1)
        break
      case 'bought':
        sound.bell()
        buzz([20, 40, 20])
        if (e.offer === 'dog' || e.offer === 'dairy' || e.offer === 'wheel' || e.offer === 'press') saveSalas()
        break
      case 'full':
        sound.select()
        break
      case 'wolfWarn':
        break
      case 'wolfGrab':
        sound.growl()
        buzz([40, 30, 40])
        break
      case 'hit':
        if (e.by === 'shepherd') {
          sound.bonk()
          pasture?.bonk(e.wolf)
          buzz(15)
        } else if (e.by === 'dog') sound.bark()
        else sound.woolTick(4)
        break
      case 'wolfScared':
        sound.howl()
        break
      case 'waveSoon':
        sound.horn()
        break
      case 'waveStart':
        sound.growl()
        buzz([60, 40, 60])
        break
      case 'waveCleared':
        sound.bell()
        for (let i = 0; i < 6; i++) setTimeout(() => sound.coin(i), i * 70)
        saveSalas()
        break
      case 'questDone':
        sound.select()
        sound.coin(3)
        break
      case 'sheepLost':
        sound.bleat(0.8)
        break
      case 'newSheep':
        sound.bleat(1.1)
        break
      case 'bridge':
        saveSalas()
        sound.horn()
        salas.hud.showEnd(s)
        break
    }
  }
}

// ---------- Flow ----------

function persist(): void {
  writeSave(saved)
}

/** The level being played (or last played). */
let playing = 1

/** Title backdrop: the flock already out on a flower meadow in the golden hour, the hook in one picture. */
function createAttract(): DayState {
  const attract = createDay({ day: 2, seed: 99 })
  const meadow = attract.valley.patches.reduce((a, b) => (b.quality > a.quality ? b : a))
  const dx = meadow.x - attract.shepherd.x
  const dy = meadow.y + 4 - attract.shepherd.y
  for (const body of [attract.shepherd, ...attract.sheep, ...attract.dogs]) {
    body.x += dx
    body.y += dy
  }
  for (const s of attract.sheep) {
    s.wentOut = true
    s.wool = 0.3 + (s.id % 5) * 0.12
  }
  attract.started = true
  attract.time = attract.length * ATTRACT_HOUR
  return attract
}

function show(node: HTMLElement | null): void {
  screen.replaceChildren(...(node ? [node] : []))
  const first = node?.querySelector<HTMLElement>('[data-testid="play"], [data-testid="next-day"], [data-testid="resume"], button')
  if (first && !matchMedia('(pointer: coarse)').matches) first.focus({ preventScroll: true })
}

function goTitle(): void {
  mode = 'title'
  hudRoot.hidden = true
  hud = null
  if (salas) {
    saveSalas()
    salas.props?.dispose()
    salas = null
    if (pasture) pasture.noPen = false
  }
  if (salasGame) {
    day = createAttract()
    attractBot = createThumbBot(3)
    show(titleScreen(null, { continue: null, newGame: () => startSalas(), settings: () => openSettings(goTitle) }))
    return
  }
  day = createAttract()
  attractBot = createThumbBot(3)
  const p = saved.progress
  const canContinue = p.stars.some((x) => x > 0) || saved.dayInProgress !== null
  const at = saved.dayInProgress?.state.level?.id ?? nextLevel(p, LEVELS.length)
  show(
    titleScreen(canContinue ? at : null, {
      continue: canContinue ? continueGame : null,
      newGame: () => {
        // A first game goes straight to day 1's card: the pasture first, the map later.
        if (!canContinue) {
          openCard(1)
          return
        }
        show(
          confirmScreen(t('startOver'), t('startOverText'), t('yesStartOver'), () => {
            saved = { ...freshSave(), locale: saved.locale, settings: saved.settings }
            persist()
            applyLooks()
            openCard(1)
          }, goTitle),
        )
      },
      settings: () => openSettings(goTitle),
    }),
  )
}

/** Continue: the saved level where it was left, or the map. */
function continueGame(): void {
  const snap = saved.dayInProgress
  const restored = snap ? restoreDay(snap) : null
  if (restored?.level) startLevel(restored.level.id, restored)
  else openMap()
}

/** The chapter map: the trail of day pegs over the valley. */
function openMap(): void {
  mode = 'map'
  hudRoot.hidden = true
  hud = null
  if (day.level || !day.started) day = createAttract()
  show(mapScreen(LEVELS, saved.progress, { open: openCard, salas: () => openSalas(openMap), back: goTitle, scroll: (along) => (mapAlong = along) }))
}

/** The day card: the goal, the event, the wolves, the star rules, the gift. */
function openCard(id: number): void {
  sound.unlock()
  mode = 'card'
  hudRoot.hidden = true
  const level = levelById(id)
  show(dayCard(level, saved.progress, () => startLevel(id), openMap))
}

/** Settings from the title or the pause menu; `back` returns there. */
let settingsBack: (() => void) | null = null
function openSettings(back: () => void): void {
  const returnTo = mode
  mode = 'settings'
  settingsBack = () => {
    settingsBack = null
    mode = returnTo
    back()
  }
  const update = (next: Partial<Saved['settings']>) => {
    saved = { ...saved, settings: { ...saved.settings, ...next } }
    sound.setVolumes(saved.settings.sfx, saved.settings.music)
    applyMotion()
    persist()
  }
  show(
    settingsScreen(
      { controls: saved.settings.controls, sfx: saved.settings.sfx, music: saved.settings.music, zoom: saved.settings.zoom, reduceMotion: reduceMotion(), autoDefend: saved.settings.autoDefend, locale: currentLocale() },
      {
        sfx: (v) => {
          sound.unlock()
          update({ sfx: v })
          sound.bleat()
        },
        music: (v) => {
          sound.unlock()
          update({ music: v })
        },
        zoom: (z) => {
          update({ zoom: z })
          setZoom(ZOOM_PRESETS[z])
        },
        reduceMotion: (on) => update({ reduceMotion: on }),
        controls: (c) => {
          update({ controls: c })
          applyControls()
        },
        autoDefend: (on) => {
          update({ autoDefend: on })
          day.assist = on
        },
        locale: (l) => {
          setLocale(l)
          saved = { ...saved, locale: l }
          persist()
          // Redraw the sheet (and the HUD's labels) in the new language.
          hud?.relabel()
          const back2 = settingsBack!
          settingsBack = null
          mode = returnTo
          openSettings(() => back2())
        },
        back: () => settingsBack?.(),
      },
    ),
  )
}

/** The joystick shows (and Home moves right) only on a touch screen; keys and a gamepad work in both schemes. */
function applyControls(): void {
  releaseStick()
  hud?.setJoystick(joystickOn() && coarsePointer.matches)
}

/** Starts a level from morning, or resumes a restored one. */
function startLevel(id: number, resumed?: DayState): void {
  sound.unlock()
  sound.tap()
  const progress = saved.progress
  const level = levelById(id)
  playing = id
  day = resumed ?? createDay({ day: id, seed: level.seed, level, perks: perksFor(progress.buildings), own: Math.min(progress.flock, level.sheep), sheep: forcedSheep, assist: saved.settings.autoDefend })
  day.assist = saved.settings.autoDefend
  if (!resumed && saved.dayInProgress) {
    saved = { ...saved, dayInProgress: null }
    persist()
  }
  view = { x: day.shepherd.x, y: day.shepherd.y }
  userZoom = ZOOM_PRESETS[saved.settings.zoom]
  mode = 'day'
  fingers.clear()
  steering = null
  selected = false
  hud = new Hud(hudRoot, !coarsePointer.matches)
  applyControls()
  hud.whistle.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    sound.unlock()
    pendingWhistle = true
  })
  // Keyboard activation (Enter/Space on the focused button) arrives as a click with no pointer.
  hud.whistle.addEventListener('click', (e) => {
    if (e.detail === 0) pendingWhistle = true
  })
  hud.pause.addEventListener('click', pause)
  // The Home button: the shepherd leads the flock home along the best path.
  hud.homeButton.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    sound.unlock()
    pendingHome = true
  })
  hud.homeButton.addEventListener('click', (e) => {
    if (e.detail === 0) pendingHome = true
  })
  hud.wallet = progress.coins
  hud.woolPrice = SHED_PRICE[Math.min(3, progress.buildings.shed)]
  // The big map: a tap there sends the shepherd to that spot.
  hud.minimap.onPick = (x, y) => {
    if (mode !== 'day') return
    pendingGoto = { x, y }
    sound.tap()
  }
  // A tap on a wolf's head on the map: the shepherd sprints at it.
  hud.minimap.onPickWolf = (id) => {
    if (mode !== 'day') return
    sound.unlock()
    pendingChase = id
    sound.select()
  }
  // A tap on a wolf's edge arrow: the shepherd sprints at it.
  hud.onWolfTap = (id) => {
    if (mode !== 'day') return
    sound.unlock()
    pendingChase = id
    sound.select()
  }
  hudRoot.hidden = false
  show(null)
}

/** Keeps the day in the save, so closing the tab or quitting loses nothing. */
function saveDay(): void {
  if (salas || !day.started || day.result) return
  saved = { ...saved, dayInProgress: snapshotDay(day) }
  persist()
}

function resume(): void {
  if (mode !== 'paused') return
  mode = 'day'
  show(null)
}

function pause(): void {
  if (mode !== 'day') return
  mode = 'paused'
  keys.clear()
  fingers.clear()
  pinchedFingers.clear()
  pinch = null
  steering = null
  saveDay()
  saveSalas()
  show(
    pauseScreen(playing, {
      resume,
      settings: () =>
        openSettings(() => {
          mode = 'day'
          pause()
        }),
      restart: () => {
        if (salas) {
          show(confirmScreen(t('startOver'), t('startOverText'), t('yesStartOver'), () => startSalas(true), pause))
          mode = 'paused'
          return
        }
        saved = { ...saved, dayInProgress: null }
        persist()
        startLevel(playing)
      },
      quit: () => {
        saveDay()
        goTitle()
      },
    }),
  )
}

function showResults(): void {
  const result = day.result!
  const level = levelById(playing)
  const done = completeLevel(saved.progress, LEVELS, level, result)
  saved = { ...saved, progress: done.progress, dayInProgress: null }
  persist()
  mode = 'results'
  hudRoot.hidden = true
  const buyable = offers(saved.progress, LEVELS).some((o) => o.state === 'buy')
  const next = result.goalMet && level.id < LEVELS.length ? () => openCard(level.id + 1) : null
  show(
    levelResults(level, result, done.payout, saved.progress, buyable, { again: () => openCard(level.id), next, salas: () => openSalas(next ?? openMap), map: openMap }, (i) => {
      if (i % 2 === 0) sound.bleat(1 + (i % 5) * 0.06)
      sound.coin(i % 8)
    }),
  )
}

/** The salaš: the camera turns to the pen, the buildings stand there and grow as they are bought. */
function openSalas(back: () => void): void {
  mode = 'shop'
  hudRoot.hidden = true
  saved = { ...saved, progress: takeGifts(saved.progress, LEVELS) }
  // The salaš is seen in clear air, even after a day that ended in the fog.
  day.fog = 0
  applyLooks()
  show(
    salasScreen(LEVELS, saved.progress, {
      buy: (o: Offer) => {
        const next = o.kind === 'building' ? buyBuilding(saved.progress, LEVELS, o.id) : buyCosmetic(saved.progress, LEVELS, o.id)
        if (!next) return
        saved = { ...saved, progress: next }
        persist()
        sound.coin()
        pasture?.celebrate(o.kind === 'building' ? o.id : null)
        openSalas(back)
        if (o.kind === 'building') {
          toast(buildingIcon(o.id), `${t(`building.${o.id}` as TextKey)} ${'I'.repeat(o.tier)}`, t('built'), true)
          screen.querySelector(`[data-testid="building-${o.id}"]`)?.classList.add('just-built')
        } else toast(cosmeticIcon(o.id), t(`cosmetic.${o.id}` as TextKey), t('bought'), true)
      },
      wear: (id: CosmeticId) => {
        const p = saved.progress
        if (id.startsWith('hat')) saved = { ...saved, progress: { ...p, hat: p.hat === id ? null : id } }
        else if (id.startsWith('cloak')) saved = { ...saved, progress: { ...p, cloak: p.cloak === id ? null : id } }
        persist()
        sound.tap()
        openSalas(back)
      },
      back,
    }),
  )
}

/** The salaš buildings and the shepherd's hat and vest in the 3D valley. */
function applyLooks(): void {
  const p = saved.progress
  pasture?.setSalas(p.buildings)
  pasture?.setLooks(p.hat, p.cloak, p.cosmetics.includes('bellGold'))
}

// ---------- Feedback ----------

function react(events: DayEvent[]): void {
  for (const e of events) {
    switch (e.type) {
      case 'bleat':
        sound.bleat(0.9 + (e.sheep % 7) * 0.05)
        break
      case 'woolUp': {
        // The fleece puffs up a step: a wool puff, a '+' sparkle and a soft tick.
        const s = day.sheep[e.sheep]
        const stepNo = Math.floor(s.wool * 4)
        pasture?.puff(s.x, s.y, 2.2 + s.wool)
        pasture?.woolUp(e.sheep)
        if (s.wool >= 0.99) sound.puff()
        else sound.woolTick(stepNo)
        break
      }
      case 'bark':
        sound.bark()
        pasture?.bark(e.dog)
        break
      case 'bonk':
        sound.bonk()
        pasture?.bonk(e.wolf)
        break
      case 'pursue':
        // A tap already clicked; the assist gets its own cue so the player knows why he ran.
        if (e.auto) sound.select()
        break
      case 'whistle':
        sound.whistle()
        break
      case 'golden':
        sound.bell()
        break
      case 'wolfWarn':
        sound.howl()
        buzz([60, 60, 60])
        break
      case 'bolt':
        sound.bleat(1.35)
        break
      case 'rescued':
        sound.bleat(1.1)
        sound.coin()
        break
      case 'homeCall':
        sound.horn()
        buzz([120, 80, 220])
        hud?.homeCall(reduceMotion())
        break
      case 'homing':
        sound.select()
        break
      case 'night':
        sound.growl()
        break
      case 'penned':
        sound.gate()
        break
      case 'lambFound':
        sound.bleat(1.5)
        sound.select()
        buzz(40)
        hud?.event('lamb', t('lostLamb'))
        break
      case 'lambHome':
        sound.bleat(1.55)
        sound.coin()
        break
      case 'herb': {
        const h = day.valley.herbs[e.herb]
        pasture?.puff(h.x, h.y, 1.5)
        sound.woolTick(2)
        break
      }
      case 'milkUp':
        if (e.sheep % 3 === 0) sound.woolTick(1)
        pasture?.milkUp(e.sheep)
        break
      case 'cabbage':
        hud?.cabbageBite()
        pasture?.cabbageBite(e.sheep)
        if (e.sheep % 2 === 0) sound.bleat(0.8)
        break
      case 'fog':
        if (e.on) hud?.event('fog', t('fogComing'))
        break
      case 'end':
        break
    }
  }
  if (day.sheep.some((s) => s.kind === 'leader' && s.state === 'out' && Math.hypot(s.vx, s.vy) > 1)) sound.bell()
}

// ---------- Frame ----------

function resize(): void {
  if (!pasture) return
  // Never below one render pixel per CSS pixel on a real GPU: under that the figures break into visible squares on
  // phones. A software renderer (no GPU) keeps the old low floor so it stays playable.
  const software = pasture.softwareRenderer()
  const ratio = Math.max(software ? 0.4 : 1, Math.min(2, devicePixelRatio || 1) * resolutionScale * (software ? 0.55 : 1))
  pasture.setSize(innerWidth, innerHeight, ratio)
}

/**
 * Look pass, adaptive quality: start at full quality and step down while frames cannot hold ~55 fps, one rung at a
 * time: resolution, then (look2: the shadow map; painted: no shadow map any more, the rung only softens the contact
 * shadows), then the grading pass (canvas filter and the blurred card backdrop), then the flora and a lower
 * resolution (painted: the lowest rung also draws the ground from one sample). Never back up in a session; the rung
 * reached is saved for the next one.
 */
const QUALITY = [
  { resolution: 1, shadows: true, post: true, vegetation: 1 },
  { resolution: 0.85, shadows: true, post: true, vegetation: 1 },
  { resolution: 0.85, shadows: false, post: true, vegetation: 1 },
  { resolution: 0.75, shadows: false, post: false, vegetation: 0.7 },
  { resolution: 0.75, shadows: false, post: false, vegetation: 0 },
] as const
// Each session measures afresh: one slow moment (loading, a background tab) must not keep a phone on a low rung for good.
let qualityStep = 0
let resolutionScale: number = QUALITY[qualityStep].resolution
let slowAverage = 1 / 60
let sampled = 0
function applyQuality(): void {
  const q = QUALITY[qualityStep]
  resolutionScale = q.resolution
  document.documentElement.classList.toggle('graded', q.post)
  document.documentElement.classList.toggle('low-quality', !q.post)
  pasture?.setQuality(q.shadows, q.vegetation)
  resize()
}
/** A capture tool fixed the rung (?test only): measure it as it is. */
let qualityPinned = false
function adaptQuality(realDt: number): void {
  if (qualityPinned || qualityStep >= QUALITY.length - 1) return
  // A single long hitch (asset decode, tab switch) says nothing about the steady frame rate.
  if (realDt > 0.25) return
  slowAverage = slowAverage * 0.97 + realDt * 0.03
  // Very slow frames step down sooner (a few dozen frames), slightly slow ones after ~1.5 s.
  sampled++
  if ((sampled > 90 && slowAverage > 1 / 54) || (sampled > 24 && slowAverage > 1 / 30)) {
    sampled = 0
    slowAverage = 1 / 60
    qualityStep++
    saved = { ...saved, settings: { ...saved.settings, quality: qualityStep } }
    persist()
    applyQuality()
  }
}

/** Camera tilt while playing (radians from straight down): steeper than v3, so the way ahead and the meadows show. */
const PLAY_PITCH = 1.22
/** Look pass: behind and above the shepherd, the pasture reaching to the hills (Petr's reference); closer than v4. */
const PLAY_DISTANCE = 1.15
/** The map looks down on the valley more steeply, like a painted map. */
const MAP_PITCH = 0.78
/** How far up the trail the map is scrolled (0 … 1). */
let mapAlong = 0
/** The salaš camera is closer than the herding one: the yard is small and the goods have to read. */
const SALAS_ZOOM = 0.95
const SALAS_ZOOM_PORTRAIT = 1.25
/** Extra zoom-out while a wolf is framed in, eased. */
let frameZoom = 1

/** The nearest wolf that is coming (warning, stalking or driving a sheep off), within reach of the flock. */
function nearestThreat(): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null
  let bestD = 75
  for (const w of day.wolves) {
    if (w.state !== 'warning' && w.state !== 'stalking' && w.state !== 'herding') continue
    const d = Math.hypot(w.x - day.flock.x, w.y - day.flock.y)
    if (d < bestD) {
      bestD = d
      best = w
    }
  }
  return best
}

function cameraGoal(portrait: boolean): { x: number; y: number; zoom: number } {
  if (mode === 'title') return { x: day.flock.x, y: day.flock.y - 4, zoom: 1 }
  if (mode === 'ending' || mode === 'results') return { x: day.valley.home.x, y: day.valley.home.y - 10, zoom: 1 }
  // The salaš: the pen and the buildings beside it, with the meadows and the wood behind (the critic's rule).
  if (mode === 'shop') return { x: day.valley.home.x + 4, y: day.valley.home.y - 40, zoom: 1 }
  // The map: the valley seen from high above, panning from the salaš up to the high pasture with the trail.
  if (mode === 'map') return { x: day.valley.width / 2, y: day.valley.home.y - 40 - mapAlong * (day.valley.home.y - 70), zoom: 3.4 }
  if (mode === 'card') return { x: day.flock.x, y: day.flock.y - 4, zoom: 1 }
  if (salas) {
    // The salaš: close on the shepherd, a little ahead so the meadow above him shows.
    // Between him and the yard (the huts, the stall), so the pads stay in view while he shears in the meadow.
    const sh = salas.state.day.shepherd
    const yard = { x: 100, y: 245 }
    return { x: sh.x + (yard.x - sh.x) * (portrait ? 0.5 : 0.3), y: sh.y + (yard.y - sh.y) * 0.35 - (portrait ? 13 : 6), zoom: portrait ? SALAS_ZOOM_PORTRAIT : SALAS_ZOOM }
  }
  const sh = day.shepherd
  const flock = day.flock.out > 0 ? day.flock : sh
  // The shepherd sits a little below the middle, so more of the way ahead shows.
  // painted: further ahead, so the shepherd stands in the lower half as in Petr's reference.
  const ahead = portrait ? 15 : 7
  const base = { x: sh.x + (flock.x - sh.x) * 0.35, y: sh.y + (flock.y - sh.y) * 0.35 - ahead }
  const threat = nearestThreat()
  if (!threat) return { ...base, zoom: 1 }
  // Zoom out just enough that shepherd, flock and wolf fit (up to 1.6×), and lead towards the wolf only as far as
  // keeps the shepherd and the whole flock on screen.
  const fits = portrait ? 14 : 24
  const own = Math.max(Math.hypot(sh.x - base.x, sh.y - base.y), Math.hypot(flock.x - base.x, flock.y - base.y) + day.flock.spread) + 3
  const tx = threat.x - base.x
  const ty = threat.y - base.y
  const gap = Math.hypot(tx, ty) || 1
  const zoom = Math.min(1.6, Math.max(1, (gap / 2 + own) / fits))
  const lead = Math.min(gap / 2, Math.max(0, fits * zoom - own))
  return { x: base.x + (tx / gap) * lead, y: base.y + (ty / gap) * lead, zoom }
}

/** look2: screens whose painted picture covers the whole phone screen (the valley is not drawn under them). */
function paintedCover(): boolean {
  return mode === 'map' || mode === 'shop' || mode === 'title'
}

function frame(now: number): void {
  const began = performance.now()
  const realDt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : STEP
  lastFrame = now
  if (!manualClock && (mode === 'day' || mode === 'title')) adaptQuality(realDt)

  const logicStart = performance.now()
  const stepsBefore = Math.round(day.time * 60)
  if (mode === 'title' || mode === 'map' || mode === 'card' || (mode === 'shop' && !day.level)) {
    // The clock is held at the golden hour; the bot only nudges the shepherd now and then.
    day.time = day.length * ATTRACT_HOUR
    advance(day, realDt, (s) => (Math.floor(lastFrame / 6000) % 3 === 0 ? thumbInput(attractBot, s) : NO_INPUT))
  } else if (mode === 'day' && salas) {
    promoteHolds()
    pollPad()
    drawStick()
    const run = salas
    const events = advanceIdle(run.state, realDt, run.bot ? idleBotInput(run.state) : { dir: salasDir() })
    reactSalas(events)
    run.props?.react(run.state, events)
    if (pasture) run.hud.react(run.state, events, pasture, innerWidth, innerHeight)
    if (run.state.time - run.savedAt > 10) {
      run.savedAt = run.state.time
      saveSalas()
    }
  } else if (mode === 'day') {
    promoteHolds()
    pollPad()
    drawStick()
    react(advance(day, realDt, currentInput))
    if (day.result) {
      mode = 'ending'
      endingFor = 0
    }
  } else if (mode === 'ending') {
    endingFor += realDt
    if (endingFor > 1.4) showResults()
  }
  frameCost.logicMs += performance.now() - logicStart
  frameCost.steps += Math.max(0, Math.round(day.time * 60) - stepsBefore)
  sound.setWind(dayFraction(day))
  sound.music(mode === 'title' ? 0 : Math.max(0, (dayFraction(day) - 0.5) * 2))

  // Camera: follows the shepherd, leaning towards the flock; when a wolf is about it frames the shepherd, the
  // flock and the nearest wolf together, zooming out and leading towards the threat.
  const portrait = innerHeight > innerWidth
  const ease = 1 - Math.exp(-realDt * 3.2)
  const goal = cameraGoal(portrait)
  if (captureLook) Object.assign(goal, captureLook)
  view.x += (goal.x - view.x) * ease
  view.y += (goal.y - view.y) * ease
  frameZoom += (goal.zoom - frameZoom) * (1 - Math.exp(-realDt * 1.6))
  if (pasture) {
    pasture.selected = selected && mode === 'day'
    if (!pasture.selected) pasture.hover = null
    const backdrop = mode === 'title' || mode === 'card'
    const zoom = mode === 'map' ? goal.zoom : backdrop ? 0.85 : mode === 'shop' ? 1.45 : userZoom * frameZoom * PLAY_DISTANCE
    pasture.aim(view, portrait, zoom * captureZoom, mode === 'map' ? MAP_PITCH : backdrop ? 1.12 : mode === 'shop' ? 1.0 : PLAY_PITCH, mode === 'shop' ? Math.PI : 0)
    const renderStart = performance.now()
    // The painted map, title and salaš cover a phone screen whole: no need to draw the valley under them.
    if (!paintedCover() || innerWidth > 430) pasture.render(day, now / 1000, reduceMotion())
    const hudStart = performance.now()
    frameCost.renderMs += hudStart - renderStart
    frameCost.drawMs += pasture.drawMs
    if (salas) {
      salas.props?.update(salas.state, now / 1000, mode === 'day' ? realDt : 0, reduceMotion())
      salas.hud.update(salas.state, pasture, innerWidth, innerHeight)
    }
    if (hud && (mode === 'day' || mode === 'paused' || mode === 'ending' || mode === 'settings')) {
      hud.update(day, pasture, innerWidth, innerHeight, selected)
      // The camera's footprint for the map; the far edge is cut at 70 m, where figures are too small to matter.
      const clip = (p: { x: number; y: number } | null) => {
        if (!p) return null
        const d = Math.hypot(p.x - view.x, p.y - view.y)
        return d > 70 ? { x: view.x + ((p.x - view.x) * 70) / d, y: view.y + ((p.y - view.y) * 70) / d } : p
      }
      const corners = [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]].map(([x, y]) => clip(pasture!.toWorld(x, y, innerWidth, innerHeight)))
      hud.minimap.update(day, corners, now / 1000, reduceMotion())
    }
    frameCost.hudMs += performance.now() - hudStart
  }
  frameCost.ms += performance.now() - began
  frameCost.frames++
  if (!manualClock) requestAnimationFrame(frame)
}

async function boot(): Promise<void> {
  const module = await import('../game/render3d/pasture.ts')
  if (!module.webglAvailable()) {
    show(noWebglScreen())
    return
  }
  pasture = new module.Pasture(canvas, manualClock)
  // Phones (iOS Safari's memory especially): a smaller shadow map.
  if (coarsePointer.matches) pasture.shadowMapSize(1024)
  // No GPU (a software rasteriser): start on the lowest rung instead of measuring down to it.
  if (pasture.softwareRenderer()) qualityStep = QUALITY.length - 1
  applyQuality()
  // The animated glTF characters stream in after the first frame; the procedural figures stand in until then.
  if (!params.has('procedural'))
    module
      .loadCharacterModels(import.meta.env.BASE_URL)
      .then((models) => pasture?.useModels(models))
      .catch((error: unknown) => console.warn('Characters did not load; keeping the procedural figures.', error))
  applyLooks()
  goTitle()
  if (hooks) {
    Object.assign(window, {
      homeward: {
        state: () => day,
        saved: () => saved,
        mode: () => mode,
        frameCost,
        resetCost: () => Object.assign(frameCost, { ms: 0, frames: 0, logicMs: 0, steps: 0, renderMs: 0, drawMs: 0, hudMs: 0 }),
        info: () => pasture!.renderer.info.render,
        /** look2: the next frame's draw calls and triangles by what drew them (budget checks). */
        drawBreakdown: () => pasture!.drawBreakdown(),
        /** The adaptive quality rung (0 = full) and a way to force one (perf captures). */
        quality: () => qualityStep,
        setQuality: (step: number) => {
          qualityPinned = true
          qualityStep = Math.max(0, Math.min(QUALITY.length - 1, step))
          applyQuality()
        },
        toScreen: (x: number, y: number, lift = 0) => pasture!.toScreen(x, y, innerWidth, innerHeight, lift),
        selected: () => selected,
        /** Feeds one input to the next step, as a tap would (captures driven by the level bot). */
        input: (i: { goto?: { x: number; y: number } | null; chase?: number | null; home?: boolean; whistle?: boolean }) => {
          if (i.goto) pendingGoto = i.goto
          if (i.chase != null) pendingChase = i.chase
          if (i.home) pendingHome = true
          if (i.whistle) pendingWhistle = true
        },
        /** The control scheme, as the Settings sheet sets it (bots and captures). */
        setControls: (c: 'joystick' | 'tap') => {
          saved = { ...saved, settings: { ...saved.settings, controls: c } }
          persist()
          applyControls()
        },
        /** The walkable path from the shepherd to a spot (the joystick bot steers along it, as a player would). */
        pathTo: (goal: { x: number; y: number }) => findPath(day.valley, day.shepherd, goal),
        /** Shows the lost-lamb banner (captures of the event look). */
        hudEvent: () => hud?.event('lamb', t('lostLamb')),
        quitToTitle: () => goTitle(),
        /** The salaš: its state, a fresh start, and the salaš bot. */
        salas: () => salas?.state ?? null,
        startSalas: (fresh = true) => startSalas(fresh),
        salasBot: (on: boolean) => {
          if (salas) salas.bot = on
        },
        /** Herding: let the herding bot play (it reacts to wolves 1.5 s late, like a person). */
        herdBot: (on: boolean) => {
          herdAutoplay = on
        },
        /** Straight into a level's day (tests and captures). */
        startLevel: (id: number) => startLevel(id),
        openCard: (id: number) => openCard(id),
        openMap: () => openMap(),
        openSalas: () => openSalas(openMap),
        setProgress: (p: Partial<Saved['progress']>) => {
          saved = { ...saved, progress: { ...saved.progress, ...p } }
          persist()
          applyLooks()
        },
        zoom: (z: number) => {
          captureZoom = z
        },
        userZoom: () => userZoom,
        modelsReady: () => pasture!.modelsInUse,
        look: (at: { x: number; y: number } | null) => {
          captureLook = at
        },
        select: (on: boolean) => {
          selected = on
        },
        /** v1: the level bot's choice for this moment (tools/thumb-browser.ts with LEVELS=…). */
        levelThumb: (() => {
          let bot: LevelBot | null = null
          let botDay: DayState | null = null
          return (style: LevelBotStyle) => {
            if (botDay !== day) {
              bot = createLevelBot(day.seed, style)
              botDay = day
            }
            const input = levelBotInput(bot!, day)
            return { target: input.target, whistle: input.whistle, goto: input.goto ?? null, chase: input.chase ?? null, home: input.home ?? false }
          }
        })(),
        /** The one-thumb bot's choice for this moment, for tools/thumb-browser.ts. */
        thumb: (() => {
          let bot: ThumbBot | null = null
          let botDay: DayState | null = null
          return (style: 'careful' | 'naive' | 'greedy' | 'human' | 'linger') => {
            if (botDay !== day) {
              bot = createThumbBot(day.seed, style)
              botDay = day
            }
            const input = thumbInput(bot!, day)
            return { target: input.target, whistle: input.whistle, goto: input.goto ?? null, chase: input.chase ?? null, home: input.home ?? false }
          }
        })(),
      },
    })
  }
  if (manualClock) Object.assign(window, { captureFrame: frame })
  else requestAnimationFrame(frame)
}

void boot()
