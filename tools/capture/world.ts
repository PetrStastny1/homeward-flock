// World shots for before/after comparisons: the shepherd at the left, top and pen edges of the valley, and a
// zoomed-out overview. Uses only the ?test hooks (state, look, zoom), so it runs on older builds too.
// Usage: node tools/capture/world.ts <devServerUrl> <outDir> [w h]
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [base = 'http://127.0.0.1:48331/', out = '/tmp/world', w = '390', h = '844'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto(`${base}?manual&test&lang=en`)
await page.waitForFunction(() => 'captureFrame' in window)
// The glTF characters load after boot (older builds have no hook: go on at once).
await page.waitForFunction(() => (window as any).homeward?.modelsReady?.() ?? true, undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
let now = 1000
const step = async (n: number) => {
  for (let i = 0; i < n; i++) {
    now += 1000 / 30
    await page.evaluate((t) => (window as unknown as { captureFrame: (n: number) => void }).captureFrame(t), now)
  }
}
await step(5)
await page.getByTestId('play').click()
await step(30)
const shot = async (name: string, zoom = 1, fraction = 0.3) => {
  for (let i = 0; i < 50; i++) {
    await page.evaluate(
      ([name, z, f]) => {
        const hw = (window as any).homeward
        const s = hw.state()
        s.started = true
        s.time = s.length * Number(f)
        const W = s.valley.width
        const L = s.valley.length
        const spot = name === 'left' ? { x: 9, y: L * 0.45 } : name === 'top' ? { x: W * 0.5, y: 10 } : name === 'right' ? { x: W - 9, y: L * 0.3 } : name === 'pen' ? { x: s.valley.home.x, y: s.valley.gate.y - 2 } : { x: W / 2, y: L / 2 }
        s.shepherd.x = spot.x
        s.shepherd.y = spot.y
        s.shepherd.vx = s.shepherd.vy = 0
        s.shepherd.dest = null
        s.shepherd.path = []
        // The flock and the dog come along, so the camera frames the edge, not the meadow behind.
        if (name === 'pen') {
          s.sheep.forEach((sh: any, k: number) => {
            sh.x = s.valley.home.x + ((k % 6) - 2.5) * 2.2
            sh.y = s.valley.gate.y - 6 - Math.floor(k / 6) * 2.2
            sh.vx = sh.vy = 0
          })
        } else if (name !== 'overview') {
          s.sheep.forEach((sh: any, k: number) => {
            sh.x = spot.x + (name === 'left' ? 6 : name === 'right' ? -6 : 0) + ((k % 5) - 2) * 2.2
            sh.y = spot.y + (name === 'top' ? 7 : -4) + Math.floor(k / 5) * 2.2
            sh.vx = sh.vy = 0
          })
          s.dogs[0].x = spot.x + 4
          s.dogs[0].y = spot.y + 3
        }
        hw.zoom(Number(z))
        hw.look(name === 'overview' ? spot : null)
      },
      [name, zoom, fraction] as const,
    )
    await step(1)
  }
  await page.screenshot({ path: `${out}/${name}.png` })
}
await shot('left')
await shot('top')
await shot('pen', 1.3, 0.62)
await shot('overview', 4.2)
await browser.close()
