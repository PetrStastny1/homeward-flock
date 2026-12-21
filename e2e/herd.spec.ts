import { expect, test } from '@playwright/test'

test('herding: the day card, no Home button, the pen counter, and the herding bot wins level 3', async ({ page }) => {
  test.setTimeout(120000)
  await page.addInitScript(() => localStorage.clear())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?lang=cs&test&levels')
  await page.getByTestId('play').click()
  await expect(page.getByTestId('card-goal')).toContainText('Zažeň do ohrady aspoň 6 ovcí')
  await page.waitForFunction(() => (window as unknown as { homeward?: { startLevel?: unknown } }).homeward?.startLevel)
  await page.evaluate(() => (window as unknown as { homeward: { startLevel: (id: number) => void } }).homeward.startLevel(3))
  await page.waitForTimeout(800)
  await expect(page.getByTestId('home-button')).toBeHidden()
  await page.evaluate(() => (window as unknown as { homeward: { herdBot: (on: boolean) => void } }).homeward.herdBot(true))
  await page.waitForFunction(() => (window as unknown as { homeward: { state: () => { result: unknown } } }).homeward.state().result, null, { timeout: 90000 })
  const stars = await page.evaluate(() => (window as unknown as { homeward: { state: () => { result: { stars: number; home: number } } } }).homeward.state().result)
  expect(stars.home).toBeGreaterThanOrEqual(8)
  expect(stars.stars).toBeGreaterThanOrEqual(1)
})
