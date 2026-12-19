// Staged close-ups through the ?test hooks (stepped clock): the flock grazing, the shepherd selected with a
// destination, the dog, a wolf stalking and the crook bonk. Usage:
//   node tools/capture/stage.ts <devServerUrl> <outDir> [zoom] [w h]
// Writes graze.png, select.png and bonk-0..N.png (frames through the swing; bonk-3 is the impact).
import { chromium } from '@playwright/test'

const [base = 'http://127.0.0.1:48331/', out = '/tmp/stage', zoom = '0.6', w = '390', h = '844'] = process.argv.slice(2)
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
type Hooks = { homeward: { state: () => any; zoom: (z: number) => void; select: (on: boolean) => void; look: (at: { x: number; y: number } | null) => void } }
await step(5)
await page.getByTestId('play').click()
await step(80)
await page.evaluate((z) => {
  const h = (window as unknown as Hooks).homeward
  h.zoom(z)
  const s = h.state()
  s.started = true
  s.time = s.length * Number(new URLSearchParams(location.search).get('at') ?? 0.3)
  const meadow = s.valley.patches.reduce((a: any, b: any) => (b.quality > a.quality && !b.prize ? b : a))
  s.shepherd.x = meadow.x
  s.shepherd.y = meadow.y + 8
  s.sheep.forEach((sh: any, i: number) => {
    sh.x = meadow.x - 6 + (i % 5) * 2.6 + ((i * 7) % 3) * 0.4
    sh.y = meadow.y - 4 + Math.floor(i / 5) * 2.4
    sh.wentOut = true
    sh.wool = (i % 5) * 0.25
  })
  s.dogs[0].x = meadow.x + 7
  s.dogs[0].y = meadow.y + 7
}, Number(zoom))
await step(60)
await page.screenshot({ path: `${out}/graze.png` })
// Select the shepherd and send him somewhere past a rock.
await page.evaluate(() => {
  const h = (window as unknown as Hooks).homeward
  h.select(true)
  const s = h.state()
  s.shepherd.dest = null
})
await page.evaluate(() => {
  const s = (window as unknown as Hooks).homeward.state()
  ;(window as any).__goal = { x: s.shepherd.x + 3.5, y: s.shepherd.y - 5 }
})
const goal = await page.evaluate(() => (window as any).__goal)
const screen = await page.evaluate((g) => (window as any).homeward.toScreen(g.x, g.y), goal)
await page.touchscreen.tap(screen.x, screen.y)
await step(14)
console.log('dest after tap', await page.evaluate(() => JSON.stringify((window as unknown as Hooks).homeward.state().shepherd.dest)), screen)
await page.screenshot({ path: `${out}/select.png` })
await step(90)
// A wolf at dusk, stalking close to the shepherd: he gives it the crook.
await page.evaluate(() => {
  const s = (window as unknown as Hooks).homeward.state()
  s.time = s.length * 0.66
  s.shepherd.x -= 9
  s.shepherd.y += 4
  // Clear the stage: the flock grazes a little way off, the camera frames the shepherd and the wolf.
  for (const sh of s.sheep) sh.y -= 7
  ;(window as unknown as Hooks).homeward.look({ x: s.shepherd.x + 1.4, y: s.shepherd.y - 1.6 })
  s.shepherd.dest = null
  s.shepherd.path = []
  s.shepherd.vx = s.shepherd.vy = 0
})
for (let i = 0; i < 300; i++) {
  await step(1)
  if (await page.evaluate(() => (window as unknown as Hooks).homeward.state().wolves.length > 0)) break
}
// Let the camera settle on the shepherd, keeping the wolf parked in the forest meanwhile.
for (let i = 0; i < 40; i++) {
  await page.evaluate(() => {
    const s = (window as unknown as Hooks).homeward.state()
    const w = s.wolves[0]
    w.state = 'warning'
    w.timer = 3
    w.x = 2
    w.y = s.shepherd.y
    s.shepherd.vx = s.shepherd.vy = 0
  })
  await step(1)
}
await page.evaluate(() => {
  const s = (window as unknown as Hooks).homeward.state()
  const w = s.wolves[0]
  w.state = 'stalking'
  w.timer = 3
  w.target = 0
  w.x = s.shepherd.x + 2.4
  w.y = s.shepherd.y - 2.2
  w.heading = Math.PI * 0.8
  s.shepherd.heading = -0.7
  s.dogs[0].x = s.shepherd.x - 12
  s.dogs[0].y = s.shepherd.y + 6
})
await step(2)
await page.screenshot({ path: `${out}/stalk.png` })
for (let k = 0; k < 8; k++) {
  await step(1, 1000 / 15)
  await page.screenshot({ path: `${out}/bonk-${k}.png` })
}
await step(10)
await page.screenshot({ path: `${out}/flee.png` })
await page.evaluate(() => (window as unknown as Hooks).homeward.look(null))
// Line-up close-up of every figure, no HUD: shorn / half / full sheep, the shepherd mid-stride, the dog, a wolf.
await page.evaluate(() => {
  const h = (window as unknown as Hooks).homeward
  h.select(false)
  h.zoom(0.42)
  document.querySelector<HTMLElement>('#hud')!.hidden = true
  const s = h.state()
  s.time = s.length * 0.35
  const cx = s.shepherd.x
  const cy = s.shepherd.y
  s.sheep.forEach((sh: any, i: number) => {
    sh.x = i < 3 ? cx - 3 + i * 2.6 : 5
    sh.y = i < 3 ? cy - 3.2 : 5
    sh.state = i < 3 ? 'out' : 'gone'
    sh.wool = [0, 0.55, 1.3][i] ?? 0
    sh.heading = Math.PI * 0.85
    sh.vx = sh.vy = 0
    sh.grazing = false
  })
  const w = s.wolves[0]
  w.state = 'stalking'
  w.x = cx + 3.5
  w.y = cy - 0.6
  w.heading = Math.PI * 0.9
  w.target = -5
  s.dogs[0].x = cx - 3
  s.dogs[0].y = cy + 0.8
  s.dogs[0].heading = -0.3
  s.dogs[0].vx = s.dogs[0].vy = 0
  ;(window as any).__freeze = { cx, cy }
  h.look({ x: cx, y: cy - 0.4 })
})
for (let i = 0; i < 40; i++) {
  await page.evaluate(() => {
    const s = (window as unknown as Hooks).homeward.state()
    const { cx, cy } = (window as any).__freeze
    s.shepherd.x = cx - 1
    s.shepherd.y = cy
    s.shepherd.vx = 4
    s.shepherd.vy = 0.5
    s.shepherd.heading = 0.12
    const w = s.wolves[0]
    w.state = 'stalking'
    w.x = cx + 2.6
    w.y = cy + 1.6
    w.vx = -1.5
    w.vy = 0
    w.heading = Math.PI * 0.9
    w.timer = 5
    s.dogs[0].x = cx - 2.6
    s.dogs[0].y = cy + 1.8
    s.dogs[0].vx = s.dogs[0].vy = 0
    s.dogs[0].heading = -0.4
    s.sheep.slice(0, 3).forEach((sh: any, i: number) => {
      sh.x = cx - 2.4 + i * 2.4
      sh.y = cy - 2.6
      sh.heading = Math.PI * 0.6
      sh.vx = sh.vy = 0
      sh.state = 'out'
    })
  })
  await step(1)
}
await page.screenshot({ path: `${out}/lineup.png` })
await browser.close()
