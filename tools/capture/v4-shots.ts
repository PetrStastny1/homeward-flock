// Phone screenshots of the v4 UI through the ?test hooks on a stepped clock: the HUD on the pasture, grazing
// progress up close, the pause menu, settings, the big map and a wolf warning.
// Usage: node tools/capture/v4-shots.ts <baseUrl> <outDir> [prefix]
// Writes <prefix>hud.png, grazing.png, pause.png, settings.png, minimap.png, wolf-warning.png.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [base = 'http://127.0.0.1:48531/', out = '/tmp/v4-shots', prefix = ''] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.addInitScript(() => {
  if (sessionStorage.getItem('seeded')) return
  sessionStorage.setItem('seeded', '1')
  localStorage.setItem('homeward-flock.v1', JSON.stringify({ progress: { day: 2, coins: 96, upgrades: [], history: [] }, sound: true, locale: 'en' }))
})
await page.goto(`${base}?manual&test&lang=${process.env.LANG_CODE ?? 'en'}`)
await page.waitForFunction(() => 'captureFrame' in window)
await page.waitForFunction(() => (window as any).homeward?.modelsReady?.() ?? true, undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
let now = 1000
const step = async (n: number, ms = 1000 / 30) => {
  for (let i = 0; i < n; i++) {
    now += ms
    await page.evaluate((t) => (window as unknown as { captureFrame: (n: number) => void }).captureFrame(t), now)
  }
}
const shot = async (name: string) => {
  await page.screenshot({ path: `${out}/${prefix}${name}.png` })
  console.log('wrote', name)
}
await step(5)
await shot('title')
await page.getByTestId('continue').click()
await step(80)

// Walk the flock to the best ordinary meadow and let it graze a while.
await page.evaluate(() => {
  const s = (window as any).homeward.state()
  const meadow = s.valley.patches.filter((p: any) => !p.prize && p.x > 40 && p.x < 160 && p.y > 60).reduce((a: any, b: any) => (b.quality > a.quality ? b : a))
  ;(window as any).__meadow = meadow
  s.started = true
  s.shepherd.dest = { x: meadow.x, y: meadow.y + 4 }
  s.shepherd.path = [s.shepherd.dest]
})
for (let i = 0; i < 40; i++) {
  await step(30)
  const there = await page.evaluate(() => {
    const s = (window as any).homeward.state()
    const m = (window as any).__meadow
    return Math.hypot(s.flock.x - m.x, s.flock.y - m.y) < m.r
  })
  if (there) break
}
await step(240)
await shot('hud')

// Grazing up close: wait for a fleece to puff up, then shoot as the sparkle rises.
await page.evaluate(() => (window as any).homeward.zoom(0.5))
await step(30)
for (let i = 0; i < 200; i++) {
  const before = await page.evaluate(() => (window as any).homeward.state().sheep.map((s: any) => Math.floor(s.wool * 4)).join())
  await step(1)
  const after = await page.evaluate(() => (window as any).homeward.state().sheep.map((s: any) => Math.floor(s.wool * 4)).join())
  if (before !== after) break
}
await step(6)
await shot('grazing')
await page.evaluate(() => (window as any).homeward.zoom(1))
await step(20)

// The menu and the settings.
await page.getByTestId('pause-button').click()
await step(4)
await shot('pause')
await page.getByTestId('open-settings').click()
await step(4)
await shot('settings')
await page.getByTestId('settings-back').click()
await page.getByTestId('resume').click()
await step(4)

// The big map.
await page.getByTestId('minimap').click()
await step(6)
await shot('minimap')
await page.evaluate(() => (document.querySelector('[data-testid="minimap"]') as HTMLButtonElement).click())
await step(4)

// Dusk: a wolf howls at the forest edge; the arrow counts down, the camera frames it in.
await page.evaluate(() => {
  const s = (window as any).homeward.state()
  s.time = s.length * 0.6 - 0.1
})
for (let i = 0; i < 100; i++) {
  await step(1)
  if (await page.evaluate(() => (window as any).homeward.state().wolves.length > 0)) break
}
await step(Number(process.env.WOLF_WAIT ?? 45))
await shot('wolf-warning')
console.log(await page.evaluate(() => JSON.stringify((window as any).homeward.state().wolves.map((w: any) => ({ s: w.state, t: w.timer.toFixed(1) })))))
await browser.close()
