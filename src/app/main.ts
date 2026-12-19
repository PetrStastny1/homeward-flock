import '../styles/main.css'
import { createThumbBot, thumbInput, type ThumbBot } from '../game/logic/bot.ts'
import { STEP, recipeForDay, type UpgradeId } from '../game/logic/config.ts'
import { NO_INPUT, advance, createDay, dayFraction, type DayEvent, type DayInput, type DayState } from '../game/logic/day.ts'
import { buyUpgrade, completeDay, lambsAfter, NEW_PROGRESS } from '../game/logic/economy.ts'
import { Sound } from '../game/feedback/audio.ts'
import { loadSave, writeSave, type Saved } from '../game/storage/save.ts'
import type { Pasture } from '../game/render3d/pasture.ts'
import { SHEPHERD_SCALE, WOLF_SCALE } from '../game/render3d/scale.ts'
import { Hud } from '../ui/hud.ts'
import { dayIntro, noWebglScreen, pauseScreen, resultScreen, shopScreen, titleScreen } from '../ui/screens.ts'
import { currentLocale, detectLocale, setLocale } from '../i18n/i18n.ts'

type Mode = 'title' | 'day' | 'paused' | 'ending' | 'results' | 'shop'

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
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

let saved: Saved = loadSave()
setLocale(saved.locale ?? detectLocale())
sound.enabled = saved.sound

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
const ZOOM_MIN = 0.72
const ZOOM_MAX = 1.6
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

function keyDir(): { x: number; y: number } | null {
  const x = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0)
  const y = (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0)
  return x || y ? { x, y } : null
}

/** Input for the next logic steps; one-shot actions go to the first step only. */
function currentInput(): DayInput {
  const input: DayInput = { target: steerTarget(), dir: keyDir(), whistle: pendingWhistle, sendDog: null, goto: pendingGoto, chase: pendingChase }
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
  if (!pasture) return
  if (onShepherd(x, y)) {
    selected = !selected
    if (selected) pendingGoto = { x: day.shepherd.x, y: day.shepherd.y }
    sound.select()
    return
  }
  const wolf = wolfAt(x, y)
  if (wolf !== null) {
    pendingChase = wolf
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
  fingers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, downAt: performance.now() })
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
  if (mode === 'day' && e.code === 'KeyP') {
    pause()
    return
  }
  if (mode !== 'day') return
  if (MOVE_KEYS.has(e.code)) {
    e.preventDefault()
    keys.add(e.code)
  } else if (e.code === 'Space') {
    e.preventDefault()
    pendingWhistle = true
  } else if (e.code === 'Equal' || e.code === 'NumpadAdd') setZoom(userZoom / 1.15)
  else if (e.code === 'Minus' || e.code === 'NumpadSubtract') setZoom(userZoom * 1.15)
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => {
  keys.clear()
  fingers.clear()
  pinchedFingers.clear()
  pinch = null
  steering = null
  if (mode === 'day') pause()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    sound.suspend()
    if (mode === 'day') pause()
  } else sound.unlock()
})
addEventListener('resize', resize)

// ---------- Flow ----------

function persist(): void {
  writeSave(saved)
}

function seedFor(dayNumber: number): number {
  return dayNumber * 1013 + 7
}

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
  day = createAttract()
  attractBot = createThumbBot(3)
  show(
    titleScreen(saved.progress, saved.sound, {
      play: startDay,
      newGame: () => {
        saved = { ...saved, progress: NEW_PROGRESS }
        persist()
        goTitle()
      },
      toggleSound: () => {
        saved = { ...saved, sound: !saved.sound }
        sound.setEnabled(saved.sound)
        persist()
        goTitle()
      },
      toggleLanguage: () => {
        const next = currentLocale() === 'cs' ? 'en' : 'cs'
        setLocale(next)
        saved = { ...saved, locale: next }
        persist()
        goTitle()
      },
    }),
  )
}

function startDay(): void {
  sound.unlock()
  sound.tap()
  const progress = saved.progress
  day = createDay({ day: progress.day, seed: seedFor(progress.day), upgrades: progress.upgrades, sheep: forcedSheep })
  view = { x: day.shepherd.x, y: day.shepherd.y }
  mode = 'day'
  fingers.clear()
  steering = null
  selected = false
  hud = new Hud(hudRoot, !matchMedia('(pointer: coarse)').matches)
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
  hudRoot.hidden = false
  const recipe = recipeForDay(progress.day)
  show(dayIntro(progress.day, day.sheep.length, progress.day > 1 ? lambsAfter(progress.day - 1) : 0, recipe.wolves))
  const intro = screen.firstElementChild
  setTimeout(() => {
    if (screen.firstElementChild === intro) show(null)
  }, 2400)
}

function pause(): void {
  if (mode !== 'day') return
  mode = 'paused'
  keys.clear()
  fingers.clear()
  pinchedFingers.clear()
  pinch = null
  steering = null
  show(
    pauseScreen(saved.sound, {
      resume: () => {
        mode = 'day'
        show(null)
      },
      restart: startDay,
      toggleSound: () => {
        saved = { ...saved, sound: !saved.sound }
        sound.setEnabled(saved.sound)
        persist()
        mode = 'day'
        pause()
      },
    }),
  )
}

function showResults(): void {
  const result = day.result!
  const shears = saved.progress.upgrades.includes('shears')
  const playedDay = saved.progress.day
  const done = completeDay(saved.progress, result)
  saved = { ...saved, progress: done.progress }
  persist()
  mode = 'results'
  hudRoot.hidden = true
  show(
    resultScreen(result, done.earned, saved.progress, playedDay, shears, { next: startDay, shop: openShop }, (i) => {
      if (i % 2 === 0) sound.bleat(1 + (i % 5) * 0.06)
      sound.coin(i % 8)
    }),
  )
}

function openShop(): void {
  mode = 'shop'
  show(
    shopScreen(
      saved.progress,
      (id: UpgradeId) => {
        const next = buyUpgrade(saved.progress, id)
        if (!next) return
        saved = { ...saved, progress: next }
        persist()
        sound.coin()
        openShop()
      },
      // Back from the salaš: straight into the next day.
      startDay,
    ),
  )
}

// ---------- Feedback ----------

function react(events: DayEvent[]): void {
  for (const e of events) {
    switch (e.type) {
      case 'bleat':
        sound.bleat(0.9 + (e.sheep % 7) * 0.05)
        break
      case 'woolUp': {
        const s = day.sheep[e.sheep]
        pasture?.puff(s.x, s.y, 2.2 + s.wool)
        if (s.wool >= 0.99) sound.puff()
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
      case 'whistle':
        sound.whistle()
        break
      case 'golden':
        sound.bell()
        break
      case 'wolfWarn':
        sound.growl()
        break
      case 'bolt':
        sound.bleat(1.35)
        break
      case 'rescued':
        sound.bleat(1.1)
        sound.coin()
        break
      case 'night':
        sound.growl()
        break
      case 'penned':
        sound.gate()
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
  const ratio = Math.min(2, devicePixelRatio || 1) * resolutionScale
  pasture.setSize(innerWidth, innerHeight, ratio)
}

/** Render resolution steps down when frames run long (slow phones) and never back up in a session. */
const RESOLUTION_STEPS = [1, 0.8, 0.65, 0.5]
let resolutionStep = 0
let resolutionScale = 1
let slowAverage = 1 / 60
let sampled = 0
function adaptResolution(realDt: number): void {
  if (resolutionStep >= RESOLUTION_STEPS.length - 1) return
  slowAverage = slowAverage * 0.97 + realDt * 0.03
  if (++sampled > 90 && slowAverage > 1 / 50) {
    sampled = 0
    slowAverage = 1 / 60
    resolutionStep++
    resolutionScale = RESOLUTION_STEPS[resolutionStep]
    resize()
  }
}

function frame(now: number): void {
  const began = performance.now()
  const realDt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : STEP
  lastFrame = now
  if (!manualClock && (mode === 'day' || mode === 'title')) adaptResolution(realDt)

  const logicStart = performance.now()
  const stepsBefore = Math.round(day.time * 60)
  if (mode === 'title') {
    // The clock is held at the golden hour; the bot only nudges the shepherd now and then.
    day.time = day.length * ATTRACT_HOUR
    advance(day, realDt, (s) => (Math.floor(lastFrame / 6000) % 3 === 0 ? thumbInput(attractBot, s) : NO_INPUT))
  } else if (mode === 'day') {
    promoteHolds()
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

  // Camera: follows the shepherd, leaning a little towards the flock; on touch it sits so he is above the thumb.
  const portrait = innerHeight > innerWidth
  const touch = matchMedia('(pointer: coarse)').matches
  const lean = 0.3
  const goal =
    mode === 'title'
      ? { x: day.flock.x, y: day.flock.y - 4 }
      : mode === 'ending' || mode === 'results' || mode === 'shop'
        ? { x: day.valley.home.x, y: day.valley.home.y - 8 }
        : { x: day.shepherd.x + (day.flock.x - day.shepherd.x) * lean, y: day.shepherd.y + (day.flock.y - day.shepherd.y) * lean - (touch || portrait ? 2.5 : 1.5) }
  if (captureLook) Object.assign(goal, captureLook)
  const ease = 1 - Math.exp(-realDt * 3.2)
  view.x += (goal.x - view.x) * ease
  view.y += (goal.y - view.y) * ease
  if (pasture) {
    pasture.selected = selected && mode === 'day'
    if (!pasture.selected) pasture.hover = null
    pasture.aim(view, portrait, (mode === 'title' ? 1.4 : userZoom) * captureZoom, mode === 'title' ? 1.12 : 0.98)
    const renderStart = performance.now()
    pasture.render(day, now / 1000, reducedMotion.matches)
    const hudStart = performance.now()
    frameCost.renderMs += hudStart - renderStart
    frameCost.drawMs += pasture.drawMs
    if (hud && (mode === 'day' || mode === 'paused' || mode === 'ending')) hud.update(day, pasture, innerWidth, innerHeight, selected)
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
  resize()
  // The animated glTF characters stream in after the first frame; the procedural figures stand in until then.
  if (!params.has('procedural'))
    module
      .loadCharacterModels(import.meta.env.BASE_URL)
      .then((models) => pasture?.useModels(models))
      .catch((error: unknown) => console.warn('Characters did not load; keeping the procedural figures.', error))
  goTitle()
  if (hooks) {
    Object.assign(window, {
      homeward: {
        state: () => day,
        mode: () => mode,
        frameCost,
        resetCost: () => Object.assign(frameCost, { ms: 0, frames: 0, logicMs: 0, steps: 0, renderMs: 0, drawMs: 0, hudMs: 0 }),
        info: () => pasture!.renderer.info.render,
        toScreen: (x: number, y: number, lift = 0) => pasture!.toScreen(x, y, innerWidth, innerHeight, lift),
        selected: () => selected,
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
        /** The one-thumb bot's choice for this moment, for tools/thumb-browser.ts. */
        thumb: (() => {
          let bot: ThumbBot | null = null
          let botDay: DayState | null = null
          return (style: 'careful' | 'naive' | 'greedy') => {
            if (botDay !== day) {
              bot = createThumbBot(day.seed, style)
              botDay = day
            }
            const input = thumbInput(bot!, day)
            return { target: input.target, whistle: input.whistle, goto: input.goto ?? null, chase: input.chase ?? null }
          }
        })(),
      },
    })
  }
  if (manualClock) Object.assign(window, { captureFrame: frame })
  else requestAnimationFrame(frame)
}

void boot()
