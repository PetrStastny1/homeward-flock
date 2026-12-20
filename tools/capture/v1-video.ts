// v1 phone video: the day card, a level played by the careful level bot (its choices fed as taps through the
// ?test hook), the results, the salaš growing and the map. Frames as JPEGs, then ffmpeg.
// Usage: node tools/capture/v1-video.ts <baseUrl> <outDir> [level]   (then ffmpeg, see the end of the script)
import { chromium } from '@playwright/test'
import { mkdirSync, rmSync } from 'node:fs'

const [base = 'http://127.0.0.1:48332/', out = '/tmp/v1-video', levelArg = '9'] = process.argv.slice(2)
const level = Number(levelArg)
rmSync(`${out}/frames`, { recursive: true, force: true })
mkdirSync(`${out}/frames`, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?manual&test&lang=${process.env.LANG_CODE ?? 'cs'}`)
await page.waitForFunction(() => 'captureFrame' in window && 'homeward' in window)
await page.waitForFunction(() => (window as any).homeward.modelsReady(), undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
let now = 1000
let frame = 0
const step = async (ms = 1000 / 30) => {
  now += ms
  await page.evaluate((t) => (window as any).captureFrame(t), now)
}
const grab = async () => page.screenshot({ path: `${out}/frames/${String(frame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 84 })
const hold = async (frames: number) => {
  for (let i = 0; i < frames; i++) {
    await step()
    await grab()
  }
}
await page.evaluate(() => (window as any).homeward.setProgress({ stars: [3, 3, 2, 3, 3, 2, 3, 2], coins: 260, xp: 900, buildings: { shed: 1, pens: 1, kennel: 1, fences: 1, dairy: 0, bridge: 1 } }))
await page.evaluate((id) => (window as any).homeward.openCard(id), level)
await hold(70)
await page.getByTestId('start-level').click()
// The day, sped up: one frame every 5 steps of 1/30 s (6× speed), the bot deciding every step.
let n = 0
for (;;) {
  const mode = await page.evaluate(() => {
    const h = (window as any).homeward
    if (h.mode() === 'day') h.input(h.levelThumb('careful'))
    return h.mode()
  })
  if (mode !== 'day') break
  await step()
  if (n++ % 5 === 0) await grab()
}
await hold(50)
await page.waitForTimeout(2500)
await hold(60)
// The salaš grows: tier by tier.
for (const tier of [1, 2, 3]) {
  await page.evaluate((tier) => {
    const h = (window as any).homeward
    h.setProgress({ coins: 1500, xp: 5000, stars: Array.from({ length: 19 }, () => 3), buildings: { shed: tier, pens: tier, kennel: tier, fences: tier, dairy: tier, bridge: 1 } })
    h.openSalas()
  }, tier)
  await hold(tier === 1 ? 45 : 30)
}
await page.evaluate(() => (window as any).homeward.openMap())
await hold(60)
await browser.close()
console.log(`${frame} frames; ffmpeg -framerate 30 -i ${out}/frames/%05d.jpg -c:v libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart out.mp4`)
