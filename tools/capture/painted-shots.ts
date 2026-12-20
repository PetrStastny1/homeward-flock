// painted: phone screenshots (390×844 at DPR 2) of the painted pasture on a stepped clock, through the ?test hooks.
//   midday:  the flock grazing round the shepherd below the stream, the bridge and the far cabin ahead (the same
//            framing as Petr's reference; tools/capture/painted-compare.py puts the two side by side);
//   wolf:    a wolf driving a sheep off, the shepherd sent after it (pursuit line, target ring, zoom-out);
//   evening: dusk, Home pressed, the shepherd leading the flock down the valley to the pen.
// VIEW=1280x720 shoots a desktop window instead (DPR 1).
// Usage: node tools/capture/painted-shots.ts <baseUrl> <outDir>   (ONLY=midday,wolf,evening; QUALITY=0; LEVEL=7)
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [base = 'http://127.0.0.1:48331/', out = '/tmp/painted'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const [vw, vh] = (process.env.VIEW ?? '390x844').split('x').map(Number)
const phone = vw < vh
const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: Number(process.env.DPR ?? (phone ? 2 : 1)), hasTouch: phone, isMobile: phone })
const page = await context.newPage()
page.on('pageerror', (e) => console.log('pageerror:', e.message))
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()))
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?manual&test&lang=${process.env.LANG_CODE ?? 'cs'}`)
await page.waitForFunction(() => 'captureFrame' in window)
await page.waitForFunction(() => (window as any).homeward?.modelsReady?.() ?? true, undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
await page.evaluate(() => document.fonts.ready)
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
const shot = async (name: string) => {
  // The full-size art streams in a few seconds after the pasture starts.
  await page.waitForTimeout(3600)
  await step(2)
  await page.screenshot({ path: `${out}/${name}.png` })
  console.log('wrote', name)
}
const level = Number(process.env.LEVEL ?? 7)
/** The flock spread round (x, y) grazing, the shepherd standing, the dog lying a little to the right. */
const scatter = (x: number, y: number, at: number) => `{
  const s = h.state(); s.started = true; s.time = s.length * ${at}; for (const w of s.wolves) w.state = 'waiting'; s.wolvesSpawned = 99;
  s.shepherd.x = ${x}; s.shepherd.y = ${y}; s.shepherd.vx = 0; s.shepherd.vy = 0; s.shepherd.heading = -Math.PI / 2; s.shepherd.dest = null; s.shepherd.path = [];
  s.sheep.forEach((sh, i) => { const a = ((i * 2.399) % 6.283), r = 4 + (i % 6) * 1.9; sh.x = ${x} + Math.cos(a) * r * 1.5; sh.y = ${y} - 5 + Math.sin(a) * r * 0.9; sh.vx = 0; sh.vy = 0; sh.heading = a * 3; sh.wentOut = true; sh.wool = 0.75 + (i % 3) * 0.12 });
  s.dogs[0].x = ${x} + 9; s.dogs[0].y = ${y} - 13; s.dogs[0].vx = 0; s.dogs[0].vy = 0; s.dogs[0].heading = Math.PI;
}`

if (want('midday')) {
  await hw(`h.startLevel(${level})`)
  await step(5)
  const at = { x: Number(process.env.SX ?? 134), y: Number(process.env.SY ?? 62) }
  await hw(scatter(at.x, at.y, Number(process.env.AT ?? 0.4)))
  // The dog lies down after a few idle seconds; then the flock is spread out again round the shepherd.
  await step(130)
  await hw(scatter(at.x, at.y, Number(process.env.AT ?? 0.4)))
  await step(14)
  await shot('midday')
}
if (want('wolf')) {
  await hw(`h.startLevel(${level})`)
  await step(5)
  const at = { x: 92, y: 120 }
  await hw(scatter(at.x, at.y, 0.5))
  await step(40)
  await hw(`{ const s = h.state(); const prey = s.sheep[3]; prey.x = ${at.x} - 10; prey.y = ${at.y} - 16; prey.state = 'bolting'; prey.bolt = { x: 10, y: prey.y - 20 };
    s.wolves.push({ id: 0, x: prey.x - 3.2, y: prey.y + 0.8, vx: 0, vy: 0, heading: Math.PI * 1.1, state: 'herding', timer: 0, den: { x: 8, y: prey.y - 20 }, target: prey.id, hit: 0, bonked: false }); }`)
  await step(4)
  await hw(`h.input({ chase: 0 })`)
  await step(22)
  await shot('wolf')
}
if (want('evening')) {
  await hw(`h.startLevel(${level})`)
  await step(5)
  await hw(scatter(100, 150, Number(process.env.EVENING ?? 0.57)))
  await step(10)
  await hw(`h.input({ home: true })`)
  await step(150)
  await shot('evening')
}
if (want('grazed')) {
  // A check that grazed turf reads: the tiles round the flock eaten down to a fifth.
  await hw(`h.startLevel(${level})`)
  await step(5)
  await hw(scatter(120, 90, 0.4))
  await hw(`{ const v = h.state().valley; for (let i = 0; i < v.grass.length; i++) { const x = (i % v.cols) * 2, y = Math.floor(i / v.cols) * 2; if (v.quality[i] > 0 && x < 116) v.grass[i] = 0.12; } }`)
  await step(20)
  await shot('grazed')
}
if (want('budget')) {
  // Level 20 with every wolf out round the flock: the heaviest scene.
  await hw(`h.startLevel(20)`)
  await step(5)
  await hw(scatter(100, 110, 0.5))
  await hw(`{ const s = h.state(); for (let i = 0; i < 3; i++) s.wolves.push({ id: i, x: 85 + i * 12, y: 95, vx: 0, vy: 0, heading: 0, state: 'stalking', timer: 0, den: { x: 8, y: 95 }, target: -1, hit: 0, bonked: false }); }`)
  await step(20)
  // Counted over the next frames of the stepped clock.
  await page.evaluate(() => {
    ;(window as any).budget = (window as any).homeward.drawBreakdown()
  })
  await step(8)
  const b = (await page.evaluate(() => (window as any).budget)) as Record<string, { calls: number; triangles: number }>
  const total = Object.values(b).reduce((a, v) => ({ calls: a.calls + v.calls, triangles: a.triangles + v.triangles }), { calls: 0, triangles: 0 })
  console.log(JSON.stringify({ rung: Number(process.env.QUALITY ?? 0), total, by: b }))
}
await browser.close()
