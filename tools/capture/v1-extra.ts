// v1 extra phone screenshots: the results of a won level, a lost lamb, the cabbage field, herbs, the ram.
// Usage: node tools/capture/v1-extra.ts <baseUrl> <outDir>
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const [base = 'http://127.0.0.1:48331/', out = '/tmp/v1'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?manual&test&lang=${process.env.LANG_CODE ?? 'cs'}`)
await page.waitForFunction(() => 'captureFrame' in window)
await page.waitForFunction(() => (window as any).homeward?.modelsReady?.() ?? true, undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
let now = 1000
const step = async (n: number) => {
  for (let i = 0; i < n; i++) {
    now += 1000 / 30
    await page.evaluate((t) => (window as any).captureFrame(t), now)
  }
}
const stage = async (id: number, place: string) => {
  await page.evaluate((id) => (window as any).homeward.startLevel(id), id)
  await step(5)
  await page.evaluate((place) => {
    const h = (window as any).homeward
    const s = h.state()
    s.started = true
    s.time = s.length * 0.3
    for (const w of s.wolves) w.state = 'waiting'
    s.wolvesSpawned = 99
    let at = { x: 100, y: 150 }
    if (place === 'lamb') at = { x: s.lambs[0].x + 5, y: s.lambs[0].y + 8 }
    if (place === 'cabbage') at = { x: (s.valley.cabbage.x0 + s.valley.cabbage.x1) / 2 + 4, y: s.valley.cabbage.y1 + 8 }
    if (place === 'herbs') at = { x: s.valley.herbs[0].x + 3, y: s.valley.herbs[0].y + 6 }
    if (place === 'ram') {
      const p = s.valley.patches.find((p: any) => p.kind === 'alpine')
      at = { x: p.x, y: p.y + 8 }
    }
    s.shepherd.x = at.x
    s.shepherd.y = at.y
    s.sheep.forEach((sh: any, i: number) => {
      sh.x = at.x - 8 + (i % 6) * 2.8
      sh.y = at.y - 10 + Math.floor(i / 6) * 2.6
      sh.wentOut = true
      sh.wool = 0.6 + (sh.kind === 'ram' ? 0.7 : 0)
    })
    if (place === 'cabbage') for (const sh of s.sheep.slice(0, 4)) {
      sh.x = (s.valley.cabbage.x0 + s.valley.cabbage.x1) / 2 + (sh.id - 2) * 2
      sh.y = (s.valley.cabbage.y0 + s.valley.cabbage.y1) / 2
    }
  }, place)
  await step(45)
}
const shot = async (name: string) => {
  await page.screenshot({ path: `${out}/${name}.png` })
  console.log('wrote', name)
}
await step(10)
await stage(6, 'lamb')
await shot('lamb')
const cab = await page.evaluate(() => [13, 14, 15, 16, 17, 18, 19].find((id) => { (window as any).homeward.startLevel(id); return !!(window as any).homeward.state().valley.cabbage }))
await stage(cab!, 'cabbage')
await shot('cabbage')
await stage(4, 'herbs')
await shot('herbs')
await stage(5, 'ram')
await shot('ram')
// Results of a won level 1.
await page.evaluate(() => (window as any).homeward.startLevel(1))
await step(5)
await page.evaluate(() => {
  const s = (window as any).homeward.state()
  s.started = true
  s.time = 150
  for (const w of s.wolves) w.state = 'waiting'
  s.sheep.forEach((sheep: any, i: number) => {
    sheep.state = 'penned'
    sheep.x = 92 + (i % 6) * 3
    sheep.y = 244 + Math.floor(i / 6) * 3
    sheep.wool = 0.9
  })
})
await step(150)
await page.waitForTimeout(2500)
await step(10)
await shot('results')
await browser.close()
