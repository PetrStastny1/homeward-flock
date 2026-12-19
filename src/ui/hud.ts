import { DUSK_AT, GOLDEN_AT, NIGHT_GRACE, WHISTLE_COOLDOWN, WOOL_PRICE } from '../game/logic/config.ts'
import { dayFraction, homeward, type DayState } from '../game/logic/day.ts'
import type { Pasture } from '../game/render3d/pasture.ts'
import { t } from '../i18n/i18n.ts'
import { icon } from './icons.ts'

const ARC = { cx: 84, cy: 68, r: 66 }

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
  private readonly sunDot: SVGCircleElement
  private readonly sheepCount: HTMLElement
  private readonly woolCount: HTMLElement
  private readonly sheepChip: HTMLElement
  private readonly markers: HTMLElement
  private readonly wolfMarkers: HTMLElement[] = []
  private readonly homeMarker: HTMLElement
  private readonly hint: HTMLElement
  private hintText: Text
  private readonly keyboard: boolean
  private readonly keysHint: HTMLElement | null = null
  private shownSheep = -1
  private shownWool = -1

  constructor(root: HTMLElement, keyboard: boolean) {
    this.root = root
    this.keyboard = keyboard
    root.replaceChildren()
    const top = document.createElement('div')
    top.className = 'hud-top'
    const chips = document.createElement('div')
    chips.className = 'chips'
    this.sheepChip = document.createElement('div')
    this.sheepChip.className = 'chip'
    this.sheepChip.setAttribute('aria-label', t('sheepOut'))
    this.sheepCount = document.createElement('span')
    this.sheepCount.dataset.testid = 'sheep-count'
    this.sheepChip.append(icon('sheep'), this.sheepCount)
    const woolChip = document.createElement('div')
    woolChip.className = 'chip'
    this.woolCount = document.createElement('span')
    this.woolCount.dataset.testid = 'wool-value'
    woolChip.append(icon('coin'), this.woolCount)
    chips.append(this.sheepChip, woolChip)

    const svgNs = 'http://www.w3.org/2000/svg'
    const sun = document.createElementNS(svgNs, 'svg')
    sun.setAttribute('viewBox', '0 0 168 74')
    sun.setAttribute('class', 'sun-arc')
    sun.setAttribute('role', 'img')
    sun.setAttribute('aria-label', t('sunArc'))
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
    this.pause.setAttribute('aria-label', t('pause'))
    this.pause.dataset.testid = 'pause-button'
    this.pause.append(icon('pause'))
    top.append(chips, sun, this.pause)

    this.whistle = document.createElement('button')
    this.whistle.type = 'button'
    this.whistle.className = 'whistle'
    this.whistle.setAttribute('aria-label', t('whistle'))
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

  private marker(kind: 'wolf' | 'home', iconName: 'wolfHead' | 'lantern'): HTMLElement {
    const m = document.createElement('div')
    m.className = `marker ${kind}`
    const pointer = document.createElement('div')
    pointer.className = 'pointer'
    pointer.append(icon('arrow'))
    m.append(icon(iconName), pointer)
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

    const withUs = state.sheep.filter((s) => s.state === 'out' || s.state === 'penned').length
    if (withUs !== this.shownSheep) {
      if (this.shownSheep > withUs) {
        this.sheepChip.classList.remove('bump')
        void this.sheepChip.offsetWidth
        this.sheepChip.classList.add('bump')
      }
      this.shownSheep = withUs
      this.sheepCount.textContent = `${withUs}/${state.sheep.length}`
    }
    let wool = 0
    for (const s of state.sheep) if (s.state === 'out' || s.state === 'penned') wool += s.wool
    const value = Math.round(wool * WOOL_PRICE)
    if (value !== this.shownWool) {
      this.shownWool = value
      this.woolCount.textContent = `${value}`
    }
    const cooling = state.whistle.cooldown > 0
    this.whistle.style.setProperty('--ready', `${1 - state.whistle.cooldown / WHISTLE_COOLDOWN}`)
    this.whistle.toggleAttribute('data-cooling', cooling)

    // Wolves: a ring round the eyes in the woods, a red wolf-head marker at the edge when off screen.
    state.wolves.forEach((wolf, i) => {
      while (this.wolfMarkers.length <= i) this.wolfMarkers.push(this.marker('wolf', 'wolfHead'))
      const m = this.wolfMarkers[i]
      if (wolf.state !== 'warning' && wolf.state !== 'stalking' && wolf.state !== 'herding') {
        m.hidden = true
        return
      }
      // A sheep being driven off gets a red ring: the few seconds to go and fetch it.
      m.classList.toggle('herding', wolf.state === 'herding')
      // Zoomed far out a wolf is only a few pixels tall: then a wolf-head badge sits over it too.
      const feet = pasture.toScreen(wolf.x, wolf.y, width, height, 0)
      const head = pasture.toScreen(wolf.x, wolf.y, width, height, 2)
      const tiny = Math.abs(feet.y - head.y) < TINY_WOLF_PX
      m.classList.toggle('tiny', tiny)
      this.place(m, tiny ? head : pasture.toScreen(wolf.x, wolf.y, width, height, 1), width, height, wolf.state !== 'stalking' || tiny)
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
    const top = 120
    // Bottom edge sits above the whistle button.
    const bottom = height - 130
    // On screen means the wolf itself can be seen: the marker steps in only when it really cannot.
    const on = !at.behind && at.x > 8 && at.x < width - 8 && at.y > 70 && at.y < height - 16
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
