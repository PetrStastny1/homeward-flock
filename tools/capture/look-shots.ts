// Look pass phone screenshots (390×844 at DPR 2) of every screen in the new style, through the ?test hooks on a
// stepped clock: the four reference screens (map, day card, salaš, pasture) and the rest of the UI (title,
// settings, pause, confirm, results with stars and a rank-up, a missed goal, the fair card, an event banner,
// a building toast, the first-move hint, the joystick in use).
// Usage: node tools/capture/look-shots.ts <baseUrl> <outDir>   (ONLY=map,card … to pick; LANG_CODE=en)
import { chromium, type CDPSession } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [base = 'http://127.0.0.1:48331/', out = '/tmp/look'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
const page = await context.newPage()
const cdp: CDPSession = await context.newCDPSession(page)
page.on('pageerror', (e) => console.log('pageerror:', e.message))
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()))
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?manual&test&lang=${process.env.LANG_CODE ?? 'cs'}`)
await page.waitForFunction(() => 'captureFrame' in window)
await page.waitForFunction(() => (window as any).homeward?.modelsReady?.() ?? true, undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
await page.evaluate(() => document.fonts.ready)
// Full quality (the sandbox has no GPU, so the game would start on its lowest rung).
await page.evaluate((q) => (window as any).homeward.setQuality(q), Number(process.env.QUALITY ?? 0))
let now = 1000
const step = async (n: number, ms = 1000 / 30) => {
  for (let i = 0; i < n; i++) {
    now += ms
    await page.evaluate((t) => (window as any).captureFrame(t), now)
  }
}
const hw = (fn: string) => page.evaluate(`(() => { const h = window.homeward; ${fn} })()`)
const only = process.env.ONLY?.split(',')
const want = (name: string) => !only || only.includes(name)
const shot = async (name: string, wait = 450) => {
  if (!want(name)) return
  await page.waitForTimeout(wait)
  await step(2)
  await page.screenshot({ path: `${out}/${name}.png` })
  console.log('wrote', name)
}
const progress = `h.setProgress({ stars: [3, 2, 3, 3, 2, 2], coins: 340, xp: 300 })`
/** A day under way with the flock grazing round the shepherd on a good meadow, in the late-afternoon light. */
const grazing = async (level: number, at = 0.55) => {
  await hw(`h.startLevel(${level})`)
  await step(5)
  await hw(`const s = h.state(); s.started = true; s.time = s.length * ${at}; for (const w of s.wolves) w.state = 'waiting'; s.wolvesSpawned = 99;
    const m = s.valley.patches.filter((p) => !p.prize).reduce((a, b) => (b.quality > a.quality ? b : a));
    s.shepherd.x = m.x; s.shepherd.y = m.y + 3;
    s.sheep.forEach((sh, i) => { const a = i * 2.4, r = 4 + (i % 4) * 2.6; sh.x = m.x + Math.cos(a) * r; sh.y = m.y - 2 + Math.sin(a) * r * 0.9; sh.wentOut = true; sh.wool = 0.55 + (i % 3) * 0.2 });
    s.dogs[0].x = m.x + 9; s.dogs[0].y = m.y + 6;`)
  await step(50)
}

await step(10)
await shot('ui-title', 900)

if (want('ui-settings')) {
  await page.getByTestId('settings').click()
  await step(5)
  await shot('ui-settings')
  await page.getByTestId('settings-back').click()
}

// The reference screens.
await hw(progress)
await hw('h.openMap()')
await step(60)
await shot('map', 600)
await hw('h.openCard(1)')
await step(20)
await shot('card')
await hw('h.openCard(5)')
await step(10)
await shot('ui-fair')
await hw(`h.setProgress({ coins: 1200, xp: 2600, stars: Array.from({ length: 19 }, () => 3), buildings: { shed: 3, pens: 3, kennel: 3, fences: 3, dairy: 3, bridge: 1 } })`)
await hw('h.openSalas()')
await step(70)
await shot('salas', 600)
await hw(`h.setProgress({ coins: 900, xp: 2600, stars: Array.from({ length: 19 }, () => 3), buildings: { shed: 1, pens: 2, kennel: 1, fences: 1, dairy: 1, bridge: 1 } })`)
await hw('h.openSalas()')
await step(30)
if (want('ui-toast')) {
  const buy = page.locator('[data-testid^="buy-"]:enabled').first()
  if (await buy.count()) {
    await buy.click()
    await step(10)
    await shot('ui-toast', 500)
  }
}

await grazing(7)
await shot('pasture', 300)
// The first-move hint at the start of a day.
await hw('h.startLevel(2)')
await step(80)
await shot('ui-hint', 2600)
// The joystick in use: a held thumb at the bottom left, pushed up and to the right.
if (want('ui-joystick')) {
  await grazing(3, 0.4)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 96, y: 690, id: 7 }] })
  await step(2)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 136, y: 652, id: 7 }] })
  await step(30)
  await shot('ui-joystick', 100)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
// An event: a lost lamb found (the banner over the day).
if (want('ui-event')) {
  await grazing(6, 0.35)
  await hw(`h.hudEvent && h.hudEvent('lamb')`)
  await step(4)
  await shot('ui-event', 400)
}
if (want('ui-pause')) {
  await grazing(4, 0.3)
  await page.getByTestId('pause-button').click()
  await step(5)
  await shot('ui-pause')
  await page.getByTestId('resume').click()
}
// Results of a won level with three stars, the coins flying to the purse and a new rank.
const finish = async (level: number, won: boolean) => {
  await hw(`h.setProgress({ xp: 125, coins: 340, stars: [] })`)
  await hw(`h.startLevel(${level})`)
  await step(5)
  await hw(`const s = h.state(); s.started = true; s.time = s.length * 0.7; for (const w of s.wolves) w.state = 'waiting';
    s.sheep.forEach((sheep, i) => { sheep.state = ${won} || i % 3 ? 'penned' : 'gone'; sheep.x = 92 + (i % 6) * 3; sheep.y = 244 + Math.floor(i / 6) * 3; sheep.wool = ${won ? 0.95 : 0.1} })`)
  await step(150)
}
if (want('ui-results') || want('ui-reward')) {
  await finish(1, true)
  await page.waitForTimeout(1500)
  await step(2)
  await shot('ui-reward', 0)
  await page.waitForTimeout(2200)
  await shot('ui-results', 0)
}
if (want('ui-missed')) {
  await finish(3, false)
  await page.waitForTimeout(3000)
  await shot('ui-missed', 0)
}
if (want('ui-confirm')) {
  await hw('h.quitToTitle && h.quitToTitle()')
  await step(10)
  const next = page.getByTestId('new-game')
  if (await next.count()) {
    await next.click()
    await step(5)
    await shot('ui-confirm')
  }
}
await browser.close()
