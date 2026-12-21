import { expect, test, type Page } from '@playwright/test'

// v1: levels, the map, the day card, results with stars, the salaš and the events without sound.

type H = {
  homeward: {
    state: () => any
    saved: () => any
    mode: () => string
    startLevel: (id: number) => void
    openMap: () => void
    openSalas: () => void
    setProgress: (p: Record<string, unknown>) => void
  }
}

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return errors
}

async function fresh(page: Page, lang = 'en'): Promise<void> {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('cleared')) return
    localStorage.clear()
    sessionStorage.setItem('cleared', '1')
  })
  await page.goto(`/?lang=${lang}&test&grazing`)
  await page.waitForFunction(() => 'homeward' in window)
}

test('a won level: stars, the gift, coins and rank; the salaš sells the new tier and it stands by the pen; then day 2', async ({ page }) => {
  const errors = watchErrors(page)
  await fresh(page)
  await page.getByTestId('play').click()
  // The day card: the goal with its number, the wolves, the three star rules and the gift.
  await expect(page.getByTestId('day-card')).toBeVisible()
  await expect(page.getByTestId('card-goal')).toContainText('wool')
  await expect(page.getByTestId('day-card')).toContainText('everyone home before dark')
  await expect(page.getByTestId('day-card')).toContainText('Shearing shed')
  await page.getByTestId('start-level').click()
  await expect(page.getByTestId('goal-value')).toHaveText(/^0\.0 \/ [0-9]+$/)
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(300)
  await page.keyboard.up('ArrowUp')
  // Everyone in the pen with a good fleece: the goal, all home before dark and the bonus wool.
  await page.evaluate(() => {
    const s = (window as unknown as H).homeward.state()
    for (const w of s.wolves) w.state = 'waiting'
    s.sheep.forEach((sheep: any, i: number) => {
      sheep.state = 'penned'
      sheep.x = 92 + (i % 6) * 3
      sheep.y = 244 + Math.floor(i / 6) * 3
      sheep.wool = 1
    })
  })
  // look2: in a GPU-less browser the lowest rung runs ~6 fps and the day clock steps at most 0.1 s a frame, so the
  // 1.2 s settle and the ending pause can take longer than the default 5 s.
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('results')).toContainText('Goal met!')
  await expect(page.getByTestId('result-stars')).toHaveAttribute('data-stars', '3')
  await expect(page.getByTestId('unlocked')).toContainText('Shearing shed')
  await expect(page.getByTestId('next-day')).toBeVisible()
  const saved = await page.evaluate(() => (window as unknown as H).homeward.saved().progress)
  expect(saved.stars[0]).toBe(3)
  expect(saved.coins).toBeGreaterThan(0)
  expect(saved.xp).toBeGreaterThan(100)
  // The salaš: the shed is offered now; with enough coins it is bought and its next tier waits for day 6.
  await page.evaluate(() => (window as unknown as H).homeward.setProgress({ coins: 500 }))
  await page.getByTestId('shop').click()
  await expect(page.getByTestId('buy-shed')).toBeEnabled()
  await page.getByTestId('buy-shed').click()
  await expect(page.getByTestId('wallet')).toHaveText('390')
  await expect(page.getByTestId('building-shed')).toContainText('Win day 6')
  expect(await page.evaluate(() => (window as unknown as H).homeward.saved().progress.buildings.shed)).toBe(1)
  // Back goes on to day 2's card (a different goal: every sheep home).
  await page.getByTestId('back').click()
  await expect(page.getByTestId('day-card')).toContainText('Day 2')
  await expect(page.getByTestId('card-goal')).toContainText('Every sheep home')
  // Progress survives a reload: Continue goes to the map, day 2 is open, day 3 is not.
  await page.reload()
  await page.getByTestId('continue').click()
  await expect(page.getByTestId('peg-2')).toBeEnabled()
  await expect(page.getByTestId('peg-3')).toBeDisabled()
  expect(errors).toEqual([])
})

test('the map: stars on won days, fairs and the finale marked, gifts ahead; a peg opens its day card with the event', async ({ page }) => {
  const errors = watchErrors(page)
  await fresh(page)
  await page.evaluate(() => {
    const h = (window as unknown as H).homeward
    h.setProgress({ stars: [3, 2, 1, 3, 2] })
    h.openMap()
  })
  await expect(page.getByTestId('map-stars')).toContainText('11 / 60')
  await expect(page.getByTestId('peg-5')).toHaveClass(/fair/)
  await expect(page.getByTestId('peg-20')).toHaveClass(/finale/)
  await expect(page.getByTestId('peg-6')).toHaveClass(/current/)
  await expect(page.getByTestId('peg-7')).toBeDisabled()
  await page.getByTestId('peg-6').click()
  await expect(page.getByTestId('card-event')).toContainText('Lost lambs')
  await expect(page.getByTestId('card-goal')).toContainText('lost lambs')
  // The salaš from the map, and back.
  await page.getByTestId('card-map').click()
  await page.getByTestId('map-salas').click()
  await expect(page.getByTestId('shop')).toBeVisible()
  await page.getByTestId('back').click()
  await expect(page.getByTestId('peg-1')).toBeVisible()
  expect(errors).toEqual([])
})

test('events read without sound: a lost lamb blinks at the screen edge; fog greys the screen; the cabbage bill counts', async ({ page }) => {
  const errors = watchErrors(page)
  await fresh(page)
  await page.evaluate(() => (window as unknown as H).homeward.startLevel(6))
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(300)
  await page.keyboard.up('ArrowUp')
  await expect(page.getByTestId('lamb-marker').first()).toBeVisible()
  // Walk the shepherd onto the lamb: it is found (a banner), follows him and the goal counts it.
  await page.evaluate(() => {
    const s = (window as unknown as H).homeward.state()
    s.shepherd.x = s.lambs[0].x + 1
    s.shepherd.y = s.lambs[0].y
  })
  await expect(page.getByTestId('event-banner')).toBeVisible()
  await expect(page.getByTestId('goal-value')).toHaveText('1 / 1')
  await expect(page.getByTestId('lamb-marker').first()).toBeHidden()
  // Fog.
  await page.evaluate(() => (window as unknown as H).homeward.startLevel(8))
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(200)
  await page.keyboard.up('ArrowUp')
  await page.evaluate(() => {
    const s = (window as unknown as H).homeward.state()
    s.time = s.length * 0.4
  })
  await expect(page.getByTestId('fog')).toHaveClass(/on/, { timeout: 8000 })
  // Cabbage: a sheep in the field runs up the neighbour's bill.
  const cab = await page.evaluate(() => {
    const levels = [13, 14, 15, 16, 17, 18, 19]
    for (const id of levels) {
      ;(window as unknown as H).homeward.startLevel(id)
      if ((window as unknown as H).homeward.state().valley.cabbage) return id
    }
    return 0
  })
  expect(cab).toBeGreaterThan(0)
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(200)
  await page.keyboard.up('ArrowUp')
  await page.evaluate(() => {
    const s = (window as unknown as H).homeward.state()
    const c = s.valley.cabbage
    for (const sheep of s.sheep.slice(2, 6)) {
      sheep.x = (c.x0 + c.x1) / 2
      sheep.y = (c.y0 + c.y1) / 2
    }
  })
  await expect(page.getByTestId('cabbage-bill')).not.toHaveText('0', { timeout: 5000 })
  expect(errors).toEqual([])
})
