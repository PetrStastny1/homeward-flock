import { expect, test, type Page } from '@playwright/test'

type Hooks = { homeward: { state: () => { time: number; length: number; started: boolean; day: number; sheep: { y: number }[]; whistle: { cooldown: number } }; mode: () => string } }

/** v1: Play opens day 1's card (goal, event, stars); its button starts the day. */
async function play(page: Page): Promise<void> {
  await page.getByTestId('play').click()
  await page.getByTestId('start-level').click()
}

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return errors
}

test('a day starts on the first move, the whistle and pause work', async ({ page }) => {
  const errors = watchErrors(page)
  await page.addInitScript(() => localStorage.clear())
  await page.goto('/?lang=en&grazing')
  await play(page)
  // HUD: sheep out / home, wool today with the fleece bar, coins.
  await expect(page.getByTestId('sheep-count')).toHaveText('12')
  await expect(page.getByTestId('goal-chip')).toBeVisible()
  await expect(page.getByTestId('home-count-live')).toHaveText('0')
  await expect(page.getByTestId('wool-value')).toHaveText('0.0')
  await expect(page.getByTestId('wool-bar')).toHaveAttribute('aria-valuenow', '0')
  await expect(page.getByTestId('coins')).toHaveText('0')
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
  // Esc opens the menu and closes it again.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('pause')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('pause')).toHaveCount(0)
  expect(errors).toEqual([])
})

type MenuHooks = { homeward: { state: () => { time: number; day: number; shepherd: { x: number; y: number } }; mode: () => string; userZoom: () => number; saved: () => { settings: { zoom: string; music: number; reduceMotion: boolean | null }; dayInProgress: unknown } } }

test('the menu: settings apply and persist, quit saves the day, Continue resumes it where it was', async ({ page }) => {
  const errors = watchErrors(page)
  await page.addInitScript(() => {
    if (sessionStorage.getItem('cleared')) return
    localStorage.clear()
    sessionStorage.setItem('cleared', '1')
  })
  await page.goto('/?lang=en&test&grazing')
  // A fresh game: no Continue, a Play and Settings.
  await expect(page.getByTestId('continue')).toHaveCount(0)
  await expect(page.getByTestId('settings')).toBeVisible()
  await play(page)
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(1500)
  await page.keyboard.up('ArrowUp')
  await page.getByTestId('pause-button').click()
  await expect(page.getByTestId('pause')).toBeVisible()
  // Settings from the menu: language, camera, music, reduced motion.
  await page.getByTestId('open-settings').click()
  await page.getByTestId('zoom').getByText('Far').click()
  expect(await page.evaluate(() => (window as unknown as MenuHooks).homeward.userZoom())).toBeCloseTo(1.3)
  await page.getByTestId('reduce-motion').getByText('On').click()
  await page.getByTestId('music').fill('20')
  await page.getByTestId('language').getByText('Čeština').click()
  await expect(page.getByTestId('settings-panel')).toContainText('Nastavení')
  await page.getByTestId('settings-back').click()
  await expect(page.getByTestId('pause')).toContainText('Pauza')
  const saved = await page.evaluate(() => (window as unknown as MenuHooks).homeward.saved().settings)
  expect(saved).toMatchObject({ sfx: 0.8, music: 0.2, zoom: 'far', reduceMotion: true, autoDefend: true, controls: 'joystick' })
  // Quit to the title: the day is saved, and Continue picks it up at the same moment.
  const before = await page.evaluate(() => {
    const s = (window as unknown as MenuHooks).homeward.state()
    return { time: s.time, x: s.shepherd.x, y: s.shepherd.y }
  })
  await page.getByTestId('quit').click()
  await expect(page.getByTestId('continue')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('continue')).toContainText('den 1')
  await page.getByTestId('continue').click()
  expect(await page.evaluate(() => (window as unknown as MenuHooks).homeward.mode())).toBe('day')
  const after = await page.evaluate(() => {
    const s = (window as unknown as MenuHooks).homeward.state()
    return { time: s.time, x: s.shepherd.x, y: s.shepherd.y }
  })
  expect(after.time).toBeGreaterThanOrEqual(before.time)
  expect(after.time - before.time).toBeLessThan(0.5)
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1)
  // New game asks first, then starts over.
  await page.getByTestId('pause-button').click()
  await page.getByTestId('quit').click()
  await page.getByTestId('new-game').click()
  await expect(page.getByTestId('confirm')).toBeVisible()
  await page.getByTestId('confirm-yes').click()
  await expect(page.getByTestId('day-card')).toBeVisible()
  await page.getByTestId('start-level').click()
  expect(await page.evaluate(() => (window as unknown as MenuHooks).homeward.state().time)).toBe(0)
  expect(await page.evaluate(() => (window as unknown as MenuHooks).homeward.saved().dayInProgress)).toBeNull()
  expect(errors).toEqual([])
})

test('nightfall ends a lost level: flock counted, wool sold, the salaš still locked, the map keeps day 2 shut', async ({ page }) => {
  const errors = watchErrors(page)
  await page.addInitScript(() => {
    if (sessionStorage.getItem('cleared')) return
    localStorage.clear()
    sessionStorage.setItem('cleared', '1')
  })
  await page.goto('/?lang=cs&grazing')
  await play(page)
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(300)
  await page.keyboard.up('ArrowUp')
  // Jump to the end of the moonlit grace with the whole flock far up the valley: they run off, the goal is missed.
  await page.evaluate(() => {
    const s = (window as unknown as Hooks).homeward.state()
    for (const sheep of s.sheep) sheep.y = 40
    s.time = s.length + 20 - 0.05
  })
  // look2: in a GPU-less browser the lowest rung runs ~6 fps and the day clock steps at most 0.1 s a frame, so the
  // 1.2 s settle and the ending pause can take longer than the default 5 s.
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('home-count')).toHaveText('0')
  await expect(page.getByTestId('results')).toContainText('Cíl nesplněn')
  await expect(page.getByTestId('next-day')).toHaveCount(0)
  await page.getByTestId('shop').click()
  await expect(page.getByTestId('building-shed')).toContainText('Vyhraj den 1')
  await page.getByTestId('back').click()
  await expect(page.getByTestId('peg-2')).toBeDisabled()
  await expect(page.getByTestId('peg-1')).toBeEnabled()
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
  await page.goto('/?lang=en&test&grazing')
  await play(page)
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
  // A wolf (mid-day, v6), close by: a tap on it sends the shepherd after it, and the crook lands.
  await page.evaluate(() => {
    const s = (window as unknown as TapHooks).homeward.state()
    s.time = s.length * (s as unknown as { recipe: { wolfTimes: number[] } }).recipe.wolfTimes[0] + 0.1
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

type WolfHooks = {
  homeward: {
    state: () => { time: number; length: number; shepherd: { chase: number }; wolves: { id: number; state: string; timer: number }[] }
  }
}

test('a wolf warns 6–8 s ahead: edge arrow with a countdown, a red blip on the map; tap the arrow and the shepherd sprints at it', async ({ page }) => {
  const errors = watchErrors(page)
  await page.addInitScript(() => localStorage.clear())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?lang=en&test&grazing')
  await play(page)
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(400)
  await page.keyboard.up('ArrowUp')
  // The map enlarges on a tap and shrinks on the next.
  const small = (await page.getByTestId('minimap').boundingBox())!
  await page.getByTestId('minimap').click()
  await expect(page.getByTestId('minimap')).toHaveClass(/big/)
  expect((await page.getByTestId('minimap').boundingBox())!.width).toBeGreaterThan(small.width * 2)
  await page.evaluate(() => (document.querySelector('[data-testid="minimap"]') as HTMLButtonElement).click())
  await expect(page.getByTestId('minimap')).not.toHaveClass(/big/)
  await page.evaluate(() => {
    const s = (window as unknown as WolfHooks).homeward.state()
    s.time = s.length * (s as unknown as { recipe: { wolfTimes: number[] } }).recipe.wolfTimes[0] - 0.05
  })
  await expect.poll(async () => page.evaluate(() => (window as unknown as WolfHooks).homeward.state().wolves.length)).toBeGreaterThan(0)
  const warning = await page.evaluate(() => (window as unknown as WolfHooks).homeward.state().wolves[0])
  expect(warning.state).toBe('warning')
  expect(warning.timer).toBeGreaterThan(5.5)
  const marker = page.getByTestId('wolf-marker').first()
  await expect(marker).toBeVisible()
  await expect(marker).toHaveClass(/counting/)
  const secs = Number(await marker.locator('.secs').textContent())
  expect(secs).toBeGreaterThanOrEqual(6)
  await marker.dispatchEvent('pointerdown')
  await expect.poll(async () => page.evaluate(() => (window as unknown as WolfHooks).homeward.state().shepherd.chase)).toBe(0)
  expect(errors).toEqual([])
})

type ChaseHooks = {
  homeward: {
    state: () => {
      time: number
      length: number
      assist: boolean
      flock: { x: number; y: number; spread: number }
      shepherd: { x: number; y: number; vx: number; vy: number; dest: { x: number; y: number } | null; chase: number }
      wolves: { id: number; x: number; y: number; vx: number; vy: number; state: string; timer: number; target: number; hit: number }[]
      sheep: { id: number; x: number; y: number; state: string; bolt: { x: number; y: number } | null }[]
      dogs: { x: number; y: number }[]
    }
    toScreen: (x: number, y: number, lift?: number) => { x: number; y: number }
    saved: () => { settings: { autoDefend: boolean } }
  }
}

test('pursuit: tap a wolf driving a sheep off, the shepherd runs it down, gives it the crook and walks back; the map head works too', async ({ page }) => {
  const errors = watchErrors(page)
  await page.addInitScript(() => localStorage.clear())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?lang=en&test&grazing')
  await play(page)
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(600)
  await page.keyboard.up('ArrowUp')
  await page.evaluate(() => {
    const s = (window as unknown as ChaseHooks).homeward.state()
    s.time = s.length * (s as unknown as { recipe: { wolfTimes: number[] } }).recipe.wolfTimes[0] + 0.1
  })
  await expect.poll(async () => page.evaluate(() => (window as unknown as ChaseHooks).homeward.state().wolves.length), { timeout: 4000 }).toBeGreaterThan(0)
  // A wolf 14 m off, driving a grabbed sheep away across the valley, the dog far away: only the shepherd can help.
  const wolfAt = await page.evaluate(() => {
    const h = (window as unknown as ChaseHooks).homeward
    const s = h.state()
    for (const d of s.dogs) {
      d.x = 15
      d.y = 250
    }
    const sh = s.shepherd
    const prey = s.sheep[1]
    prey.x = sh.x + 3
    prey.y = sh.y - 14
    prey.state = 'bolting'
    prey.bolt = { x: 190, y: prey.y - 20 }
    const w = s.wolves[0]
    w.state = 'herding'
    w.target = prey.id
    w.timer = 0
    w.x = prey.x - 2
    w.y = prey.y + 0.5
    return h.toScreen(w.x, w.y, 0.7)
  })
  expect(wolfAt.x).toBeGreaterThan(0)
  expect(wolfAt.x).toBeLessThan(390)
  await page.mouse.click(wolfAt.x, wolfAt.y)
  await expect.poll(async () => page.evaluate(() => (window as unknown as ChaseHooks).homeward.state().shepherd.chase), { timeout: 2000 }).toBe(0)
  // He runs it down: the crook lands (the wolf's knock-back clock starts).
  await expect.poll(async () => page.evaluate(() => (window as unknown as ChaseHooks).homeward.state().wolves[0].hit), { timeout: 6000 }).toBeGreaterThan(0)
  const after = await page.evaluate(() => {
    const s = (window as unknown as ChaseHooks).homeward.state()
    return { wolf: s.wolves[0].state, chase: s.shepherd.chase, sheep: s.sheep[1].state, dest: s.shepherd.dest, flock: s.flock }
  })
  expect(after.wolf).toBe('fleeing')
  expect(after.chase).toBe(-1)
  expect(after.sheep).toBe('out')
  // Back to his sheep: he walks to the near edge of the flock (or stands, if he is already by it).
  if (after.dest) expect(Math.hypot(after.dest.x - after.flock.x, after.dest.y - after.flock.y)).toBeLessThan(after.flock.spread + 4)

  // A wolf's head on the minimap is a target too.
  await page.evaluate(() => {
    const s = (window as unknown as ChaseHooks).homeward.state()
    const w = s.wolves[0]
    w.state = 'warning'
    w.timer = 30
    w.hit = 0
    w.x = 50
    w.y = 120
  })
  await page.waitForTimeout(250)
  const head = await page.evaluate(() => {
    const box = document.querySelector('[data-testid="minimap"] canvas')!.getBoundingClientRect()
    return { x: box.left + (50 / 200) * box.width, y: box.top + (120 / 260) * box.height }
  })
  await page.mouse.click(head.x, head.y)
  await expect.poll(async () => page.evaluate(() => (window as unknown as ChaseHooks).homeward.state().shepherd.chase)).toBe(0)
  await expect(page.getByTestId('minimap')).not.toHaveClass(/big/)
  // A tap on the ground calls him off.
  const ground = await page.evaluate(() => {
    const h = (window as unknown as ChaseHooks).homeward
    const sh = h.state().shepherd
    return h.toScreen(sh.x - 3, sh.y + 4)
  })
  await page.mouse.click(ground.x, ground.y)
  await expect.poll(async () => page.evaluate(() => (window as unknown as ChaseHooks).homeward.state().shepherd.chase)).toBe(-1)

  // The assist is a setting, on by default, and switching it off reaches the day at once.
  expect(await page.evaluate(() => (window as unknown as ChaseHooks).homeward.state().assist)).toBe(true)
  await page.getByTestId('pause-button').click()
  await page.getByTestId('open-settings').click()
  await page.getByTestId('auto-defend').getByText('Off').click()
  expect(await page.evaluate(() => (window as unknown as ChaseHooks).homeward.saved().settings.autoDefend)).toBe(false)
  expect(await page.evaluate(() => (window as unknown as ChaseHooks).homeward.state().assist)).toBe(false)
  expect(errors).toEqual([])
})

type HomeHooks = {
  homeward: {
    state: () => {
      time: number
      length: number
      started: boolean
      homing: boolean
      home: { departAt: number; travel: number; called: boolean; checkedAt: number }
      flock: { x: number; y: number; out: number }
      shepherd: { x: number; y: number; chase: number; dest: { x: number; y: number } | null }
      sheep: { state: string }[]
      wolves: { id: number; x: number; y: number; vx: number; vy: number; state: string; timer: number; den: { x: number; y: number }; target: number; hit: number; bonked: boolean }[]
      valley: { gate: { x0: number; x1: number; y: number } }
    }
  }
}

test('time to go home: the timer counts to night and to the safe departure, the home call shows without sound, and Home leads the flock in', async ({ page }) => {
  const errors = watchErrors(page)
  await page.addInitScript(() => localStorage.clear())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?lang=en&test&grazing')
  await play(page)
  // The timer: time until night as m:ss, and the countdown to the latest safe departure under it.
  await expect(page.getByTestId('night-timer')).toHaveText(/^3:[0-3]\d$/)
  await expect(page.getByTestId('home-timer')).toContainText('Home in')
  await expect(page.getByTestId('home-timer')).toHaveAttribute('data-mode', 'calm')
  // The Home button is always there, calm until the home call.
  const button = page.getByTestId('home-button')
  await expect(button).toBeVisible()
  await expect(button).not.toHaveAttribute('data-calling', '')
  const calmSize = (await button.boundingBox())!.width
  // Walk out a while so the flock is away from the pen.
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(3500)
  await page.keyboard.up('ArrowUp')
  // Jump the clock to just before the home call: banner, glowing button, red countdown, gold pen marker.
  await page.evaluate(() => {
    const s = (window as unknown as HomeHooks).homeward.state()
    for (const w of s.wolves) w.state = 'waiting'
    s.time = s.home.departAt - 6.2
  })
  await expect(page.getByTestId('home-banner')).toBeVisible()
  await expect(page.getByTestId('home-banner')).toContainText('Time to head home')
  await expect(button).toHaveAttribute('data-calling', '')
  await expect.poll(async () => (await button.boundingBox())!.width).toBeGreaterThan(calmSize + 10)
  await expect(page.getByTestId('home-timer')).toHaveAttribute('data-mode', /call|now/)
  expect(await page.evaluate(() => (window as unknown as HomeHooks).homeward.state().home.called)).toBe(true)
  // One tap: the shepherd sets off for the pen and the flock follows.
  const before = await page.evaluate(() => {
    const s = (window as unknown as HomeHooks).homeward.state()
    const g = s.valley.gate
    return Math.hypot(s.flock.x - (g.x0 + g.x1) / 2, s.flock.y - g.y)
  })
  await button.dispatchEvent('pointerdown')
  await expect.poll(async () => page.evaluate(() => (window as unknown as HomeHooks).homeward.state().homing)).toBe(true)
  await expect(button).toHaveAttribute('data-on', '')
  await expect(page.getByTestId('home-timer')).toContainText('Heading home')
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const s = (window as unknown as HomeHooks).homeward.state()
          const g = s.valley.gate
          return Math.hypot(s.flock.x - (g.x0 + g.x1) / 2, s.flock.y - g.y)
        }),
      { timeout: 10000 },
    )
    .toBeLessThan(before - 10)
  // A wolf tap interrupts it; after the crook the shepherd picks the walk home up again.
  await page.evaluate(() => {
    const s = (window as unknown as HomeHooks).homeward.state()
    const sh = s.shepherd
    s.wolves.push({ id: s.wolves.length, x: sh.x + 8, y: sh.y, vx: 0, vy: 0, state: 'warning', timer: 7, den: { x: sh.x + 8, y: sh.y }, target: -1, hit: 0, bonked: false } as never)
  })
  const wolfId = await page.evaluate(() => (window as unknown as HomeHooks).homeward.state().wolves.length - 1)
  await page.evaluate((id) => {
    const marker = document.querySelector<HTMLElement>(`[data-testid="wolf-marker"][data-wolf="${id}"]`)
    marker?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  }, wolfId)
  await expect.poll(async () => page.evaluate((id) => {
    const s = (window as unknown as HomeHooks).homeward.state()
    return s.shepherd.chase === id || s.wolves[id].state !== 'warning'
  }, wolfId), { timeout: 3000 }).toBe(true)
  await expect.poll(async () => page.evaluate((id) => (window as unknown as HomeHooks).homeward.state().wolves[id].state, wolfId), { timeout: 5000 }).not.toBe('warning')
  await expect.poll(async () => page.evaluate(() => (window as unknown as HomeHooks).homeward.state().homing)).toBe(true)
  // Everyone in: the day ends with the flock home.
  await expect.poll(async () => page.evaluate(() => (window as unknown as HomeHooks).homeward.state().sheep.filter((s) => s.state === 'penned').length), { timeout: 30000 }).toBeGreaterThanOrEqual(11)
  expect(errors).toEqual([])
})
