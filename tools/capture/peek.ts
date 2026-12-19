// Quick look at the running dev server. Usage: node tools/capture/peek.ts <url> <out.png> [w h] [play] [seconds]
import { chromium } from '@playwright/test'

const [url = 'http://127.0.0.1:48231/', out = '/tmp/peek.png', w = '390', h = '844', play = '', seconds = '0'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' })
const touch = Number(w) < Number(h)
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()))
await page.goto(url)
await page.waitForTimeout(1500)
if (play) {
  await page.getByTestId('play').click()
  await page.waitForTimeout(Number(seconds) * 1000)
}
await page.screenshot({ path: out })
await browser.close()
