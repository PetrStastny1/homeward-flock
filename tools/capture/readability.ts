// Phone readability check at the DEFAULT camera (no capture zoom): the flock at dusk, the dog beside it, one
// wolf stalking close by and one wolf off-screen (edge marker). Usage:
//   node tools/capture/readability.ts <devServerUrl> <out.png> [w h] [dayFraction]
import { chromium } from '@playwright/test'

const [base = 'http://127.0.0.1:48331/', out = '/tmp/readability.png', w = '390', h = '844', at = '0.7'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto(`${base}?manual&test&lang=en`)
await page.waitForFunction(() => 'captureFrame' in window)
// The glTF characters load after boot (older builds have no hook: go on at once).
await page.waitForFunction(() => (window as any).homeward?.modelsReady?.() ?? true, undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
let now = 1000
const step = async (n: number, ms = 1000 / 30) => {
  for (let i = 0; i < n; i++) {
    now += ms
    await page.evaluate((t) => (window as unknown as { captureFrame: (n: number) => void }).captureFrame(t), now)
  }
}
await step(5)
await page.getByTestId('play').click()
await step(60)
// Put the flock on a meadow at dusk and wait for the evening's wolves to exist.
await page.evaluate((f) => {
  const s = (window as any).homeward.state()
  s.started = true
  s.time = s.length * f
  const meadow = s.valley.patches.reduce((a: any, b: any) => (b.quality > a.quality && !b.prize ? b : a))
  ;(window as any).__c = { x: meadow.x, y: meadow.y }
}, Number(at))
const stage = () =>
  page.evaluate(() => {
    const s = (window as any).homeward.state()
    const c = (window as any).__c
    s.shepherd.x = c.x
    s.shepherd.y = c.y + 6
    s.shepherd.vx = s.shepherd.vy = 0
    s.shepherd.dest = null
    s.shepherd.path = []
    s.shepherd.heading = -Math.PI / 2
    s.sheep.forEach((sh: any, i: number) => {
      sh.state = 'out'
      sh.wentOut = true
      sh.x = c.x - 6 + (i % 6) * 2.4 + ((i * 7) % 3) * 0.3
      sh.y = c.y - 4 + Math.floor(i / 6) * 2.2
      sh.vx = sh.vy = 0
      sh.wool = 0.6 + (i % 4) * 0.15
      sh.heading = Math.PI * (0.4 + (i % 5) * 0.1)
    })
    s.dogs[0].x = c.x - 5
    s.dogs[0].y = c.y + 4
    s.dogs[0].vx = 3
    s.dogs[0].vy = 0
    s.dogs[0].heading = 0
    if (s.wolves.length === 1) s.wolves.push({ ...s.wolves[0], id: 1, den: { ...s.wolves[0].den } })
    s.wolves.forEach((wf: any, i: number) => {
      wf.state = 'stalking'
      wf.timer = 9
      wf.target = 0
      if (i === 0) {
        wf.x = c.x + 4
        wf.y = c.y + 2.5
        wf.vx = -3
        wf.vy = 0
        wf.heading = Math.PI
      } else {
        wf.x = c.x - 40
        wf.y = c.y - 20 - i * 8
        wf.vx = wf.vy = 0
      }
    })
  })
for (let i = 0; i < 400; i++) {
  await step(1)
  if (await page.evaluate(() => (window as any).homeward.state().wolves.length > 0)) break
}
for (let i = 0; i < 60; i++) {
  await stage()
  await step(1)
}
await page.screenshot({ path: out })
console.log('wolves', await page.evaluate(() => (window as any).homeward.state().wolves.length))
await browser.close()
