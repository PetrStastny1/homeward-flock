// look2: draw calls and triangles of one in-day frame by what drew them, at a quality rung (level 20, 26 sheep,
// three wolves out, 390×844 at DPR 2). Usage: node tools/capture/look2-budget.ts <baseUrl> [rung=0]
import { chromium } from '@playwright/test'

const [base = 'http://127.0.0.1:48331/', rung = '0'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage()
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?test&lang=en`)
await page.waitForFunction(() => 'homeward' in window)
await page.waitForFunction(() => (window as any).homeward.modelsReady(), undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
await page.evaluate((q) => {
  const h = (window as any).homeward
  h.setQuality(q)
  h.startLevel(20)
  const s = h.state()
  s.started = true
  s.time = s.length * 0.45
  for (const w of s.wolves) w.state = 'stalking'
}, Number(rung))
await page.waitForTimeout(4000)
const r: Record<string, { calls: number; triangles: number }> = await page.evaluate(() => (window as any).homeward.drawBreakdown())
const rows = Object.entries(r).sort((a, b) => b[1].triangles - a[1].triangles)
let calls = 0
let tris = 0
for (const [k, v] of rows) {
  calls += v.calls
  tris += v.triangles
  console.log(`${k.padEnd(48)} ${String(v.calls).padStart(4)} calls ${String(Math.round(v.triangles / 1000)).padStart(6)} k tris`)
}
console.log(`rung ${rung}: ${calls} draw calls, ${Math.round(tris / 1000)} k triangles`)
await browser.close()
