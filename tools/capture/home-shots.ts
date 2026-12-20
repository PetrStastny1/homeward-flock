// Phone screenshots of the v6 home guidance through the ?test hooks on a stepped clock: the timer during the
// day, the amber countdown, the home call (banner, glow, big Home button, gold pen arrow and map pulse) and
// the walk home. Usage: node tools/capture/home-shots.ts <baseUrl> <outDir>   (LANG_CODE=cs for Czech)
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [base = 'http://127.0.0.1:48717/', out = '/tmp/home-shots'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?manual&test&procedural&lang=${process.env.LANG_CODE ?? 'en'}`)
await page.waitForFunction(() => 'captureFrame' in window)
let now = 1000
const step = async (n: number, ms = 1000 / 30) => {
  for (let i = 0; i < n; i++) {
    now += ms
    await page.evaluate((t) => (window as unknown as { captureFrame: (n: number) => void }).captureFrame(t), now)
  }
}
type H = { homeward: { state: () => any } }
const shot = async (name: string) => {
  await page.screenshot({ path: `${out}/${name}.png` })
  console.log('wrote', name, await page.evaluate(() => {
    const s = (window as unknown as H).homeward.state()
    return `t=${s.time.toFixed(1)} departAt=${s.home.departAt.toFixed(1)} called=${s.home.called} homing=${s.homing}`
  }))
}
await page.getByTestId('play').click()
await step(80)
await page.keyboard.down('ArrowUp')
await step(150)
await page.keyboard.up('ArrowUp')
await page.evaluate(() => {
  const s = (window as unknown as H).homeward.state()
  for (const w of s.wolves) w.state = 'waiting'
  s.wolvesSpawned = s.recipe.wolves
})
await step(30)
await shot('1-timer')
await page.evaluate(() => {
  const s = (window as unknown as H).homeward.state()
  s.time = s.home.departAt - 15
})
await step(20)
await shot('2-amber')
await page.evaluate(() => {
  const s = (window as unknown as H).homeward.state()
  s.time = s.home.departAt - 6.2
})
await step(25)
await shot('3-home-call')
await step(130)
await shot('4-head-home-now')
await page.getByTestId('home-button').dispatchEvent('pointerdown')
await step(90)
await shot('5-heading-home')
await browser.close()
