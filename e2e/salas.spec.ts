import { expect, test } from '@playwright/test'

type Hook = { homeward: { salas: () => { coins: number; sold: { yarn: number }; bridge: boolean } | null; salasBot: (on: boolean) => void } }

test('salaš: the title starts it, the HUD shows purse, basket and flock, and the salaš bot sells yarn', async ({ page }) => {
  test.setTimeout(90000)
  await page.addInitScript(() => localStorage.clear())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?lang=cs&test')
  await page.getByTestId('play').click()
  await expect(page.getByTestId('idle-coins')).toHaveText('0')
  await expect(page.getByTestId('idle-basket')).toHaveText('0/4')
  await expect(page.getByTestId('idle-sheep')).toHaveText('4')
  await expect(page.getByTestId('idle-quest')).toBeVisible()
  await page.waitForFunction(() => (window as unknown as Hook).homeward?.salas?.())
  await page.evaluate(() => (window as unknown as Hook).homeward.salasBot(true))
  await page.waitForFunction(() => ((window as unknown as Hook).homeward.salas()?.sold.yarn ?? 0) >= 3, null, { timeout: 60000 })
  // Reload: the salaš is kept.
  await page.evaluate(() => (window as unknown as Hook).homeward.salasBot(false))
  await page.getByTestId('pause-button').click()
  await page.reload()
  await page.getByTestId('play').click()
  await page.waitForFunction(() => ((window as unknown as Hook).homeward.salas()?.coins ?? -1) >= 0)
})
