// Screenshots of a pursuit on a phone: the red dashed line from the shepherd to the wolf and the target ring.
// Usage: node tools/capture/pursuit-shot.ts <baseUrl>   Env: OUT=/tmp/hf-capture
import { chromium } from '@playwright/test'

const base = process.argv[2] ?? 'http://127.0.0.1:48231/'
const out = process.env.OUT ?? '/tmp/hf-capture'
type Hooks = { homeward: { state: () => any } }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?lang=cs&test`)
await page.getByTestId('play').click()
await page.waitForTimeout(2600)
await page.keyboard.down('ArrowUp')
await page.waitForTimeout(800)
await page.keyboard.up('ArrowUp')
await page.evaluate(() => {
  const s = (window as unknown as Hooks).homeward.state()
  s.time = s.length * 0.6 + 0.1
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const s = (window as unknown as Hooks).homeward.state()
  for (const d of s.dogs) {
    d.x = 15
    d.y = 250
  }
  const sh = s.shepherd
  const prey = s.sheep[1]
  prey.x = sh.x + 4
  prey.y = sh.y - 22
  prey.state = 'bolting'
  prey.bolt = { x: 190, y: prey.y - 10 }
  const w = s.wolves[0]
  w.state = 'herding'
  w.target = prey.id
  w.timer = 0
  w.x = prey.x - 2
  w.y = prey.y + 0.5
})
const at = await page.evaluate(() => {
  const h = (window as unknown as Hooks & { homeward: { toScreen: (x: number, y: number, l: number) => { x: number; y: number } } }).homeward
  const w = h.state().wolves[0]
  return h.toScreen(w.x, w.y, 0.7)
})
await page.mouse.click(at.x, at.y)
for (const ms of [350, 600, 600]) {
  await page.waitForTimeout(ms)
  await page.screenshot({ path: `${out}/pursuit-${ms}-${Date.now() % 100000}.png` })
}
await browser.close()
