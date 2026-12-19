import '../styles/main.css'
import { createThumbBot, thumbInput, type ThumbBot } from '../game/logic/bot.ts'
import { STEP, recipeForDay, type UpgradeId } from '../game/logic/config.ts'
import { NO_INPUT, advance, createDay, dayFraction, type DayEvent, type DayInput, type DayState } from '../game/logic/day.ts'
import { buyUpgrade, completeDay, lambsAfter, NEW_PROGRESS } from '../game/logic/economy.ts'
import { Sound } from '../game/feedback/audio.ts'
import { loadSave, writeSave, type Saved } from '../game/storage/save.ts'
import type { Pasture } from '../game/render3d/pasture.ts'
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
let pendingWhistle = false
let pendingDog: { x: number; y: number } | null = null
/** The pointer that steers: the first one down. Others only tap. */
let steering: number | null = null

const TAP_MS = 220
const TAP_MOVE = 14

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
  const input: DayInput = { target: steerTarget(), dir: keyDir(), whistle: pendingWhistle, sendDog: pendingDog }
  pendingWhistle = false
  pendingDog = null
  return input
}

canvas.addEventListener('pointerdown', (e) => {
  sound.unlock()
  if (mode !== 'day') return
  e.preventDefault()
  canvas.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, downAt: performance.now() })
  if (steering === null) steering = e.pointerId
})
canvas.addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId)
  if (!f) return
  f.x = e.clientX
  f.y = e.clientY
})
for (const type of ['pointerup', 'pointercancel'] as const) {
  canvas.addEventListener(type, (e) => {
    const f = fingers.get(e.pointerId)
    if (!f) return
    fingers.delete(e.pointerId)
    if (steering === e.pointerId) steering = null
    // A quick tap sends the dog there.
    const quick = performance.now() - f.downAt < TAP_MS && Math.hypot(f.x - f.startX, f.y - f.startY) < TAP_MOVE
    if (type === 'pointerup' && quick && mode === 'day' && pasture) pendingDog = pasture.toWorld(f.x, f.y, innerWidth, innerHeight)
  })
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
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
  }
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => {
  keys.clear()
  fingers.clear()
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
        : { x: day.shepherd.x + (day.flock.x - day.shepherd.x) * lean, y: day.shepherd.y + (day.flock.y - day.shepherd.y) * lean + (touch || portrait ? 7 : 3) }
  const ease = 1 - Math.exp(-realDt * 3.2)
  view.x += (goal.x - view.x) * ease
  view.y += (goal.y - view.y) * ease
  if (pasture) {
    pasture.aim(view, portrait, mode === 'title' ? 1.15 : 1, mode === 'title' ? 1.12 : 0.98)
    const renderStart = performance.now()
    pasture.render(day, now / 1000, reducedMotion.matches)
    const hudStart = performance.now()
    frameCost.renderMs += hudStart - renderStart
    frameCost.drawMs += pasture.drawMs
    if (hud && (mode === 'day' || mode === 'paused' || mode === 'ending')) hud.update(day, pasture, innerWidth, innerHeight)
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
  goTitle()
  if (hooks) {
    Object.assign(window, {
      homeward: {
        state: () => day,
        mode: () => mode,
        frameCost,
        resetCost: () => Object.assign(frameCost, { ms: 0, frames: 0, logicMs: 0, steps: 0, renderMs: 0, drawMs: 0, hudMs: 0 }),
        info: () => pasture!.renderer.info.render,
        toScreen: (x: number, y: number) => pasture!.toScreen(x, y, innerWidth, innerHeight),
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
            return { target: input.target, whistle: input.whistle }
          }
        })(),
      },
    })
  }
  if (manualClock) Object.assign(window, { captureFrame: frame })
  else requestAnimationFrame(frame)
}

void boot()
