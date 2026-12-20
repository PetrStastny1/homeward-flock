import { DUSK_AT, GOLDEN_AT, NIGHT_GRACE, SHEARS_BONUS, WHISTLE_COOLDOWN, WOOL_CAP, WOOL_PRICE } from '../game/logic/config.ts'
import { dayFraction, homeward, type DayState } from '../game/logic/day.ts'
import type { Pasture } from '../game/render3d/pasture.ts'
import { t } from '../i18n/i18n.ts'
import { icon } from './icons.ts'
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
  readonly minimap = new Minimap()
  /** A tap on a wolf's edge marker: the shepherd sprints at that wolf. */
  onWolfTap: ((wolf: number) => void) | null = null
  /** Coins in the purse before today, and whether the shears add to each fleece. */
  wallet = 0
  shears = false
  private readonly sunDot: SVGCircleElement
  private readonly sheepCount: HTMLElement
  private readonly homeCount: HTMLElement
  private readonly woolCount: HTMLElement
  private readonly coinCount: HTMLElement
  private readonly woolFill: HTMLElement
  private readonly woolBar: HTMLElement
  private readonly sheepChip: HTMLElement
  private readonly labelled: { node: Element; key: Parameters<typeof t>[0]; attr: string }[] = []
  /** Seconds to the flock when each wolf's warning began: the full countdown ring. */
  private readonly etaStart = new Map<number, number>()
  private readonly markers: HTMLElement
  private readonly wolfMarkers: HTMLElement[] = []
  private readonly homeMarker: HTMLElement
  private readonly hint: HTMLElement
  private hintText: Text
  private readonly keyboard: boolean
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
    chips.append(coinChip, this.sheepChip, woolChip)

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
    sun.append(this.sunDot)

    this.pause = document.createElement('button')
    this.pause.type = 'button'
    this.pause.className = 'round-button'
    this.label(this.pause, 'menu')
    this.pause.dataset.testid = 'pause-button'
    this.pause.append(icon('pause'))
    const corner = document.createElement('div')
    corner.className = 'corner'
    corner.append(this.pause, this.minimap.root)
    top.append(chips, sun, corner)

    this.whistle = document.createElement('button')
    this.whistle.type = 'button'
    this.whistle.className = 'whistle'
    this.label(this.whistle, 'whistle')
    this.whistle.dataset.testid = 'whistle'
    const face = document.createElement('span')
    face.className = 'whistle-face'
    face.append(icon('whistle'))
    this.whistle.append(face)

    this.markers = document.createElement('div')
    this.markers.style.position = 'absolute'
    this.markers.style.inset = '0'
    this.homeMarker = this.marker('home', 'lantern')
    this.homeMarker.dataset.testid = 'home-marker'
    this.hint = document.createElement('div')
    this.hint.className = 'hint'
    this.hintText = document.createTextNode(keyboard ? t('hintKeys') : t('hintTap'))
    this.hint.dataset.testid = 'hint'
    this.hint.append(icon('hand'), this.hintText)
    root.append(this.markers, top, this.whistle, this.hint)
    if (keyboard) {
      this.keysHint = document.createElement('div')
      this.keysHint.className = 'keys-hint'
      this.keysHint.textContent = t('hintKeys')
      root.append(this.keysHint)
    }
  }

  /** An accessible name that follows the language. */
  private label(node: Element, key: Parameters<typeof t>[0], attr = 'aria-label'): void {
    node.setAttribute(attr, t(key))
    this.labelled.push({ node, key, attr })
  }

  /** After a language change in the settings. */
  relabel(): void {
    for (const l of this.labelled) l.node.setAttribute(l.attr, t(l.key))
    this.hintText.data = ''
    if (this.keysHint) this.keysHint.textContent = t('hintKeys')
    this.minimap.root.setAttribute('aria-label', t('map'))
  }

  private marker(kind: 'wolf' | 'home', iconName: 'wolfHead' | 'lantern'): HTMLElement {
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
    this.hint.hidden = state.started
    const hint = this.keyboard ? t('hintKeys') : selected ? t('hintTarget') : t('hintTap')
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
    const coins = this.wallet + Math.round(wool * WOOL_PRICE * (this.shears ? SHEARS_BONUS : 1))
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
    const late = homeward(state)
    if (f >= GOLDEN_AT || late !== 'ok') {
      const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
      this.place(this.homeMarker, pasture.toScreen(gateX, state.valley.gate.y, width, height, 3), width, height, false)
      this.homeMarker.classList.toggle('late', late !== 'ok')
    } else this.homeMarker.hidden = true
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
