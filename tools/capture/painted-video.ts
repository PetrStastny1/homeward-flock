// painted: a ~20 s phone video of the painted pasture on a stepped clock (30 fps, 390×844 at DPR 2): the careful
// level bot herding the flock below the stream, a wolf driving a sheep off and the shepherd sent after it, then
// the golden hour and Home leading the flock down the valley. Frames as JPEGs, then ffmpeg.
// Usage: node tools/capture/painted-video.ts <baseUrl> <outDir>
//   then: ffmpeg -y -framerate 30 -i <outDir>/frames/%05d.jpg -vf scale=780:-2 -c:v libx264 -pix_fmt yuv420p -crf 22 homeward-painted.mp4
import { chromium } from '@playwright/test'
import { mkdirSync, rmSync } from 'node:fs'

const [base = 'http://127.0.0.1:48331/', out = '/tmp/painted-video'] = process.argv.slice(2)
rmSync(`${out}/frames`, { recursive: true, force: true })
mkdirSync(`${out}/frames`, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.addInitScript(() => localStorage.clear())
await page.goto(`${base}?manual&test&lang=${process.env.LANG_CODE ?? 'cs'}`)
await page.waitForFunction(() => 'captureFrame' in window && 'homeward' in window)
await page.waitForFunction(() => (window as any).homeward.modelsReady(), undefined, { timeout: 20000 }).catch(() => console.log('characters not loaded'))
await page.evaluate(() => document.fonts.ready)
await page.evaluate(() => (window as any).homeward.setQuality(0))
let now = 1000
let frame = 0
const hw = (fn: string) => page.evaluate(`(() => { const h = window.homeward; ${fn} })()`)
const step = async () => {
  now += 1000 / 30
  await page.evaluate((t) => (window as any).captureFrame(t), now)
}
const grab = async () => page.screenshot({ path: `${out}/frames/${String(frame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 86, timeout: 180_000 })
/** `frames` video frames; the bot decides every step when asked. */
const play = async (frames: number, bot: boolean) => {
  for (let i = 0; i < frames; i++) {
    if (bot) await hw(`if (h.mode() === 'day') h.input(h.levelThumb('careful'))`)
    await step()
    await grab()
    if (frame % 60 === 0) console.log('frame', frame)
  }
}

await hw(`h.startLevel(7)`)
for (let i = 0; i < 5; i++) await step()
await hw(`{ const s = h.state(); s.started = true; s.time = s.length * 0.36; for (const w of s.wolves) w.state = 'waiting'; s.wolvesSpawned = 99;
  const x = 128, y = 70; s.shepherd.x = x; s.shepherd.y = y; s.shepherd.heading = -Math.PI / 2;
  s.sheep.forEach((sh, i) => { const a = ((i * 2.399) % 6.283), r = 4 + (i % 6) * 1.9; sh.x = x + Math.cos(a) * r * 1.5; sh.y = y - 5 + Math.sin(a) * r * 0.9; sh.vx = 0; sh.vy = 0; sh.heading = a * 3; sh.wentOut = true; sh.wool = 0.6 + (i % 3) * 0.12 });
  s.dogs[0].x = x + 9; s.dogs[0].y = y - 13; }`)
// Let the camera settle and the full-size art stream in before the first frame.
for (let i = 0; i < 40; i++) await step()
await page.waitForTimeout(4000)
await play(270, true)
// A wolf breaks out of the wood and drives a sheep off; the shepherd is sent after it.
await hw(`{ const s = h.state(); const f = s.flock; const prey = s.sheep.filter((q) => q.state !== 'gone').sort((a, b) => a.x - b.x)[0];
  prey.state = 'bolting'; prey.bolt = { x: 8, y: prey.y - 20 };
  s.wolves.push({ id: s.wolves.length, x: prey.x - 3, y: prey.y + 0.8, vx: 0, vy: 0, heading: Math.PI, state: 'herding', timer: 0, den: { x: 8, y: prey.y - 20 }, target: prey.id, hit: 0, bonked: false }); void f; }`)
await play(8, false)
await hw(`h.input({ chase: h.state().wolves.length - 1 })`)
await play(190, false)
// The golden hour: Home leads the flock down the valley.
await hw(`{ const s = h.state(); s.time = s.length * 0.56; }`)
await hw(`h.input({ home: true })`)
await play(150, false)
await browser.close()
console.log('frames', frame)
