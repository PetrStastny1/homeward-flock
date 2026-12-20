// v1 phone screenshots through the ?test hooks on a stepped clock: the day card (goal screen), the level map,
// the shepherd among the sheep, the salaš growing (tier 0 → 3), the dairy, fog, a lost lamb, the cabbage field
// and the results. Usage: node tools/capture/v1-shots.ts <baseUrl> <outDir> [prefix]   (LANG_CODE=en for English)
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [base = 'http://127.0.0.1:48331/', out = '/tmp/v1-shots', prefix = ''] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()))
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?manual&test&lang=${process.env.LANG_CODE ?? 'cs'}`)
await page.waitForFunction(() => 'captureFrame' in window)
await page.waitForFunction(() => (window as any).homeward?.modelsReady?.() ?? true, undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
let now = 1000
const step = async (n: number, ms = 1000 / 30) => {
  for (let i = 0; i < n; i++) {
    now += ms
    await page.evaluate((t) => (window as unknown as { captureFrame: (n: number) => void }).captureFrame(t), now)
  }
}
type H = { homeward: any }
const hw = <T>(fn: (h: any) => T) => page.evaluate(fn as never) as Promise<T>
void hw
const shot = async (name: string) => {
  await page.screenshot({ path: `${out}/${prefix}${name}.png` })
  console.log('wrote', name)
}
const only = process.env.ONLY?.split(',')
const want = (name: string) => !only || only.includes(name)

await step(10)
// 1. The goal screen: day 1's card, straight from Play.
if (want('card')) {
  await page.getByTestId('play').click()
  await step(10)
  await shot('card')
}
// 2. The map, a few levels in (stars on the first pegs, the current one pulsing, gifts and events ahead).
if (want('map')) {
  await page.evaluate(() => {
    const h = (window as unknown as H).homeward
    h.setProgress({ stars: [3, 2, 3, 1, 2, 3, 0], coins: 340, xp: 520 })
    h.openMap()
  })
  await step(20)
  await shot('map')
}
// 3. The shepherd in the middle of the flock (halo, red shirt, see-through sheep, silhouette).
if (want('shepherd') || want('fog') || want('dairy-meadow')) {
  await page.evaluate(() => (window as unknown as H).homeward.startLevel(3))
  await step(5)
  await page.evaluate(() => {
    const h = (window as unknown as H).homeward
    const s = h.state()
    s.started = true
    s.time = s.length * 0.18
    for (const w of s.wolves) w.state = 'waiting'
    s.wolvesSpawned = 99
    const m = s.valley.patches.find((p: any) => p.kind === 'grass' && p.quality >= 0.85)
    s.shepherd.x = m.x
    s.shepherd.y = m.y
    s.sheep.forEach((sh: any, i: number) => {
      const a = i * 2.4
      const r = 1.8 + (i % 5) * 1.3
      sh.x = m.x + Math.cos(a) * r
      sh.y = m.y + Math.sin(a) * r * 0.8
      sh.wentOut = true
      sh.wool = 0.5 + (i % 3) * 0.25
    })
    h.zoom(0.62)
  })
  await step(40)
  if (want('shepherd')) await shot('shepherd')
  await page.evaluate(() => (window as unknown as H).homeward.zoom(1))
}
// 4. Fog (level 8): the valley greys out round the shepherd, a wolf's eyes in the haze.
if (want('fog')) {
  await page.evaluate(() => (window as unknown as H).homeward.startLevel(8))
  await step(5)
  await page.evaluate(() => {
    const h = (window as unknown as H).homeward
    const s = h.state()
    s.started = true
    s.time = s.length * 0.5
    s.fog = 1
    const m = s.valley.patches.find((p: any) => p.quality >= 0.9)
    s.shepherd.x = m.x
    s.shepherd.y = m.y + 6
    s.sheep.forEach((sh: any, i: number) => {
      sh.x = m.x - 7 + (i % 6) * 2.6
      sh.y = m.y - 3 + Math.floor(i / 6) * 2.4
      sh.wentOut = true
      sh.wool = 0.5
    })
  })
  await step(50)
  await shot('fog')
}
// 5. Clover meadow with milk (level 10).
if (want('dairy-meadow')) {
  await page.evaluate(() => (window as unknown as H).homeward.startLevel(10))
  await step(5)
  await page.evaluate(() => {
    const h = (window as unknown as H).homeward
    const s = h.state()
    s.started = true
    s.time = s.length * 0.25
    for (const w of s.wolves) w.state = 'waiting'
    s.wolvesSpawned = 99
    const m = s.valley.patches.find((p: any) => p.kind === 'clover')
    s.shepherd.x = m.x + 4
    s.shepherd.y = m.y + 9
    s.sheep.forEach((sh: any, i: number) => {
      sh.x = m.x - 8 + (i % 6) * 3
      sh.y = m.y - 5 + Math.floor(i / 6) * 3
      sh.wentOut = true
      sh.wool = 0.4
      sh.milk = 0.5
    })
  })
  await step(50)
  await shot('clover')
}
// 6. The salaš growing: nothing, then tier 1, 2, 3 of everything.
if (want('salas')) {
  for (const [k, tier] of [[0, 0], [1, 1], [2, 2], [3, 3]] as const) {
    await page.evaluate(
      ({ tier }) => {
        const h = (window as unknown as H).homeward
        h.setProgress({ coins: 1200, xp: 4000, stars: Array.from({ length: 19 }, () => 3), buildings: { shed: tier, pens: tier, kennel: tier, fences: tier, dairy: tier, bridge: tier ? 1 : 0 } })
        h.openSalas()
      },
      { tier },
    )
    await step(60)
    await shot(`salas-${k}`)
  }
}
// 7. The dairy close up: the white hut with cheese wheels on the rack (tier 3), beside the pen.
if (want('dairy')) {
  await page.evaluate(() => {
    const h = (window as unknown as H).homeward
    h.setProgress({ coins: 900, xp: 4000, stars: Array.from({ length: 19 }, () => 3), buildings: { shed: 3, pens: 2, kennel: 2, fences: 1, dairy: 3, bridge: 1 } })
    h.openSalas()
    h.look({ x: 131, y: 247 })
    h.zoom(0.34)
  })
  await step(70)
  await page.evaluate(() => ((document.querySelector('#screen') as HTMLElement).style.visibility = 'hidden'))
  await step(2)
  await shot('dairy')
  await page.evaluate(() => {
    ;(document.querySelector('#screen') as HTMLElement).style.visibility = ''
    const h = (window as unknown as H).homeward
    h.look(null)
    h.zoom(1)
  })
}
await browser.close()
