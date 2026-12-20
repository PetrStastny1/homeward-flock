// look2 phone screenshots (390×844 at DPR 2) through the ?test hooks on a stepped clock: title, map, salaš and
// the pasture in the default play camera (the flock grazing round the shepherd on the way up to the stream,
// the dog lying by them), plus the day start by the gate. Usage:
//   node tools/capture/look2-shots.ts <baseUrl> <outDir>   (ONLY=title,map,salas,pasture,start; QUALITY=0)
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [base = 'http://127.0.0.1:48331/', out = '/tmp/look2'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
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
const shot = async (name: string, wait = 450) => {
  if (!want(name)) return
  await page.waitForTimeout(wait)
  await step(2)
  await page.screenshot({ path: `${out}/${name}.png` })
  console.log('wrote', name)
}

await step(10)
await shot('title', 1200)
await hw(`h.setProgress({ stars: [3, 2, 3, 3, 2, 2], coins: 340, xp: 300 })`)
if (want('map')) {
  await hw('h.openMap()')
  await step(30)
  await shot('map', 900)
}
if (want('salas')) {
  await hw(`h.setProgress({ coins: 1200, xp: 2600, stars: Array.from({ length: 19 }, () => 3), buildings: { shed: 3, pens: 2, kennel: 1, fences: 1, dairy: 1, bridge: 0 }, owned: ['hatBlack'] })`)
  await hw('h.openSalas()')
  await step(20)
  await shot('salas', 900)
}
if (want('pasture')) {
  // The default play camera on a sunny late afternoon: the shepherd among the grazing flock part-way up the
  // valley, the stream with its bridge and the far cabin ahead. Positions are valley metres.
  await hw(`h.startLevel(${process.env.LEVEL ?? 7})`)
  await step(5)
  // Beside the rock with the tourist mark (the big rock nearest the trail up to the stream, as the pasture picks it).
  const rock = await page.evaluate(() => {
    const rocks = (window as any).homeward.state().valley.rocks as { x: number; y: number; r: number }[]
    return rocks.filter((r) => r.r > 1.2).sort((a, b) => Math.hypot(a.x - 100, a.y - 80) - Math.hypot(b.x - 100, b.y - 80))[0]
  })
  const at = { x: Number(process.env.SX ?? rock.x + 5.5), y: Number(process.env.SY ?? rock.y - 7) }
  const scatter = `const s = h.state(); s.shepherd.x = ${at.x}; s.shepherd.y = ${at.y}; s.shepherd.vx = 0; s.shepherd.vy = 0; s.shepherd.heading = -Math.PI / 2;
    s.sheep.forEach((sh, i) => { const a = ((i * 2.399) % 6.283), r = 3.5 + (i % 6) * 1.7; sh.x = ${at.x} + Math.cos(a) * r * 1.35; sh.y = ${at.y} - 4 + Math.sin(a) * r * 0.85; sh.vx = 0; sh.vy = 0; sh.heading = a * 3; sh.wentOut = true; sh.wool = 0.75 + (i % 3) * 0.12 });`
  await hw(`{ const s = h.state(); s.started = true; s.time = s.length * ${process.env.AT ?? 0.5}; for (const w of s.wolves) w.state = 'waiting'; s.wolvesSpawned = 99; }
    ${scatter} s.dogs[0].x = ${at.x} + 3; s.dogs[0].y = ${at.y} - 17; s.dogs[0].vx = 0; s.dogs[0].vy = 0; s.dogs[0].heading = Math.PI;`)
  // The dog lies down after a few idle seconds; then the flock is spread out again round the shepherd.
  await step(Number(process.env.STEPS ?? 150))
  await hw(scatter)
  await step(14)
  await shot('pasture', 400)
}
if (want('start')) {
  await hw(`h.startLevel(7)`)
  await step(80)
  await shot('start', 400)
}
await browser.close()
