import { DUSK_AT, GOLDEN_AT, HOME_CALL_LEAD, NIGHT_GRACE, RAM_FLEECE, WHISTLE_COOLDOWN, WOOL_CAP, WOOL_PRICE } from '../game/logic/config.ts'
import { goalProgress } from '../game/logic/goals.ts'
import { GOAL_ICON } from './levels-ui.ts'
import { dayFraction, homeward, type DayState } from '../game/logic/day.ts'
import type { Pasture } from '../game/render3d/pasture.ts'
import { t } from '../i18n/i18n.ts'
import { icon, type IconName } from './icons.ts'
import { Minimap } from './minimap.ts'
import { wolfEta } from '../game/logic/wolves.ts'

const ARC = { cx: 70, cy: 60, r: 54 }

function arcPoint(f: number): { x: number; y: number } {
  const a = Math.PI * (1 - f)
  return { x: ARC.cx + Math.cos(a) * ARC.r, y: ARC.cy - Math.sin(a) * ARC.r }
}

function arcPath(from: number, to: number): string {
  const a = arcPoint(from)
  const b = arcPoint(to)
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)} A${ARC.r} ${ARC.r} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
}

/**
 * The in-day HUD: the sun arc is the clock, the sheep chip counts the flock, the coin chip shows what the
 * fleece on the pasture is worth right now. Markers at the screen edge point at wolves and, from golden
 * hour, at home.
 */
/** A wolf drawn shorter than this (px) on screen gets a badge over it. */
const TINY_WOLF_PX = 26

export class Hud {
  readonly root: HTMLElement
  readonly whistle: HTMLButtonElement
  readonly pause: HTMLButtonElement
  /** v6: one tap leads the flock home along the best path. Always there; big and glowing from the home call. */
  readonly homeButton: HTMLButtonElement
  readonly minimap = new Minimap()
  /** A tap on a wolf's edge marker: the shepherd sprints at that wolf. */
  onWolfTap: ((wolf: number) => void) | null = null
  /** Coins in the purse before today, and what a fleece sells for at the salaš's shearing shed. */
  wallet = 0
  woolPrice = WOOL_PRICE
  /** v1: the goal tracker, the neighbour's bill, lost-lamb markers, the fog veil, event banners. */
  private readonly goalChip: HTMLElement
  private readonly goalIcon: HTMLElement
  private readonly goalValue: HTMLElement
  private readonly goalTick: HTMLElement
  private readonly cabbageChip: HTMLElement
  private readonly cabbageValue: HTMLElement
  private readonly lambMarkers: HTMLElement[] = []
  private readonly fogVeil: HTMLElement
  private readonly eventBanner: HTMLElement
  private readonly eventText: HTMLElement
  private shownGoal = ''
  private shownCabbage = -1
  private goalType = ''
  private readonly sunDot: SVGCircleElement
  /** The latest safe departure on the sun arc (a little house), moving live with the flock. */
  private readonly departTick: SVGGElement
  private readonly clock: HTMLElement
  private readonly nightTime: HTMLElement
  private readonly nightIcon: HTMLElement
  private readonly homeRow: HTMLElement
  private readonly homeLabel: HTMLElement
  private readonly homeTime: HTMLElement
  private readonly banner: HTMLElement
  private readonly bannerText: HTMLElement
  private readonly warm: HTMLElement
  private shownNight = ''
  private shownHomeText = ''
  private readonly sheepCount: HTMLElement
  private readonly homeCount: HTMLElement
  private readonly woolCount: HTMLElement
  private readonly coinCount: HTMLElement
  private readonly woolFill: HTMLElement
  private readonly woolBar: HTMLElement
  private readonly sheepChip: HTMLElement
  private readonly woolChip: HTMLElement
  private readonly labelled: { node: Element; key: Parameters<typeof t>[0]; attr: string }[] = []
  /** Seconds to the flock when each wolf's warning began: the full countdown ring. */
  private readonly etaStart = new Map<number, number>()
  private readonly markers: HTMLElement
  private readonly wolfMarkers: HTMLElement[] = []
  private readonly homeMarker: HTMLElement
  private readonly hint: HTMLElement
  private hintText: Text
  private readonly keyboard: boolean
  /** Look pass: the floating joystick (ring and knob) under a dragging thumb. */
  private joystick = false
  private readonly stickRing: HTMLElement
  private readonly stickKnob: HTMLElement
  private readonly keysHint: HTMLElement | null = null
  private shownSheep = -1
  private shownHome = -1
  private shownWool = -1
  private shownCoins = -1
  private shownFill = -1

  constructor(root: HTMLElement, keyboard: boolean) {
    this.root = root
    this.keyboard = keyboard
    root.replaceChildren()
    const top = document.createElement('div')
    top.className = 'hud-top'
    const chips = document.createElement('div')
    chips.className = 'chips'
    // Coins: the purse plus what today's fleece will sell for.
    const coinChip = document.createElement('div')
    coinChip.className = 'chip'
    this.label(coinChip, 'coins')
    this.coinCount = document.createElement('span')
    this.coinCount.dataset.testid = 'coins'
    coinChip.append(icon('coin'), this.coinCount)
    // Sheep: out with the shepherd, and home in the pen.
    this.sheepChip = document.createElement('div')
    this.sheepChip.className = 'chip sheep-chip'
    this.label(this.sheepChip, 'sheepOut')
    this.sheepCount = document.createElement('span')
    this.sheepCount.dataset.testid = 'sheep-count'
    const homeIcon = icon('pen')
    homeIcon.classList.add('small')
    this.homeCount = document.createElement('span')
    this.homeCount.dataset.testid = 'home-count-live'
    this.label(this.homeCount, 'sheepHome')
    this.sheepChip.append(icon('sheep'), this.sheepCount, homeIcon, this.homeCount)
    // Wool today, and the flock's fleece bar filling 0 … 100 %.
    const woolChip = document.createElement('div')
    woolChip.className = 'chip wool-chip'
    this.label(woolChip, 'woolToday')
    this.woolCount = document.createElement('span')
    this.woolCount.dataset.testid = 'wool-value'
    this.woolBar = document.createElement('div')
    this.woolBar.className = 'wool-bar'
    this.woolBar.setAttribute('role', 'progressbar')
    this.woolBar.setAttribute('aria-valuemin', '0')
    this.woolBar.setAttribute('aria-valuemax', '100')
    this.label(this.woolBar, 'fleece')
    this.woolBar.dataset.testid = 'wool-bar'
    this.woolFill = document.createElement('div')
    this.woolFill.className = 'wool-fill'
    this.woolBar.append(this.woolFill)
    const woolText = document.createElement('div')
    woolText.className = 'wool-text'
    woolText.append(this.woolCount, this.woolBar)
    woolChip.append(icon('wool'), woolText)
    // v1 goal tracker: the goal's icon and how far along it is (a tick once it is sure).
    this.goalChip = document.createElement('div')
    this.goalChip.className = 'chip goal-chip'
    this.goalChip.dataset.testid = 'goal-chip'
    this.label(this.goalChip, 'goal')
    this.goalIcon = document.createElement('span')
    this.goalValue = document.createElement('span')
    this.goalValue.className = 'goal-val'
    this.goalValue.dataset.testid = 'goal-value'
    this.goalTick = icon('check', 'icon small')
    this.goalTick.hidden = true
    this.goalChip.append(this.goalIcon, this.goalValue, this.goalTick)
    this.goalChip.hidden = true
    this.cabbageChip = document.createElement('div')
    this.cabbageChip.className = 'chip cabbage-chip'
    this.label(this.cabbageChip, 'neighbourBill')
    this.cabbageValue = document.createElement('span')
    this.cabbageValue.dataset.testid = 'cabbage-bill'
    this.cabbageChip.append(icon('cabbage'), this.cabbageValue)
    this.cabbageChip.hidden = true
    // Look pass: the dark green bar with the folk flowers holds the goal, the coins and the flock; the wool and
    // the neighbour's bill sit under it on the left.
    const bar = document.createElement('div')
    bar.className = 'hud-bar'
    bar.append(icon('ornament', 'icon ornament'), this.goalChip, coinChip, this.sheepChip, icon('ornament', 'icon ornament'))
    this.woolChip = woolChip
    chips.append(woolChip, this.cabbageChip)

    const svgNs = 'http://www.w3.org/2000/svg'
    const sun = document.createElementNS(svgNs, 'svg')
    sun.setAttribute('viewBox', '0 0 140 66')
    sun.setAttribute('class', 'sun-arc')
    sun.setAttribute('role', 'img')
    this.label(sun, 'sunArc')
    const band = (from: number, to: number, colour: string) => {
      const p = document.createElementNS(svgNs, 'path')
      p.setAttribute('d', arcPath(from, to))
      p.setAttribute('fill', 'none')
      p.setAttribute('stroke', colour)
      p.setAttribute('stroke-width', '10')
      p.setAttribute('stroke-linecap', 'round')
      sun.append(p)
    }
    band(0, 1, 'rgba(58,42,28,0.35)')
    band(0.005, GOLDEN_AT, '#fff3c9')
    band(GOLDEN_AT, DUSK_AT, '#f6b35a')
    band(DUSK_AT, 0.995, '#8f8bd0')
    this.sunDot = document.createElementNS(svgNs, 'circle')
    this.sunDot.setAttribute('r', '11')
    this.sunDot.setAttribute('stroke', '#7a4b10')
    this.sunDot.setAttribute('stroke-width', '3')
    this.departTick = document.createElementNS(svgNs, 'g')
    this.departTick.setAttribute('class', 'depart-tick')
    this.departTick.innerHTML = '<circle r="9" fill="#fff7e8" stroke="#5e3b1c" stroke-width="2.5"/><path d="M-5 1l5-5 5 5v5h-10z" fill="#c88b4f" stroke="#5e3b1c" stroke-width="1.6" stroke-linejoin="round"/>'
    sun.append(this.departTick, this.sunDot)
    // v6 timer: time left until night (real seconds) and, under it, the countdown to the latest safe departure.
    this.clock = document.createElement('div')
    this.clock.className = 'clock'
    const timer = document.createElement('div')
    timer.className = 'timer'
    timer.setAttribute('role', 'timer')
    this.label(timer, 'untilNight')
    this.nightIcon = icon('moon')
    this.nightTime = document.createElement('span')
    this.nightTime.dataset.testid = 'night-timer'
    timer.append(this.nightIcon, this.nightTime)
    this.homeRow = document.createElement('div')
    this.homeRow.className = 'home-timer'
    this.homeRow.dataset.testid = 'home-timer'
    this.homeLabel = document.createElement('span')
    this.homeLabel.className = 'home-label'
    this.homeTime = document.createElement('span')
    this.homeTime.className = 'home-secs'
    this.homeRow.append(icon('pen', 'icon small'), this.homeLabel, this.homeTime)
    const timerRow = document.createElement('div')
    timerRow.className = 'timer-row'
    timerRow.append(icon('sprig', 'icon sprig'), timer, icon('sprig', 'icon sprig right'))
    this.clock.append(sun, timerRow, this.homeRow)

    this.pause = document.createElement('button')
    this.pause.type = 'button'
    this.pause.className = 'round-button'
    this.label(this.pause, 'menu')
    this.pause.dataset.testid = 'pause-button'
    this.pause.append(icon('pause'))
    const corner = document.createElement('div')
    corner.className = 'corner'
    corner.append(this.pause, this.minimap.root)
    const row = document.createElement('div')
    row.className = 'hud-row'
    row.append(chips, this.clock, corner)
    top.append(bar, row)

    this.whistle = document.createElement('button')
    this.whistle.type = 'button'
    this.whistle.className = 'whistle'
    this.label(this.whistle, 'whistle')
    this.whistle.dataset.testid = 'whistle'
    const face = document.createElement('span')
    face.className = 'whistle-face'
    face.append(icon('whistle'), icon('sprig', 'icon sprig'))
    this.whistle.append(face)

    this.homeButton = document.createElement('button')
    this.homeButton.type = 'button'
    this.homeButton.className = 'home-button'
    this.label(this.homeButton, 'goHomeLabel')
    this.homeButton.dataset.testid = 'home-button'
    const homeFace = document.createElement('span')
    homeFace.className = 'home-face'
    const homeText = document.createElement('span')
    homeText.className = 'home-text'
    homeText.textContent = t('goHome')
    this.labelled.push({ node: homeText, key: 'goHome', attr: 'textContent' })
    homeFace.append(icon('barn'), homeText, icon('sprig', 'icon sprig'))
    this.homeButton.append(homeFace)

    // The home call without sound: a banner, a warm glow round the screen, and the Home button and pen pulse.
    this.banner = document.createElement('div')
    this.banner.className = 'home-banner'
    this.banner.dataset.testid = 'home-banner'
    this.banner.setAttribute('role', 'status')
    this.bannerText = document.createElement('span')
    this.banner.append(icon('pen'), this.bannerText)
    this.banner.hidden = true
    this.warm = document.createElement('div')
    this.warm.className = 'warm-glow'
    this.warm.hidden = true

    this.fogVeil = document.createElement('div')
    this.fogVeil.className = 'fog-veil'
    this.fogVeil.dataset.testid = 'fog'
    this.eventBanner = document.createElement('div')
    this.eventBanner.className = 'event-banner'
    this.eventBanner.setAttribute('role', 'status')
    this.eventBanner.dataset.testid = 'event-banner'
    this.eventText = document.createElement('span')
    this.eventBanner.hidden = true
    this.markers = document.createElement('div')
    this.markers.style.position = 'absolute'
    this.markers.style.inset = '0'
    this.homeMarker = this.marker('home', 'pen')
    this.homeMarker.dataset.testid = 'home-marker'
    this.hint = document.createElement('div')
    this.hint.className = 'hint'
    this.hintText = document.createTextNode(keyboard ? t('hintKeys') : t('hintTap'))
    this.hint.dataset.testid = 'hint'
    this.hint.append(icon('hand'), this.hintText)
    this.stickRing = document.createElement('div')
    this.stickRing.className = 'stick'
    this.stickRing.dataset.testid = 'stick'
    this.stickKnob = document.createElement('div')
    this.stickKnob.className = 'stick-knob'
    this.stickRing.append(this.stickKnob)
    root.append(this.fogVeil, this.warm, this.markers, top, this.stickRing, this.whistle, this.homeButton, this.banner, this.eventBanner, this.hint)
    if (keyboard) {
      this.keysHint = document.createElement('div')
      this.keysHint.className = 'keys-hint'
      this.keysHint.textContent = t('hintKeys')
      root.append(this.keysHint)
    }
  }

  /** Joystick scheme on a touch screen: the hint tells to drag on the grass. */
  setJoystick(on: boolean): void {
    this.joystick = on
    this.root.classList.toggle('joystick-mode', on)
    if (!on) this.stick(null)
  }

  /** Draws the stick where the thumb landed with the knob at `knob` px from it, or hides it. */
  stick(at: { x: number; y: number } | null, knob = { x: 0, y: 0 }): void {
    this.stickRing.classList.toggle('on', !!at)
    if (!at) return
    this.stickRing.style.left = `${at.x}px`
    this.stickRing.style.top = `${at.y}px`
    this.stickKnob.style.transform = `translate(${knob.x.toFixed(1)}px, ${knob.y.toFixed(1)}px)`
  }

  /** An accessible name that follows the language. */
  private label(node: Element, key: Parameters<typeof t>[0], attr = 'aria-label'): void {
    node.setAttribute(attr, t(key))
    this.labelled.push({ node, key, attr })
  }

  /** v6 home call: the banner with the home icon and the warm glow (the visual horn; most people play muted). */
  homeCall(reduceMotion: boolean): void {
    this.bannerText.textContent = t('homeCall')
    this.banner.hidden = false
    this.banner.classList.remove('show')
    void this.banner.offsetWidth
    this.banner.classList.add('show')
    this.warm.hidden = false
    this.warm.classList.toggle('still', reduceMotion)
    clearTimeout(this.bannerTimer)
    this.bannerTimer = setTimeout(() => (this.banner.hidden = true), 4200)
  }

  private bannerTimer: ReturnType<typeof setTimeout> | undefined
  private eventTimer: ReturnType<typeof setTimeout> | undefined

  /** v1: a short banner for an event (fog rolling in, a lamb found, a herb picked): readable without sound. */
  event(iconName: IconName, text: string): void {
    this.eventBanner.replaceChildren(icon(iconName), this.eventText)
    this.eventText.textContent = text
    this.eventBanner.hidden = false
    this.eventBanner.classList.remove('show')
    void this.eventBanner.offsetWidth
    this.eventBanner.classList.add('show')
    clearTimeout(this.eventTimer)
    this.eventTimer = setTimeout(() => (this.eventBanner.hidden = true), 3200)
  }

  /** v1: the neighbour charged again (a sheep in his cabbage). */
  cabbageBite(): void {
    this.cabbageChip.classList.remove('bite')
    void this.cabbageChip.offsetWidth
    this.cabbageChip.classList.add('bite')
  }

  /** After a language change in the settings. */
  relabel(): void {
    for (const l of this.labelled) {
      if (l.attr === 'textContent') l.node.textContent = t(l.key)
      else l.node.setAttribute(l.attr, t(l.key))
    }
    this.shownHomeText = ''
    this.hintText.data = ''
    if (this.keysHint) this.keysHint.textContent = t('hintKeys')
    this.minimap.root.setAttribute('aria-label', t('map'))
  }

  private marker(kind: 'wolf' | 'home' | 'lamb', iconName: 'wolfHead' | 'pen' | 'lamb'): HTMLElement {
    const m = document.createElement('div')
    m.className = `marker ${kind}`
    const pointer = document.createElement('div')
    pointer.className = 'pointer'
    pointer.append(icon('arrow'))
    m.append(icon(iconName), pointer)
    if (kind === 'wolf') {
      // The countdown ring: how long until this wolf reaches the flock.
      m.insertAdjacentHTML('beforeend', '<svg class="countdown" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" pathLength="100"/></svg><span class="secs"></span>')
      m.dataset.testid = 'wolf-marker'
      this.label(m, 'tapWolf')
      m.setAttribute('role', 'button')
      m.addEventListener('pointerdown', (e) => {
        e.stopPropagation()
        const id = Number(m.dataset.wolf)
        if (Number.isFinite(id)) this.onWolfTap?.(id)
      })
    }
    m.hidden = true
    this.markers.append(m)
    return m
  }

  update(state: DayState, pasture: Pasture, width: number, height: number, selected = false): void {
    const f = dayFraction(state)
    const p = arcPoint(f)
    this.sunDot.setAttribute('cx', p.x.toFixed(1))
    this.sunDot.setAttribute('cy', p.y.toFixed(1))
    this.sunDot.setAttribute('fill', f < GOLDEN_AT ? '#ffd25e' : f < DUSK_AT ? '#ffa94a' : '#f3f0ff')
    // After sunset the moon waits at the end of the arc, shrinking with the moonlit grace.
    this.sunDot.setAttribute('r', state.night ? `${(5 + 6 * Math.max(0, 1 - (state.time - state.length) / NIGHT_GRACE)).toFixed(1)}` : '11')
    this.updateClock(state)
    this.hint.hidden = state.started
    const hint = this.keyboard ? t('hintKeys') : this.joystick ? t('hintStick') : selected ? t('hintTarget') : t('hintTap')
    if (this.hintText.data !== hint) this.hintText.data = hint
    // The corner reminder takes over from the big hint once the day is under way.
    if (this.keysHint) this.keysHint.hidden = !state.started

    let out = 0
    let home = 0
    let wool = 0
    for (const s of state.sheep) {
      if (s.state === 'out') out++
      else if (s.state === 'penned') home++
      if (s.state === 'out' || s.state === 'penned') wool += s.wool
    }
    const withUs = out + home
    if (withUs !== this.shownSheep || home !== this.shownHome) {
      if (this.shownSheep > withUs) {
        this.sheepChip.classList.remove('bump')
        void this.sheepChip.offsetWidth
        this.sheepChip.classList.add('bump')
      }
      this.shownSheep = withUs
      this.shownHome = home
      this.sheepCount.textContent = `${out}`
      this.homeCount.textContent = `${home}`
      this.sheepChip.classList.toggle('none-home', home === 0)
      this.sheepChip.setAttribute('aria-label', `${t('sheepOut')}: ${out}, ${t('sheepHome')}: ${home} / ${state.sheep.length}`)
    }
    const woolTenths = Math.round(wool * 10)
    if (woolTenths !== this.shownWool) {
      this.shownWool = woolTenths
      this.woolCount.textContent = (woolTenths / 10).toFixed(1)
    }
    // The fleece bar: how full the flock's coats are, on average, of a full fleece.
    const fill = Math.round((Math.min(1, wool / Math.max(1, state.sheep.length * WOOL_CAP)) * 100))
    if (fill !== this.shownFill) {
      this.shownFill = fill
      this.woolFill.style.width = `${fill}%`
      this.woolBar.setAttribute('aria-valuenow', `${fill}`)
      this.woolBar.classList.toggle('full', fill >= 100)
    }
    this.updateGoal(state)
    const coins = this.wallet + Math.round(wool * this.woolPrice) - (state.level?.cabbage ? Math.round(state.cabbage * 1.5) : 0)
    if (coins !== this.shownCoins) {
      if (coins > this.shownCoins && this.shownCoins >= 0) {
        this.coinCount.parentElement!.classList.remove('tick')
        void this.coinCount.offsetWidth
        this.coinCount.parentElement!.classList.add('tick')
      }
      this.shownCoins = coins
      this.coinCount.textContent = `${coins}`
    }
    const cooling = state.whistle.cooldown > 0
    this.whistle.style.setProperty('--ready', `${1 - state.whistle.cooldown / WHISTLE_COOLDOWN}`)
    this.whistle.toggleAttribute('data-cooling', cooling)

    // Wolves: a red wolf-head arrow at the edge with a countdown ring (seconds to the flock); on screen a ring round it.
    state.wolves.forEach((wolf, i) => {
      while (this.wolfMarkers.length <= i) this.wolfMarkers.push(this.marker('wolf', 'wolfHead'))
      const m = this.wolfMarkers[i]
      m.dataset.wolf = `${wolf.id}`
      // The wolf he is running after: a dashed target outline on its arrow.
      m.classList.toggle('chased', state.shepherd.chase === wolf.id)
      if (wolf.state !== 'warning' && wolf.state !== 'stalking' && wolf.state !== 'herding') {
        m.hidden = true
        this.etaStart.delete(wolf.id)
        return
      }
      const eta = wolfEta(state, wolf)
      if (Number.isFinite(eta)) {
        if (!this.etaStart.has(wolf.id) || eta > this.etaStart.get(wolf.id)!) this.etaStart.set(wolf.id, Math.max(eta, 1))
        const share = Math.max(0, Math.min(1, eta / this.etaStart.get(wolf.id)!))
        m.querySelector<SVGCircleElement>('.countdown circle')!.style.strokeDasharray = `${(share * 100).toFixed(1)} 100`
        m.querySelector('.secs')!.textContent = `${Math.ceil(eta)}`
      }
      m.classList.toggle('counting', Number.isFinite(eta))
      m.classList.toggle('warning', wolf.state === 'warning')
      // A sheep being driven off gets a red ring: the few seconds to go and fetch it.
      m.classList.toggle('herding', wolf.state === 'herding')
      // Zoomed far out a wolf is only a few pixels tall: then a wolf-head badge sits over it too.
      const feet = pasture.toScreen(wolf.x, wolf.y, width, height, 0)
      const head = pasture.toScreen(wolf.x, wolf.y, width, height, 2)
      const tiny = Math.abs(feet.y - head.y) < TINY_WOLF_PX
      m.classList.toggle('tiny', tiny)
      this.place(m, tiny ? head : pasture.toScreen(wolf.x, wolf.y, width, height, 1), width, height, true)
    })
    // v1: lost lambs blink at the screen edge (and get a dashed ring when on screen).
    state.lambs.forEach((lamb, i) => {
      while (this.lambMarkers.length <= i) {
        const m = this.marker('lamb', 'lamb')
        m.dataset.testid = 'lamb-marker'
        this.lambMarkers.push(m)
      }
      const m = this.lambMarkers[i]
      if (lamb.state !== 'lost' || !state.started) {
        m.hidden = true
        return
      }
      this.place(m, pasture.toScreen(lamb.x, lamb.y, width, height, 0.8), width, height, true)
    })
    // v1 fog: the valley greys out round the shepherd.
    if (state.fog > 0) {
      const at = pasture.toScreen(state.shepherd.x, state.shepherd.y, width, height, 1)
      this.fogVeil.style.setProperty('--fx', `${((at.x / width) * 100).toFixed(1)}%`)
      this.fogVeil.style.setProperty('--fy', `${((at.y / height) * 100).toFixed(1)}%`)
      this.fogVeil.style.setProperty('--fog', state.fog.toFixed(2))
    }
    this.fogVeil.classList.toggle('on', state.fog > 0)
    const late = homeward(state)
    const calling = state.home.called && state.flock.out > 0
    this.homeMarker.classList.toggle('call', calling && late !== 'late')
    if (state.herd || f >= GOLDEN_AT || late !== 'ok' || calling) {
      const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
      this.place(this.homeMarker, pasture.toScreen(gateX, state.valley.gate.y, width, height, 3), width, height, false)
      this.homeMarker.classList.toggle('late', late === 'late')
    } else this.homeMarker.hidden = true
  }

  /** v1: the goal tracker and the neighbour's bill. */
  private updateGoal(state: DayState): void {
    const level = state.level
    this.goalChip.hidden = !level
    this.cabbageChip.hidden = !level?.cabbage
    if (!level) return
    if (this.goalType !== level.goal.type) {
      this.goalType = level.goal.type
      this.goalIcon.replaceChildren(icon(GOAL_ICON[level.goal.type]))
      // The goal chip already counts the wool on a wool day.
      this.woolChip.classList.toggle('redundant', level.goal.type === 'wool' || level.goal.type === 'herd')
    }
    const g = goalProgress(state)
    const text = level.goal.type === 'ram' ? `${Math.round((g.value / RAM_FLEECE) * 100)} %` : level.goal.type === 'wool' ? `${g.value.toFixed(1)} / ${g.target}` : `${Math.floor(g.value)} / ${g.target}`
    const reached = g.done || (level.goal.type !== 'home' && level.goal.type !== 'fog' && level.goal.type !== 'herd' && g.value >= g.target - 1e-6)
    if (text + reached !== this.shownGoal) {
      this.shownGoal = text + reached
      this.goalValue.textContent = text
      this.goalTick.hidden = !reached
      this.goalChip.classList.toggle('done', reached)
    }
    const bill = Math.round(state.cabbage * 1.5)
    if (bill !== this.shownCabbage) {
      this.shownCabbage = bill
      this.cabbageValue.textContent = bill ? `−${bill}` : '0'
    }
  }

  /** v6: the timer (until night, until the safe departure), the house on the sun arc, the Home button's state. */
  private updateClock(state: DayState): void {
    const out = state.flock.out > 0
    const toNight = state.length - state.time
    // After sunset the timer runs on in moonlight: the grace left, in the dusk colour.
    const night = toNight <= 0
    const nightText = clockText(night ? Math.max(0, toNight + NIGHT_GRACE) : toNight)
    if (nightText !== this.shownNight) {
      this.shownNight = nightText
      this.nightTime.textContent = nightText
    }
    this.clock.classList.toggle('night', night)
    const left = state.home.departAt - state.time
    let mode: 'calm' | 'soon' | 'call' | 'now' | 'going' | 'in' = 'calm'
    if (!out) mode = 'in'
    else if (state.homing) mode = 'going'
    else if (left <= 0) mode = 'now'
    else if (left <= HOME_CALL_LEAD) mode = 'call'
    else if (left <= 20) mode = 'soon'
    this.homeRow.dataset.mode = mode
    this.homeRow.hidden = mode === 'in'
    const label = mode === 'now' ? t('headHomeNow') : mode === 'going' ? t('headingHome') : t('homeIn')
    const secs = mode === 'now' || mode === 'going' ? '' : clockText(left)
    if (label + secs !== this.shownHomeText) {
      this.shownHomeText = label + secs
      this.homeLabel.textContent = label
      this.homeTime.textContent = secs
    }
    const at = arcPoint(Math.max(0, Math.min(1, state.home.departAt / state.length)))
    this.departTick.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`)
    this.departTick.classList.toggle('call', out && (mode === 'call' || mode === 'now'))
    this.departTick.style.display = out ? '' : 'none'
    // The Home button: always there; big and glowing from the home call; lit while it leads the flock in.
    this.homeButton.toggleAttribute('data-calling', out && !state.homing && (mode === 'call' || mode === 'now'))
    this.homeButton.toggleAttribute('data-on', state.homing && out)
    // Herding: the flock is driven, not led; no Home button, no walk-home timer, no departure tick.
    this.homeButton.hidden = (!out && state.started) || state.herd
    if (state.herd) {
      this.homeRow.hidden = true
      this.departTick.style.display = 'none'
    }
    // The warm glow fades once the flock is on its way.
    if (!out || state.homing) this.warm.hidden = true
  }

  /** On screen: a ring at the point (only for `ring`). Off screen: a marker clamped to the edge, its arrow pointing out. */
  private place(m: HTMLElement, at: { x: number; y: number; behind: boolean }, width: number, height: number, ring: boolean): void {
    const pad = 44
    // Below the chips and the map, above the whistle button.
    const top = 190
    const bottom = height - 140
    // On screen means the wolf itself can be seen: the marker steps in only when it really cannot.
    const on = !at.behind && at.x > 8 && at.x < width - 8 && at.y > 170 && at.y < height - 16
    m.classList.toggle('onscreen', on)
    if (on && !ring) {
      m.hidden = true
      return
    }
    m.hidden = false
    let x = at.x
    let y = at.y
    if (at.behind) {
      x = width - x
      y = height
    }
    const cx = width / 2
    const cy = height / 2
    const angle = Math.atan2(y - cy, x - cx)
    if (!on) {
      x = Math.min(width - pad, Math.max(pad, x))
      y = Math.min(bottom, Math.max(top, y))
    }
    m.style.left = `${x.toFixed(0)}px`
    m.style.top = `${y.toFixed(0)}px`
    const pointer = m.querySelector<HTMLElement>('.pointer')!
    pointer.hidden = on
    pointer.style.transform = `rotate(${(angle + Math.PI / 2).toFixed(3)}rad)`
  }
}

/** Seconds as m:ss (rounded up, so 0:00 shows only when the time is really up). */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
