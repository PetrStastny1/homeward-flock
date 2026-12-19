// Plays days in the real game with one simulated thumb: the bot's target is turned into a screen point and sent
// as real touch events, so the camera, the hold-to-steer mapping and the HUD are all in the loop.
// The clock is stepped (?manual), so it runs the same on a machine without a GPU.
//
// Usage: node tools/capture/thumb-browser.ts <baseUrl>
// Env: VIEW=390x844 DPR=1 DAYS=3 STYLE=careful FPS=20 SHOTS="1@8,3@70" (day@seconds) SHOT_RESULTS=1 SHOT_SHOP=1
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
  target: { x: number; y: number } | null
  whistle: boolean
  thumb: { x: number; y: number; behind: boolean } | null
  herding: number
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch })
const page: Page = await context.newPage()
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?manual&test&lang=${process.env.LANG_CODE ?? 'en'}`)
await page.waitForFunction(() => 'captureFrame' in window && 'homeward' in window)
const cdp: CDPSession = await context.newCDPSession(page)

let now = 1000
const step = async () => {
  now += 1000 / fps
  await page.evaluate((t) => (window as unknown as { captureFrame: (n: number) => void }).captureFrame(t), now)
}
for (let i = 0; i < 10; i++) await step()

const whistleBox = async () => (await page.getByTestId('whistle').boundingBox())!
let thumbDown = false
async function thumb(type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0): Promise<void> {
  if (touch) {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  } else {
    const t = type === 'touchStart' ? 'mousePressed' : type === 'touchEnd' ? 'mouseReleased' : 'mouseMoved'
    await cdp.send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', buttons: type === 'touchEnd' ? 0 : 1, clickCount: 1 })
  }
}
async function tapWhistle(): Promise<void> {
  const b = await whistleBox()
  const x = b.x + b.width / 2
  const y = b.y + b.height / 2
  if (touch) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 2 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else await page.mouse.click(x, y)
}

const snapshot = () =>
  page.evaluate((s) => {
    const h = (window as unknown as { homeward: { state: () => { time: number; started: boolean; result: Snapshot['result']; wolves: { state: string; timer: number }[] }; mode: () => string; thumb: (s: string) => { target: { x: number; y: number } | null; whistle: boolean }; toScreen: (x: number, y: number) => { x: number; y: number; behind: boolean } } }).homeward
    const state = h.state()
    const mode = h.mode()
    const choice = mode === 'day' ? h.thumb(s) : { target: null, whistle: false }
    return { mode, time: state.time, started: state.started, result: state.result, target: choice.target, whistle: choice.whistle, thumb: choice.target ? h.toScreen(choice.target.x, choice.target.y) : null, herding: Math.max(0, ...state.wolves.filter((w) => w.state === 'herding').map((w) => w.timer)) }
  }, style)

const results: Snapshot['result'][] = []
let videoFrame = 0
for (let d = 1; d <= days; d++) {
  await page.getByTestId(d === 1 ? 'play' : 'back').click()
  let nextDecision = 0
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
    if (snap.time >= nextDecision || !snap.started) {
      nextDecision = snap.time + 0.25
      if (snap.whistle) {
        if (thumbDown) await thumb('touchEnd')
        thumbDown = false
        await tapWhistle()
      } else if (snap.thumb) {
        const b = await whistleBox()
        let x = Math.min(vw - 8, Math.max(8, snap.thumb.x))
        let y = Math.min(vh - 8, Math.max(120, snap.thumb.y))
        // A thumb steers round the whistle button rather than onto it.
        if (x > b.x - 6 && y > b.y - 6) x = b.x - 10
        if (snap.thumb.behind) y = vh - 8
        await thumb(thumbDown ? 'touchMove' : 'touchStart', x, y)
        thumbDown = true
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
    if (videoDay === d && n % videoEvery === 0) await page.screenshot({ path: `${out}/frames/${String(videoFrame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 88, timeout: 180_000 })
    await step()
    n++
  }
  if (thumbDown) await thumb('touchEnd')
  thumbDown = false
  // Ending pause, then the results count up.
  for (let i = 0; i < fps * 2; i++) {
    if (videoDay === d && i % videoEvery === 0) await page.screenshot({ path: `${out}/frames/${String(videoFrame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 88 })
    await step()
  }
  await page.getByTestId('results').waitFor()
  const result = (await snapshot()).result
  results.push(result)
  console.log(`day ${d}: home ${result!.home}/${result!.total} (${Math.round((result!.home / result!.total) * 100)}%), chased ${result!.chased}, left out ${result!.ranAway}, wool ${result!.wool.toFixed(1)}, stars ${result!.stars}`)
  await page.waitForTimeout(1800)
  if (videoDay === d) for (let i = 0; i < 30; i++) await page.screenshot({ path: `${out}/frames/${String(videoFrame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 88 })
  if (process.env.SHOT_RESULTS) await page.screenshot({ path: `${out}/day${d}-results.png` })
  await page.getByTestId('shop').click()
  for (const id of ['shears', 'fence', 'dog2']) {
    const b = page.getByTestId(`buy-${id}`)
    if ((await b.count()) && (await b.isEnabled())) await b.click()
  }
  if (process.env.SHOT_SHOP && d === 2) await page.screenshot({ path: `${out}/day${d}-shop.png` })
}
await browser.close()
