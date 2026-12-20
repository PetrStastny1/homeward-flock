// Plays days in the real game with one simulated thumb on the tap-to-move controls: the bot's choice (a spot on the
// ground, a wolf, the shepherd himself to stop, or the whistle) becomes a real tap on the screen, so the camera,
// the screen-to-ground mapping, the hit tests and the HUD are all in the loop. A spot off screen is tapped at the
// screen edge in its direction, as a person would.
// The clock is stepped (?manual), so it runs the same on a machine without a GPU.
//
// Usage: node tools/capture/thumb-browser.ts <baseUrl>
// v1: LEVELS=1,5,10 plays those levels (from the day card, no upgrades) with the level bot (STYLE=careful|human).
// Look pass: CONTROLS=joystick drives the shepherd with a real dragged touch stick instead (the goal's next
// waypoint on the walkable path sets the thumb's direction, as a player steers round rocks and over bridges);
// CONTROLS=tap (default) keeps the tap-to-move thumb.
// Env: START_DAY=1 VIEW=390x844 DPR=1 DAYS=3 STYLE=careful|human|linger FPS=20 SHOTS="1@8,3@70" (day@seconds) SHOT_RESULTS=1 SHOT_SHOP=1
//      VIDEO_DAY=1 VIDEO_EVERY=4 (one video frame every N steps) OUT=/tmp/hf-capture
import { chromium, type CDPSession, type Page } from '@playwright/test'
import { mkdirSync, rmSync } from 'node:fs'

const base = process.argv[2] ?? 'http://127.0.0.1:48231/'
const [vw, vh] = (process.env.VIEW ?? '390x844').split('x').map(Number)
const dpr = Number(process.env.DPR ?? 1)
const days = Number(process.env.DAYS ?? 3)
const style = process.env.STYLE ?? 'careful'
const fps = Number(process.env.FPS ?? 20)
const out = process.env.OUT ?? '/tmp/hf-capture'
const shots = new Set((process.env.SHOTS ?? '').split(',').filter(Boolean))
const videoDay = Number(process.env.VIDEO_DAY ?? 0)
const videoEvery = Number(process.env.VIDEO_EVERY ?? 4)
const touch = vw < vh || process.env.TOUCH === '1'
const controls = process.env.CONTROLS === 'joystick' ? 'joystick' : 'tap'
mkdirSync(out, { recursive: true })
if (videoDay) {
  rmSync(`${out}/frames`, { recursive: true, force: true })
  mkdirSync(`${out}/frames`, { recursive: true })
}

interface Snapshot {
  mode: string
  time: number
  started: boolean
  result: { home: number; total: number; chased: number; ranAway: number; wool: number; stars: number } | null
  whistle: boolean
  /** Screen point to tap, and where the shepherd stands on screen (to clamp taps off screen along that line). */
  thumb: { x: number; y: number; behind: boolean } | null
  from: { x: number; y: number } | null
  herding: number
  /** The tap goes to a wolf's edge arrow (HUD), not the playfield. */
  marker: boolean
  /** Joystick: a wolf to tap, and the spot to walk to. */
  chase?: boolean
  goal?: { x: number; y: number } | null
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch })
const page: Page = await context.newPage()
page.on('pageerror', (e) => console.log('pageerror:', e.message))
// START_DAY=3 begins on that day (with the upgrades a careful player would have by then), e.g. for a video.
const startDay = Number(process.env.START_DAY ?? 1)
const levelIds = process.env.LEVELS ? process.env.LEVELS.split(',').map(Number) : null
await page.addInitScript((start) => {
  localStorage.clear()
  if (start > 1) localStorage.setItem('homeward-flock.v1', JSON.stringify({ progress: { day: start, coins: 40, upgrades: start > 2 ? ['shears'] : [], history: [] }, sound: false, locale: null }))
}, startDay)
await page.goto(`${base}?manual&test&lang=${process.env.LANG_CODE ?? 'en'}`)
await page.waitForFunction(() => 'captureFrame' in window && 'homeward' in window)
await page.evaluate((c) => (window as unknown as { homeward: { setControls: (c: string) => void } }).homeward.setControls(c), controls)
// QUALITY=2 renders without shadow maps (quicker in a GPU-less sandbox; the logic and the input path are the same).
if (process.env.QUALITY) await page.evaluate((q) => (window as unknown as { homeward: { setQuality: (q: number) => void } }).homeward.setQuality(q), Number(process.env.QUALITY))
const cdp: CDPSession = await context.newCDPSession(page)

let now = 1000
const step = async () => {
  now += 1000 / fps
  await page.evaluate((t) => (window as unknown as { captureFrame: (n: number) => void }).captureFrame(t), now)
}
for (let i = 0; i < 10; i++) await step()

const whistleBox = async () => (await page.getByTestId('whistle').boundingBox())!
let taps = 0
async function tapAt(x: number, y: number): Promise<void> {
  taps++
  if (touch) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 })
  }
}
/** The joystick thumb: down on the grass at the anchor, dragged along the wanted direction, lifted when there. */
const anchor = { x: Math.round(vw * 0.5), y: Math.round(vh * 0.7) }
let stickDown = false
let stickGoal: { x: number; y: number } | null = null
async function stickTo(dx: number, dy: number): Promise<void> {
  const point = { x: anchor.x + dx, y: anchor.y + dy, id: 3 }
  if (!stickDown) {
    taps++
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...anchor, id: 3 }] })
    stickDown = true
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
}
async function liftStick(): Promise<void> {
  if (!stickDown) return
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  stickDown = false
}
/** One joystick step towards the remembered goal: the next waypoint on the path sets the direction. */
async function steerStick(): Promise<void> {
  if (!stickGoal) return liftStick()
  const way = await page.evaluate((g) => {
    const h = (window as unknown as { homeward: { state: () => { shepherd: { x: number; y: number }; homing: boolean; shepherd_chase?: number }; pathTo: (g: { x: number; y: number }) => { x: number; y: number }[] } }).homeward
    const sh = h.state().shepherd
    const left = Math.hypot(g.x - sh.x, g.y - sh.y)
    const path = h.pathTo(g)
    const next = path.find((p) => Math.hypot(p.x - sh.x, p.y - sh.y) > 1.5) ?? g
    return { dx: next.x - sh.x, dy: next.y - sh.y, left }
  }, stickGoal)
  if (way.left < 1.2) {
    stickGoal = null
    return liftStick()
  }
  const len = Math.hypot(way.dx, way.dy) || 1
  // Full tilt far away, easing off over the last metres (the stick maps 56 px to full speed).
  const tilt = 60 * Math.min(1, 0.35 + way.left / 6)
  await stickTo((way.dx / len) * tilt, (way.dy / len) * tilt)
}
const homeBox = async () => (await page.getByTestId('home-button').boundingBox())!
async function tapWhistle(button: 'whistle' | 'home' = 'whistle'): Promise<void> {
  const b = button === 'home' ? await homeBox() : await whistleBox()
  const x = b.x + b.width / 2
  const y = b.y + b.height / 2
  if (touch) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 2 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else await page.mouse.click(x, y)
}

const snapshot = () =>
  page.evaluate((s) => {
    type P = { x: number; y: number }
    const h = (window as unknown as { homeward: { state: () => { time: number; started: boolean; result: Snapshot['result']; shepherd: P; wolves: (P & { state: string; timer: number })[] }; mode: () => string; thumb: (s: string) => { whistle: boolean; goto: P | null; chase: number | null; home: boolean }; toScreen: (x: number, y: number, lift?: number) => P & { behind: boolean } } }).homeward
    const state = h.state()
    const mode = h.mode()
    const levels = (window as unknown as { levelsMode?: boolean }).levelsMode
    const choice = mode === 'day' ? (levels ? (h as unknown as { levelThumb: typeof h.thumb }).levelThumb(s) : h.thumb(s)) : { whistle: false, goto: null, chase: null, home: false }
    // v6: the Home button is pressed only once the screen shows the home call (glowing button or the red
    // countdown): the human-like bot plays on visual cues, with the sound off.
    const called = !!document.querySelector('[data-testid="home-button"][data-calling], [data-testid="home-timer"][data-mode="call"], [data-testid="home-timer"][data-mode="now"]')
    if (choice.home && called) return { mode, time: state.time, started: state.started, result: state.result, whistle: false, home: true, thumb: null, from: null, herding: 0, marker: false, chase: false, goal: null }
    const sh = state.shepherd
    let thumb: (P & { behind: boolean }) | null = null
    if (choice.chase !== null) {
      const w = state.wolves[choice.chase]
      thumb = h.toScreen(w.x, w.y, 0.7)
      // A wolf off screen: tap its red edge arrow, as a player would (v4 HUD).
      const marker = document.querySelector<HTMLElement>(`[data-testid="wolf-marker"][data-wolf="${choice.chase}"]:not([hidden]):not(.onscreen)`)
      if (marker) {
        const r = marker.getBoundingClientRect()
        thumb = { x: r.x + r.width / 2, y: r.y + r.height / 2, behind: false }
        return { mode, time: state.time, started: state.started, result: state.result, whistle: false, home: false, thumb, from: null, herding: 0, marker: true, chase: true, goal: null }
      }
    } else if (choice.goto) {
      // A tap on the shepherd himself (to stop him) aims at his body, not his feet.
      const d = Math.hypot(choice.goto.x - sh.x, choice.goto.y - sh.y)
      // A far spot (maybe behind the camera) is aimed at 9 m along its direction, then pushed to the screen edge.
      const k = d > 9 ? 9 / d : 1
      thumb = h.toScreen(sh.x + (choice.goto.x - sh.x) * k, sh.y + (choice.goto.y - sh.y) * k, d < 1.2 ? 1.1 : 0)
      if (d > 9) {
        const far = h.toScreen(sh.x + (choice.goto.x - sh.x) * k * 6, sh.y + (choice.goto.y - sh.y) * k * 6, 0)
        if (!far.behind) thumb = { ...thumb, x: thumb.x + (far.x - thumb.x) * 2, y: thumb.y + (far.y - thumb.y) * 2 }
        else thumb = { ...thumb, x: thumb.x + (thumb.x - h.toScreen(sh.x, sh.y).x) * 4, y: thumb.y + (thumb.y - h.toScreen(sh.x, sh.y).y) * 4 }
      }
    }
    return { mode, time: state.time, started: state.started, result: state.result, whistle: choice.whistle, home: false, thumb, from: h.toScreen(sh.x, sh.y, 1), marker: false, chase: choice.chase !== null, goal: choice.goto, herding: Math.max(0, ...state.wolves.filter((w) => w.state === 'herding').map((w) => w.timer)) }
  }, style)

const results: Snapshot['result'][] = []
let videoFrame = 0
if (levelIds) await page.evaluate(() => Object.assign(window, { levelsMode: true }))
const rounds = levelIds ? levelIds.length : days
for (let d = 1; d <= rounds; d++) {
  if (levelIds) {
    // The days before it won (one star each) and the gifts that brings (the dairy with day 9), nothing bought.
    await page.evaluate((id) => {
      const h = (window as unknown as { homeward: { openCard: (id: number) => void; setProgress: (p: Record<string, unknown>) => void } }).homeward
      h.setProgress({ stars: Array.from({ length: id - 1 }, () => 1), buildings: { shed: 0, pens: 0, kennel: 0, fences: 0, dairy: id >= 10 ? 1 : 0, bridge: 0 } })
      h.openCard(id)
    }, levelIds[d - 1])
    await page.getByTestId('start-level').click()
  } else await page.getByTestId(d === 1 ? (startDay > 1 ? 'continue' : 'play') : 'back').click()
  let n = 0
  const taken = new Set<string>()
  // The intro splash fades by itself; the day starts at the first touch.
  for (;;) {
    const snap = await snapshot()
    if (snap.mode !== 'day') {
      if (snap.mode === 'ending' || snap.mode === 'results') break
      await step()
      continue
    }
    // A video frame is taken before the tap, never between a tap and the next step: a slow screenshot there
    // lets the browser see the finger held down long enough to count as a hold (quick move), not a tap.
    if (videoDay === d && n % videoEvery === 0) await page.screenshot({ path: `${out}/frames/${String(videoFrame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 88, timeout: 180_000 })
    // The bot paces itself (it looks again twice a second), so every choice it makes is acted on.
    if (controls === 'joystick') {
      // Whistle, Home and wolves are taps (the thumb comes off the stick first); walking is the stick.
      if (snap.home || snap.whistle || snap.marker || snap.chase) {
        await liftStick()
        stickGoal = null
        if (snap.home) await tapWhistle('home')
        else if (snap.whistle) await tapWhistle()
        else if (snap.thumb) await tapAt(snap.thumb.x, snap.thumb.y)
      } else {
        if (snap.goal) stickGoal = snap.goal
        await steerStick()
      }
    } else {
      if (snap.home) await tapWhistle('home')
      else if (snap.whistle) await tapWhistle()
      else if (snap.marker && snap.thumb) await tapAt(snap.thumb.x, snap.thumb.y)
      else if (snap.thumb && snap.from) {
        const b = await whistleBox()
        // Taps stay on the playfield: below the top HUD (the bar, the clock, the menu button and the map card), above the bottom edge, off the whistle button.
        const box = { x0: 12, x1: vw - 12, y0: 285, y1: vh - 24 }
        let { x, y } = snap.thumb
        if (snap.thumb.behind) y = vh * 2
        if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) {
          // Off screen: tap at the edge along the line from the shepherd.
          const dx = x - snap.from.x
          const dy = y - snap.from.y
          let t = 1
          if (dx) t = Math.min(t, Math.max((box.x0 - snap.from.x) / dx, (box.x1 - snap.from.x) / dx))
          if (dy) t = Math.min(t, Math.max((box.y0 - snap.from.y) / dy, (box.y1 - snap.from.y) / dy))
          x = snap.from.x + dx * t
          y = snap.from.y + dy * t
        }
        if (x > b.x - 6 && y > b.y - 6) x = b.x - 10
        const hb = await page.getByTestId('home-button').boundingBox()
        if (hb && x < hb.x + hb.width + 6 && y > hb.y - 6) x = hb.x + hb.width + 10
        if (process.env.DEBUG) console.log(`t=${snap.time.toFixed(1)} tap ${x.toFixed(0)},${y.toFixed(0)} from ${snap.from.x.toFixed(0)},${snap.from.y.toFixed(0)} want ${snap.thumb.x.toFixed(0)},${snap.thumb.y.toFixed(0)}`)
        await tapAt(x, y)
      }
    }
    // SHOT_HERD: one picture per day of a sheep being driven off, a second into it.
    if (process.env.SHOT_HERD && snap.herding > 1 && !taken.has('herd')) {
      taken.add('herd')
      await page.screenshot({ path: `${out}/day${d}-herding.png` })
    }
    for (const key of shots) {
      const [sd, ss] = key.split('@').map(Number)
      if (sd === d && snap.time >= ss && !taken.has(key)) {
        taken.add(key)
        await page.screenshot({ path: `${out}/day${d}-${ss}s.png` })
      }
    }
    await step()
    n++
    if (process.env.PROGRESS && n % 100 === 0) console.log(`  step ${n}, day time ${snap.time.toFixed(1)} s`)
  }
  await liftStick()
  stickGoal = null
  // Ending pause, then the results count up.
  for (let i = 0; i < fps * 2; i++) {
    if (videoDay === d && i % videoEvery === 0) await page.screenshot({ path: `${out}/frames/${String(videoFrame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 88 })
    await step()
  }
  await page.getByTestId('results').waitFor()
  const result = (await snapshot()).result
  results.push(result)
  console.log(`${levelIds ? `level ${levelIds[d - 1]}` : `day ${d}`} (${taps} taps so far): home ${result!.home}/${result!.total} (${Math.round((result!.home / result!.total) * 100)}%), chased ${result!.chased}, left out ${result!.ranAway}, wool ${result!.wool.toFixed(1)}, stars ${result!.stars}${levelIds ? `, goal ${(result as unknown as { goalMet: boolean }).goalMet ? 'met' : 'missed'}` : ''}`)
  await page.waitForTimeout(1800)
  if (videoDay === d) for (let i = 0; i < 30; i++) await page.screenshot({ path: `${out}/frames/${String(videoFrame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 88 })
  if (process.env.SHOT_RESULTS) await page.screenshot({ path: `${out}/day${d}-results.png` })
  if (levelIds) continue
  await page.getByTestId('shop').click()
  for (const id of ['shears', 'fence', 'dog2']) {
    const b = page.getByTestId(`buy-${id}`)
    if ((await b.count()) && (await b.isEnabled())) await b.click()
  }
  if (process.env.SHOT_SHOP && d === 2) await page.screenshot({ path: `${out}/day${d}-shop.png` })
}
await browser.close()
