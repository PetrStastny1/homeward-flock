import { expect, test, type Page } from '@playwright/test'

type Hooks = { homeward: { state: () => { time: number; length: number; started: boolean; day: number; sheep: { y: number }[]; whistle: { cooldown: number } }; mode: () => string } }

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return errors
}

test('a day starts on the first move, the whistle and pause work', async ({ page }) => {
  const errors = watchErrors(page)
  await page.addInitScript(() => localStorage.clear())
  await page.goto('/?lang=en')
  await page.getByTestId('play').click()
  await expect(page.getByTestId('sheep-count')).toHaveText('20/20')
  // The sun waits for the first move.
  expect(await page.evaluate(() => (window as unknown as Hooks).homeward.state().time)).toBe(0)
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(1200)
  await page.keyboard.up('ArrowUp')
  expect(await page.evaluate(() => (window as unknown as Hooks).homeward.state().time)).toBeGreaterThan(0.5)
  await page.getByTestId('whistle').click()
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => (window as unknown as Hooks).homeward.state().whistle.cooldown)).toBeGreaterThan(0)
  await page.keyboard.press('KeyP')
  await expect(page.getByTestId('pause')).toBeVisible()
  await page.getByTestId('resume').click()
  await expect(page.getByTestId('pause')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('nightfall ends the day: flock counted, wool sold, salaš, then day 2 with lambs', async ({ page }) => {
  const errors = watchErrors(page)
  await page.addInitScript(() => {
    if (sessionStorage.getItem('cleared')) return
    localStorage.clear()
    sessionStorage.setItem('cleared', '1')
  })
  await page.goto('/?lang=cs')
  await page.getByTestId('play').click()
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(300)
  await page.keyboard.up('ArrowUp')
  // Jump to the end of the moonlit grace with the whole flock far up the valley: they run off, nothing is sold.
  await page.evaluate(() => {
    const s = (window as unknown as Hooks).homeward.state()
    for (const sheep of s.sheep) sheep.y = 40
    s.time = s.length + 15 - 0.05
  })
  await expect(page.getByTestId('results')).toBeVisible()
  await expect(page.getByTestId('home-count')).toHaveText('0')
  await expect(page.getByText('Ráno se vrátí, ale bez vlny.', { exact: false })).toBeVisible()
  await page.getByTestId('shop').click()
  await expect(page.getByTestId('buy-shears')).toBeDisabled()
  await page.getByTestId('back').click()
  await expect(page.getByText('Den 2')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as Hooks).homeward.state().sheep.length)).toBe(26)
  // Progress survives a reload.
  await page.reload()
  await expect(page.getByTestId('play')).toHaveText(/Den 2/)
  expect(errors).toEqual([])
})
