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

type TapHooks = {
  homeward: {
    state: () => { started: boolean; time: number; length: number; shepherd: { x: number; y: number; dest: { x: number; y: number } | null; chase: number; swing: number }; wolves: { id: number; x: number; y: number; state: string; timer: number }[]; dogs: { x: number; y: number }[] }
    selected: () => boolean
    toScreen: (x: number, y: number, lift?: number) => { x: number; y: number }
  }
}

test('tap the shepherd to select him, tap the ground and he walks there; tap a wolf and he gives it the crook', async ({ page }) => {
  const errors = watchErrors(page)
  await page.addInitScript(() => localStorage.clear())
  await page.goto('/?lang=en&test')
  await page.getByTestId('play').click()
  await expect(page.getByTestId('hint')).toContainText(/shepherd/i)
  await page.waitForTimeout(2600)
  // Select: a tap on the shepherd's body.
  const me = await page.evaluate(() => {
    const h = (window as unknown as TapHooks).homeward
    const s = h.state().shepherd
    return h.toScreen(s.x, s.y, 1.1)
  })
  await page.mouse.click(me.x, me.y)
  expect(await page.evaluate(() => (window as unknown as TapHooks).homeward.selected())).toBe(true)
  // Target: a spot up the valley.
  const spot = await page.evaluate(() => {
    const h = (window as unknown as TapHooks).homeward
    const s = h.state().shepherd
    return { world: { x: s.x - 4, y: s.y - 10 }, screen: h.toScreen(s.x - 4, s.y - 10) }
  })
  await page.mouse.click(spot.screen.x, spot.screen.y)
  await page.waitForTimeout(150)
  const dest = await page.evaluate(() => (window as unknown as TapHooks).homeward.state().shepherd.dest)
  expect(dest).not.toBeNull()
  expect(Math.hypot(dest!.x - spot.world.x, dest!.y - spot.world.y)).toBeLessThan(1.5)
  expect(await page.evaluate(() => (window as unknown as TapHooks).homeward.state().started)).toBe(true)
  await expect.poll(async () => page.evaluate(() => (window as unknown as TapHooks).homeward.state().shepherd.dest), { timeout: 8000 }).toBeNull()
  const at = await page.evaluate(() => (window as unknown as TapHooks).homeward.state().shepherd)
  expect(Math.hypot(at.x - spot.world.x, at.y - spot.world.y)).toBeLessThan(1)
  // A wolf at dusk, close by: a tap on it sends the shepherd after it, and the crook lands.
  await page.evaluate(() => {
    const s = (window as unknown as TapHooks).homeward.state()
    s.time = s.length * 0.6 + 0.1
  })
  await expect.poll(async () => page.evaluate(() => (window as unknown as TapHooks).homeward.state().wolves.length), { timeout: 4000 }).toBeGreaterThan(0)
  const wolfAt = await page.evaluate(() => {
    const h = (window as unknown as TapHooks).homeward
    const s = h.state()
    const w = s.wolves[0]
    // Standing at the forest edge, eyes glowing (the warning): it waits there while he walks over.
    w.state = 'warning'
    w.timer = 6
    s.dogs[0].x = 10
    s.dogs[0].y = 20
    w.x = s.shepherd.x + 7
    w.y = s.shepherd.y - 6
    return h.toScreen(w.x, w.y, 0.7)
  })
  await page.mouse.click(wolfAt.x, wolfAt.y)
  await expect.poll(async () => page.evaluate(() => (window as unknown as TapHooks).homeward.state().wolves[0].state), { timeout: 6000 }).toMatch(/fleeing|waiting/)
  expect(errors).toEqual([])
})
