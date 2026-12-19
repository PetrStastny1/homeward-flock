// Staged screenshot (set up through the ?test hooks) of the rescue moment: a wolf herding an edge sheep off at dusk, with the red ring.
// Usage: node tools/capture/herd-shot.ts <devServerUrl> <out.png>
import { chromium } from '@playwright/test'

const [base = 'http://127.0.0.1:48231/', out = '/tmp/herd.png'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
await page.goto(`${base}?manual&test&lang=en`)
await page.waitForFunction(() => 'captureFrame' in window)
let now = 1000
const step = async (n: number) => {
  for (let i = 0; i < n; i++) {
    now += 50
    await page.evaluate((t) => (window as unknown as { captureFrame: (n: number) => void }).captureFrame(t), now)
  }
}
await step(5)
await page.getByTestId('play').click()
await step(60)
await page.evaluate(() => {
  type Body = { x: number; y: number; vx: number; vy: number; wentOut: boolean; wool: number; grazing: boolean }
  const s = (window as unknown as { homeward: { state: () => { started: boolean; time: number; length: number; shepherd: Body; sheep: Body[]; dogs: Body[]; flock: { x: number; y: number } } } }).homeward.state()
  s.started = true
  s.time = s.length * 0.66
  // Flock out on the meadow, shepherd on the far side, dog busy behind.
  s.shepherd.x = 58
  s.shepherd.y = 112
  s.sheep.forEach((sh, i) => {
    sh.x = 56 + (i % 5) * 2.2
    sh.y = 100 + Math.floor(i / 5) * 2.2
    sh.wentOut = true
    sh.wool = 0.6 + (i % 4) * 0.1
  })
  s.sheep[19].x = 74
  s.sheep[19].y = 96
  s.dogs[0].x = 44
  s.dogs[0].y = 118
})
// Staged: once the first wolf is out, it has just cut off the edge sheep and is driving it to the forest.
for (let i = 0; i < 200; i++) {
  await step(1)
  const out = await page.evaluate(() => (window as unknown as { homeward: { state: () => { wolves: unknown[] } } }).homeward.state().wolves.length > 0)
  if (out) break
}
await page.evaluate(() => {
  type Body = { x: number; y: number; state: string; bolt: { x: number; y: number } | null; target: number; timer: number }
  const s = (window as unknown as { homeward: { state: () => { sheep: Body[]; wolves: Body[]; dogs: Body[] } } }).homeward.state()
  const prey = s.sheep[19]
  prey.state = 'bolting'
  prey.bolt = { x: 116, y: prey.y - 6 }
  const wolf = s.wolves[0]
  wolf.state = 'herding'
  wolf.target = 19
  wolf.timer = 0.2
  wolf.x = prey.x - 3
  wolf.y = prey.y + 1
  s.dogs[0].x = 40
  s.dogs[0].y = 125
})
await step(14)
await page.screenshot({ path: out })
await browser.close()
