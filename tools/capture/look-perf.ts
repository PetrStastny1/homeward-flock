// Look pass: the frame cost of the in-day screen at each quality rung, on the real clock: game JS per frame
// (logic, scene update, HUD; the render call apart, since without a GPU it includes software rasterising), draw
// calls and triangles. Level 20 (26 sheep, three wolves out) on a 390×844 phone at DPR 2.
// Usage: node tools/capture/look-perf.ts <baseUrl> [rungs=0,2,4]
import { chromium } from '@playwright/test'

const [base = 'http://127.0.0.1:48331/', rungs = '0,2,4'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
for (const rung of rungs.split(',').map(Number)) {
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
  }, rung)
  await page.waitForTimeout(3000)
  await page.evaluate(() => (window as any).homeward.resetCost())
  await page.waitForTimeout(6000)
  const r = await page.evaluate(() => {
    const h = (window as any).homeward
    const c = h.frameCost
    const info = h.info()
    const f = Math.max(1, c.frames)
    return { frames: c.frames, js: (c.ms - c.drawMs) / f, logic: c.logicMs / f, scene: (c.renderMs - c.drawMs) / f, hud: c.hudMs / f, draw: c.drawMs / f, calls: info.calls, triangles: info.triangles, rung: h.quality() }
  })
  console.log(`rung ${r.rung}: game JS ${r.js.toFixed(2)} ms/frame (logic ${r.logic.toFixed(2)}, scene ${r.scene.toFixed(2)}, HUD ${r.hud.toFixed(2)}), render call ${r.draw.toFixed(1)} ms (software GL), ${r.calls} draw calls, ${(r.triangles / 1000).toFixed(0)} k triangles, ${r.frames} frames`)
  await page.close()
}
await browser.close()
