// CPU cost per frame with a 40-sheep flock at dusk (wolves out, lantern lit): the heaviest moment of a day.
// Usage: node tools/capture/perf.ts <devServerUrl> [cpuThrottle]
// "main thread" is the page's busy time per frame (scripts, style, layout, WebGL command submission): what a CPU
// throttle slows down. Without a GPU Chrome rasterises WebGL in software in another process, so fps here says
// nothing about a phone; the CPU numbers do.
import { chromium } from '@playwright/test'

const [base = 'http://127.0.0.1:48231/', throttle = '1'] = process.argv.slice(2)
for (const [name, viewport, dpr, touch] of [
  ['phone 390x844', { width: 390, height: 844 }, 2, true],
  ['desktop 1366x768', { width: 1366, height: 768 }, 1, false],
] as const) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
  const page = await (await browser.newContext({ viewport, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch })).newPage()
  await page.addInitScript(() => localStorage.setItem('homeward-flock.v1', JSON.stringify({ progress: { day: 3, coins: 0, upgrades: ['dog2'], history: [] }, sound: false, locale: 'en' })))
  await page.goto(`${base}?test&sheep=40`)
  // A save on day 3: the title offers Continue (v4).
  await page.getByTestId('continue').click()
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(400)
  await page.keyboard.up('ArrowUp')
  // Dusk: three wolves come out of the forest.
  await page.evaluate(() => {
    const s = (window as unknown as { homeward: { state: () => { time: number; length: number } } }).homeward.state()
    s.time = s.length * 0.62
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(throttle) })
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(3000)
  await cdp.send('Performance.enable')
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration')?.value ?? 0
  await page.evaluate(() => (window as unknown as { homeward: { resetCost: () => void } }).homeward.resetCost())
  const before = await busy()
  const frames = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const times: number[] = []
        let last = performance.now()
        const end = last + 6000
        const tick = (now: number) => {
          times.push(now - last)
          last = now
          if (now < end) requestAnimationFrame(tick)
          else resolve(times)
        }
        requestAnimationFrame(tick)
      }),
  )
  const after = await busy()
  const own = await page.evaluate(() => {
    const h = (window as unknown as { homeward: { frameCost: { ms: number; frames: number; logicMs: number; steps: number; renderMs: number; drawMs: number; hudMs: number }; info: () => { calls: number; triangles: number }; state: () => { sheep: { state: string }[]; wolves: unknown[] } } }).homeward
    const c = h.frameCost
    return { ms: c.ms / c.frames, step: c.logicMs / Math.max(1, c.steps), update: (c.renderMs - c.drawMs) / c.frames, draw: c.drawMs / c.frames, hud: c.hudMs / c.frames, info: h.info(), sheep: h.state().sheep.filter((s) => s.state !== 'gone').length, wolves: h.state().wolves.length }
  })
  await page.keyboard.up('ArrowLeft')
  const avg = frames.reduce((a, b) => a + b, 0) / frames.length
  // One 60 fps frame runs one logic step: step + render + HUD is the budget figure (slow frames run catch-up steps).
  // renderer.render() is listed apart: with software GL it includes rasterising, which a phone's GPU does.
  const budget = own.step + own.update + own.hud
  console.log(`${name} cpu x${throttle}: game JS per 60 fps frame = ${budget.toFixed(2)} ms (logic step ${own.step.toFixed(2)} + scene update ${own.update.toFixed(2)} + HUD ${own.hud.toFixed(2)}), renderer.render ${own.draw.toFixed(2)} ms (software GL); measured game code ${own.ms.toFixed(2)} ms/frame incl. catch-up, main thread ${(((after - before) * 1000) / frames.length).toFixed(2)} ms/frame, ${own.info.calls} draw calls, ${own.info.triangles} triangles, ${own.sheep} sheep, ${own.wolves} wolves; software-GL fps ${(1000 / avg).toFixed(1)}`)
  await browser.close()
}
