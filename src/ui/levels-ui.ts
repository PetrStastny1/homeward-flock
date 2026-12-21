import { RAM_FLEECE } from '../game/logic/config.ts'
import { MILK_PER_CHEESE, type DayResult } from '../game/logic/day.ts'
import type { GoalType, LevelSpec, UnlockId } from '../game/logic/level.ts'
import { isOpen, offers, starsOf, totalStars, type Offer, type Payout, type Progress2 } from '../game/logic/progress.ts'
import { PEN_CAPACITY, PEN_LAMBS, SHED_PRICE, rankOf, rankTitle, unlockTarget, xpForRank, type BuildingId, type CosmeticId } from '../game/logic/salas.ts'
import { t, type TextKey } from '../i18n/i18n.ts'
import { artIcon, artUrl, BUILDING_ART, COSMETIC_ART } from './art.ts'
import { icon, type IconName } from './icons.ts'

/**
 * v1 level screens: the map of chapter 1 (a trail of day pegs), the day card (goal, event, wolves, the star
 * rules, the gift), the results (stars, the goal, coins, rank, what is new) and the salaš sheet over the valley.
 * Every screen reads from its icons first; the text supports them (Petr: most people play muted, many skim).
 */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

function button(label: string, iconName: IconName | null, className: string, onClick: () => void, testId?: string): HTMLButtonElement {
  const b = el('button', `button ${className}`)
  b.type = 'button'
  if (iconName) b.append(icon(iconName))
  if (label) b.append(el('span', '', label))
  b.addEventListener('click', onClick)
  if (testId) b.dataset.testid = testId
  return b
}

export const GOAL_ICON: Record<GoalType, IconName> = { wool: 'wool', home: 'pen', lambs: 'lamb', fog: 'fog', ram: 'ram', cheese: 'cheese', herbs: 'herb', herd: 'pen' }
const EVENT_ICON: Record<string, IconName> = { fog: 'fog', lamb: 'lamb', cabbage: 'cabbage' }
const COSMETIC_ICON: Record<CosmeticId, IconName> = { hatBlack: 'hat', hatStraw: 'hat', hatGreen: 'hat', cloakBlue: 'hat', cloakOchre: 'hat', bellGold: 'bell' }
const COSMETIC_TINT: Record<CosmeticId, string> = { hatBlack: '#2a2420', hatStraw: '#e0c070', hatGreen: '#3f7a2d', cloakBlue: '#3c6fb0', cloakOchre: '#d08a2a', bellGold: '#f2b62c' }

export function goalText(level: LevelSpec): string {
  return t(`goal.${level.goal.type}` as TextKey, { n: level.goal.target })
}

/** The goal's number for its badge (the ram: its show fleece). */
export function goalNumber(level: LevelSpec): string {
  if (level.goal.type === 'home') return `${level.sheep}`
  if (level.goal.type === 'ram') return `${Math.round(RAM_FLEECE * 100)} %`
  return `${level.goal.target}`
}

function starsRow(n: number, className = 'stars'): HTMLElement {
  const row = el('div', className)
  row.setAttribute('aria-label', `${n} / 3`)
  for (let i = 0; i < 3; i++) row.append(icon('star', `icon${i < n ? ' on' : ''}`))
  return row
}

/** The goal's icon; the wool goal shows the painted fleece (look2). */
function goalIcon(type: GoalType): HTMLElement {
  return type === 'wool' ? artIcon('wool') : icon(GOAL_ICON[type])
}

/** A building's or a look's icon: the painted ones (look2), the drawn bell. */
export function buildingIcon(id: BuildingId): HTMLElement {
  return artIcon(BUILDING_ART[id])
}

export function cosmeticIcon(id: CosmeticId): HTMLElement {
  const art = COSMETIC_ART[id]
  if (art) return artIcon(art)
  const i = icon(COSMETIC_ICON[id])
  i.style.color = COSMETIC_TINT[id]
  return i
}

function unlockIcon(u: UnlockId): HTMLElement {
  const target = unlockTarget(u)
  if ('building' in target) return buildingIcon(target.building)
  const i = cosmeticIcon(target.cosmetic)
  i.dataset.tint = target.cosmetic
  return i
}

export function unlockName(u: UnlockId): string {
  const target = unlockTarget(u)
  if ('building' in target) return `${t(`building.${target.building}` as TextKey)} ${'I'.repeat(target.tier)}`
  return t(`cosmetic.${target.cosmetic}` as TextKey)
}

// ---------------------------------------------------------------- map

export interface MapActions {
  open: (level: number) => void
  salas: () => void
  back: () => void
  /** How far up the trail the view is, 0 (the salaš) … 1 (the finale): the valley behind pans with it. */
  scroll?: (along: number) => void
}

/**
 * Chapter 1 as a trail up the valley: day pegs from the salaš at the bottom to the finale's bell at the top.
 * A peg shows its stars; fairs carry ribbons, the finale a bell; a gift marks a peg that unlocks something; the
 * next three pegs show their event.
 */
/** The painted map's height over its width, and how much of a segment the next one up covers (its sky). */
const MAP_ASPECT = 1659 / 948
/** look2: the painting's sky (left out of every copy but the top one), the soft blend band, the most sideways shift. */
const MAP_SKY = 0.08
const MAP_BLEND = 0.2
const MAP_SHIFT = 0.06
/** The painted dirt path's centre, x % of the width at each y % of the height (measured from the art). */
const MAP_PATH: readonly (readonly [number, number])[] = [
  [10, 50.2], [12, 44], [14, 47], [16, 60], [18, 69], [20, 71], [22, 62], [24, 46], [26, 37], [28, 35], [30, 43], [32, 57], [34, 66], [36, 68], [38, 65], [40, 60], [42, 49], [44, 43],
  [46, 39], [48, 32], [50, 26.5], [52, 23], [54, 24], [56, 31], [58, 43], [60, 53], [62, 56.5], [64, 54], [66, 43.5], [68, 32], [70, 24.5], [72, 22], [74, 24.5], [76, 35], [78, 47],
  [80, 55.5], [82, 60], [84, 61.5], [86, 60], [88, 56.5], [90, 51.5], [92, 48], [94, 45.5], [96, 45.5], [98, 45.7],
]

/** The painted path's x (% of the width) at a height (fraction of the picture), between the measured points. */
function pathXAt(row: number): number {
  const y = Math.max(MAP_PATH[0][0], Math.min(MAP_PATH[MAP_PATH.length - 1][0], row * 100))
  const i = Math.max(1, MAP_PATH.findIndex(([py]) => py >= y))
  const [y0, x0] = MAP_PATH[i - 1]
  const [y1, x1] = MAP_PATH[i]
  return x0 + ((x1 - x0) * (y - y0)) / Math.max(1e-6, y1 - y0)
}

/** The path between two heights (fractions, from → to, either way) as screen points of one segment. */
function pathPoints(from: number, to: number, width: number, height: number): { x: number; y: number }[] {
  const lo = Math.min(from, to) * 100
  const hi = Math.max(from, to) * 100
  const points = MAP_PATH.filter(([y]) => y >= lo && y <= hi).map(([y, x]) => ({ x: (x / 100) * width, y: (y / 100) * height }))
  return from > to ? points.reverse() : points
}

/** The point a share (0 … 1) of the way along a polyline. */
function pointAlong(points: { x: number; y: number }[], share: number): { x: number; y: number } {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y))
  let left = share * lengths.reduce((a, b) => a + b, 0)
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) {
      const k = lengths[i] ? left / lengths[i] : 0
      return { x: points[i].x + (points[i + 1].x - points[i].x) * k, y: points[i].y + (points[i + 1].y - points[i].y) * k }
    }
    left -= lengths[i]
  }
  return points[points.length - 1]
}

export function mapScreen(levels: readonly LevelSpec[], p: Progress2, actions: MapActions): HTMLElement {
  const root = el('div', 'screen map-screen')
  const head = el('div', 'map-head')
  const back = el('button', 'round-button')
  back.type = 'button'
  back.setAttribute('aria-label', t('back'))
  back.append(icon('exit'))
  back.addEventListener('click', actions.back)
  back.dataset.testid = 'map-back'
  const title = el('div', 'map-title')
  title.append(el('h2', '', t('chapter1')))
  const stats = el('div', 'map-stats')
  const starChip = el('span', 'chip')
  starChip.append(icon('star', 'icon on-gold'), el('span', '', `${totalStars(p)} / ${levels.length * 3}`))
  starChip.dataset.testid = 'map-stars'
  const coinChip = el('span', 'chip')
  coinChip.append(icon('coin'), el('span', '', `${p.coins}`))
  const rank = rankOf(p.xp)
  const rankChip = el('span', 'chip')
  rankChip.append(icon('rank'), el('span', '', `${t(`rank.${rankTitle(rank)}` as TextKey)} ${rank}`))
  stats.append(starChip, coinChip, rankChip)
  title.append(stats)
  head.append(back, title)

  const scroller = el('div', 'map-scroll')
  const trail = el('div', 'map-trail')
  // Petr's painted valley (public/map/valley.webp) stacked in segments up the trail. look2: no hard seams.
  // Every copy but the top one leaves out the painting's sky, so two copies meet meadow on meadow; the upper
  // copy fades in over a wide soft band; every other copy is mirrored, and each is shifted sideways (and
  // drawn a little wider, so no edge shows) until its dirt path meets the path of the copy below in the band.
  const width = Math.min(420, innerWidth)
  const imageH = width * MAP_ASPECT
  // Five days to a picture.
  const perSegment = 5
  const segments = Math.ceil(levels.length / perSegment)
  const wide = 1 + MAP_SHIFT * 2
  const skyOf = (k: number) => (k === segments - 1 ? 0 : MAP_SKY)
  /** Screen x (px) of the painted path at image row `row` (0 … 1) in segment k. */
  const pathX = (k: number, row: number, shift: number) => {
    const x = (pathXAt(row) / 100) * width * wide - (width * wide - width) / 2 + shift
    return k % 2 ? width - x : x
  }
  const shifts: number[] = [0]
  const tops: number[] = []
  let floor = 0
  for (let k = 0; k < segments; k++) {
    const visible = (1 - skyOf(k)) * imageH
    // The copy's bottom reaches MAP_BLEND of an image down into the copy below.
    const top = k === 0 ? 0 : tops[k - 1] - visible + MAP_BLEND * imageH
    tops.push(top)
    if (k > 0) {
      const below = pathX(k - 1, skyOf(k - 1) + MAP_BLEND / 2, shifts[k - 1])
      const own = pathX(k, 1 - MAP_BLEND / 2, 0)
      // Shifting the art moves the mirrored copy's path the other way.
      const want = (k % 2 ? own - below : below - own)
      shifts.push(Math.max(-MAP_SHIFT * width, Math.min(MAP_SHIFT * width, want)))
    }
    floor = Math.min(floor, top)
  }
  const height = (1 - skyOf(0)) * imageH - floor
  trail.style.height = `${height}px`
  const yOfTop = (k: number) => tops[k] - floor
  for (let k = 0; k < segments; k++) {
    const sky = skyOf(k)
    const art = el('div', `map-art${k ? ' faded' : ''}${k % 2 ? ' mirrored' : ''}`)
    art.style.top = `${yOfTop(k)}px`
    art.style.height = `${(1 - sky) * imageH}px`
    art.style.backgroundImage = `url(${import.meta.env.BASE_URL}map/valley.webp)`
    art.style.backgroundSize = `${width * wide}px ${imageH}px`
    art.style.backgroundPosition = `${-(width * wide - width) / 2 + shifts[k]}px ${-sky * imageH}px`
    if (k) art.style.setProperty('--blend', `${MAP_BLEND * imageH}px`)
    trail.append(art)
  }
  // Peg spots: evenly along the path by its length on screen, the lower segment from its foot to below the
  // blend, the upper ones from above the blend to near the mountains.
  const spots: { x: number; y: number }[] = []
  for (let k = 0; k < segments; k++) {
    const count = Math.min(perSegment, levels.length - k * perSegment)
    const sky = skyOf(k)
    const along = pathPoints(k === 0 ? 0.9 : 1 - MAP_BLEND - 0.02, k === segments - 1 ? 0.12 : sky + MAP_BLEND / 2 + 0.03, width, imageH)
    for (let i = 0; i < count; i++) {
      const at = pointAlong(along, (i + 0.5) / perSegment)
      let x = at.x * wide - (width * wide - width) / 2 + shifts[k]
      if (k % 2) x = width - x
      spots.push({ x: (x / width) * 100, y: yOfTop(k) + at.y - sky * imageH })
    }
  }
  const xOf = (i: number) => spots[i].x
  const yOf = (i: number) => spots[i].y
  const rows = levels.length
  // The salaš at the start of the trail.
  const hut = el('button', 'map-salas')
  hut.type = 'button'
  hut.append(icon('hut'), el('span', '', t('salas')))
  hut.addEventListener('click', actions.salas)
  hut.dataset.testid = 'map-salas'
  hut.style.top = `${height - 64}px`
  hut.style.left = '22%'
  trail.append(hut)
  const next = levels.findIndex((l) => starsOf(p, l.id) === 0)
  levels.forEach((level, i) => {
    const open = isOpen(p, level.id)
    const stars = starsOf(p, level.id)
    const peg = el('button', `peg${open ? '' : ' locked'}${level.fair ? ' fair' : ''}${level.finale ? ' finale' : ''}${i === next ? ' current' : ''}${stars ? ' won' : ''}`)
    peg.type = 'button'
    peg.dataset.testid = `peg-${level.id}`
    peg.style.left = `${xOf(i)}%`
    peg.style.top = `${yOf(i)}px`
    peg.setAttribute('aria-label', `${t('levelN', { n: level.id })}${level.fair ? `, ${t('fair')}` : ''}${level.finale ? `, ${t('finale')}` : ''}: ${goalText(level)}${open ? '' : ' (locked)'}`)
    const face = el('span', 'peg-face')
    face.append(el('span', 'peg-num', `${level.id}`))
    peg.append(face)
    if (stars || open) peg.append(starsRow(stars, 'peg-stars'))
    const badge = el('span', 'peg-goal')
    badge.append(icon(GOAL_ICON[level.goal.type]))
    peg.append(badge)
    if (level.fair) peg.append(icon('flag', 'icon peg-flag'))
    if (level.finale) peg.append(icon('bell', 'icon peg-flag'))
    if (level.unlock.length && !stars) {
      const gift = icon('gift', 'icon peg-gift')
      peg.append(gift)
    }
    // The next few days show what weather or trouble they bring.
    if (i >= next && i < next + 3 && level.event !== 'none') peg.append(icon(EVENT_ICON[level.event], 'icon peg-event'))
    if (open) peg.addEventListener('click', () => actions.open(level.id))
    else peg.disabled = true
    trail.append(peg)
  })
  scroller.append(trail)
  root.append(head, scroller)
  // Scroll the current peg into view once on screen.
  requestAnimationFrame(() => {
    const at = yOf(Math.max(0, next < 0 ? rows - 1 : next))
    scroller.scrollTop = Math.max(0, at - scroller.clientHeight * 0.6)
    report()
  })
  const report = () => actions.scroll?.(1 - scroller.scrollTop / Math.max(1, scroller.scrollHeight - scroller.clientHeight))
  scroller.addEventListener('scroll', report, { passive: true })
  return root
}

// ---------------------------------------------------------------- day card

export function dayCard(level: LevelSpec, p: Progress2, start: () => void, map: () => void): HTMLElement {
  const root = el('div', 'screen dim')
  const panel = el('div', 'panel day-card')
  panel.dataset.testid = 'day-card'
  const head = el('div', 'card-head')
  head.append(el('h2', '', t('levelN', { n: level.id })))
  if (level.fair || level.finale) {
    const tag = el('span', 'tag')
    tag.append(icon(level.fair ? 'flag' : 'bell'), el('span', '', t(level.fair ? 'fair' : 'finale')))
    head.append(tag)
  }
  panel.append(head)
  const goal = el('div', 'goal-big')
  goal.dataset.testid = 'card-goal'
  const badge = el('div', 'goal-badge')
  badge.append(goalIcon(level.goal.type), el('span', 'goal-num', goalNumber(level)))
  goal.append(badge, el('p', 'goal-text', goalText(level)))
  panel.append(goal, el('p', 'note goal-hint', t(`goalHint.${level.goal.type}` as TextKey)))
  const facts = el('div', 'facts')
  const flock = el('span', 'fact')
  flock.append(icon('sheep'), el('span', '', `${level.sheep}`))
  const wolves = el('span', 'fact')
  wolves.setAttribute('aria-label', `${t('wolves')}: ${level.wolfTimes.length}`)
  for (let i = 0; i < level.wolfTimes.length; i++) wolves.append(icon('wolfHead'))
  facts.append(flock)
  if (level.wolfTimes.length) facts.append(wolves)
  if (level.event !== 'none') {
    const ev = el('span', 'fact event')
    ev.dataset.testid = 'card-event'
    ev.append(icon(EVENT_ICON[level.event]), el('span', '', t(`event.${level.event}` as TextKey)))
    facts.append(ev)
  }
  panel.append(facts)
  if (level.event !== 'none') panel.append(el('p', 'note', t(`eventHint.${level.event}` as TextKey)))
  const rules = el('ol', 'star-rules')
  const rule = (n: number, text: string) => {
    const li = el('li')
    li.append(starsRow(n, 'mini-stars'), el('span', '', text))
    rules.append(li)
  }
  rule(1, t('starGoal'))
  if (level.herd) {
    rule(2, t('starHerdLost'))
    rule(3, t('starHerdPar', { n: level.herd.par }))
  } else {
    rule(2, t('starHome'))
    rule(3, t('starBonus', { n: level.bonusWool }))
  }
  panel.append(rules)
  const best = starsOf(p, level.id)
  if (best) {
    const b = el('div', 'best')
    b.append(el('span', '', t('best')), starsRow(best, 'mini-stars'))
    panel.append(b)
  }
  if (level.unlock.length) {
    const gift = el('div', 'gift-row')
    gift.append(icon('gift'), el('span', '', `${t('reward')}:`))
    for (const u of level.unlock) {
      const item = el('span', 'gift-item')
      item.append(unlockIcon(u), el('span', '', unlockName(u)))
      gift.append(item)
    }
    panel.append(gift)
  }
  const row = el('div', 'row')
  row.style.marginTop = 'var(--space-4)'
  const mapButton = button(t('toMap'), 'map', 'quiet', map, 'card-map')
  mapButton.style.minWidth = '0'
  row.append(mapButton, button(t('start'), 'play', 'primary', start, 'start-level'))
  panel.append(row)
  root.append(panel)
  return root
}

// ---------------------------------------------------------------- results

export interface LevelResultActions {
  again: () => void
  next: (() => void) | null
  salas: () => void
  map: () => void
}

export function levelResults(level: LevelSpec, result: DayResult, payout: Payout, p: Progress2, buyable: boolean, actions: LevelResultActions, onCount: (i: number) => void): HTMLElement {
  const root = el('div', 'screen dim')
  const panel = el('div', 'panel results')
  panel.dataset.testid = 'results'
  const head = el('div', 'card-head')
  head.append(el('h2', '', result.goalMet ? t('goalMet') : t('goalMissed')))
  panel.append(head)
  const stars = starsRow(0)
  stars.dataset.testid = 'result-stars'
  stars.dataset.stars = `${result.stars}`
  panel.append(stars)
  // The goal line: icon, what was reached, a tick or a cross.
  const goal = el('div', `goal-line${result.goalMet ? ' met' : ''}`)
  goal.append(goalIcon(level.goal.type), el('span', '', goalReached(level, result)), icon(result.goalMet ? 'check' : 'exit'))
  panel.append(goal)
  // The flock counted in.
  const flock = el('div', 'flock-row')
  flock.setAttribute('aria-label', `${t('home')}: ${result.home} / ${result.total}`)
  const icons: HTMLElement[] = []
  for (let i = 0; i < result.total; i++) {
    const s = icon(i < result.home ? 'sheep' : 'sheepLost')
    icons.push(s)
    flock.append(s)
  }
  const home = el('span', 'big-stat small')
  home.dataset.testid = 'home-count'
  home.append(icon('sheep'), el('span', '', `${result.home}`))
  panel.append(home, flock)
  // Coins: wool, cheese, herbs, minus the neighbour's cabbage.
  const pay = el('div', 'payout')
  const line = (iconName: IconName, label: string, value: string, minus = false) => {
    const r = el('div', `pay-line${minus ? ' minus' : ''}`)
    r.append(iconName === 'wool' ? artIcon('wool') : icon(iconName), el('span', 'pay-label', label), el('span', 'pay-value', value))
    pay.append(r)
  }
  line('wool', `${Math.round(result.wool * 10) / 10}`, `+${payout.wool}`)
  if (result.cheese || level.goal.type === 'cheese') line('cheese', `${result.cheese}`, `+${payout.cheese}`)
  if (result.herbs) line('herb', `${result.herbs}`, `+${payout.herbs}`)
  if (payout.cabbage) line('cabbage', t('cabbage'), `−${payout.cabbage}`, true)
  if (payout.stars) line('star', `+${payout.newStars}`, `+${payout.stars}`)
  // The purse at the top of the card: coins fly into it from the total once it has counted up.
  const purse = el('span', 'chip purse')
  const purseValue = el('span', '', `${p.coins - payout.coins}`)
  purse.append(icon('coin'), purseValue)
  purse.setAttribute('aria-hidden', 'true')
  panel.append(purse)
  const total = el('div', 'pay-total')
  const coins = el('span', '', '0')
  coins.dataset.testid = 'earned'
  total.append(icon('coin'), coins)
  pay.append(total)
  panel.append(pay)
  // Rank: one bar (stars above, coins as a counter: no three bars at once).
  const r = payout.rankAfter
  const from = xpForRank(r)
  const to = xpForRank(r + 1)
  const bar = el('div', 'xp')
  bar.append(icon('rank'), el('span', 'xp-title', `${t(`rank.${rankTitle(r)}` as TextKey)} ${r}`))
  const track = el('div', 'xp-track')
  const fill = el('div', 'xp-fill')
  fill.style.width = `${Math.round(((p.xp - from) / Math.max(1, to - from)) * 100)}%`
  track.append(fill)
  bar.append(track, el('span', 'xp-plus', `+${payout.xp}`))
  if (payout.rankAfter > payout.rankBefore) bar.append(el('span', 'tag gold', t('rankUp')))
  panel.append(bar)
  if (payout.lambsBorn + payout.lambsFound > 0) panel.append(el('p', 'note', t('lambsJoined', { n: payout.lambsBorn + payout.lambsFound })))
  if (payout.unlocked.length) {
    const gift = el('div', 'gift-row new')
    gift.dataset.testid = 'unlocked'
    gift.append(icon('gift'), el('span', '', `${t('newAtSalas')}:`))
    for (const u of payout.unlocked) {
      const item = el('span', 'gift-item')
      item.append(unlockIcon(u), el('span', '', unlockName(u)))
      gift.append(item)
    }
    panel.append(gift)
  }
  // What the next star needs (the critic: "Znovu" says what is missing).
  if (result.goalMet && result.stars < 3) panel.append(el('p', 'note next-star', result.stars < 2 ? t('nextStar2') : t('nextStar3', { n: level.bonusWool })))
  if (level.finale && result.goalMet) panel.append(el('p', 'note', t('chapterDone')))
  const row = el('div', 'row')
  row.style.marginTop = 'var(--space-4)'
  const again = button(t('again'), 'restart', 'quiet', actions.again, 'again')
  const salas = button(t('salas'), 'hut', buyable ? 'primary' : 'quiet', actions.salas, 'shop')
  for (const b of [again, salas]) b.style.minWidth = '0'
  row.append(again, salas)
  if (actions.next) row.append(button(t('nextDay'), 'sun', buyable ? '' : 'primary', actions.next, 'next-day'))
  else row.append(button(t('toMap'), 'map', '', actions.map, 'to-map'))
  panel.append(row)
  root.append(panel)

  // Count the flock in, then the stars, then the coins.
  let i = 0
  const countIn = () => {
    if (!root.isConnected && i > 0) return
    if (i < icons.length) {
      icons[i].classList.add('in')
      if (i < result.home) onCount(i)
      i++
      setTimeout(countIn, Math.max(25, 800 / icons.length))
      return
    }
    ;[...stars.children].forEach((s, k) =>
      setTimeout(() => {
        if (k >= result.stars) return
        s.classList.add('on', 'pop')
        burst(s as HTMLElement)
      }, 260 * k),
    )
    const steps = 18
    let k = 0
    const tick = () => {
      k++
      coins.textContent = `${Math.round((payout.coins * k) / steps)}`
      if (k < steps && root.isConnected) setTimeout(tick, 40)
      else if (root.isConnected) flyCoins(total, purse, purseValue, p.coins - payout.coins, payout.coins)
    }
    tick()
  }
  setTimeout(countIn, 250)
  return root
}

const calm = () => document.documentElement.classList.contains('reduce-motion')

/** A ring of gold sparks round a star that just popped in. */
function burst(star: HTMLElement): void {
  if (calm()) return
  const box = star.getBoundingClientRect()
  const panel = star.closest('.panel') as HTMLElement | null
  if (!panel) return
  const origin = panel.getBoundingClientRect()
  for (let i = 0; i < 8; i++) {
    const spark = el('span', 'star-burst')
    const a = (i / 8) * Math.PI * 2
    spark.style.left = `${box.left - origin.left + panel.scrollLeft + box.width / 2}px`
    spark.style.top = `${box.top - origin.top + panel.scrollTop + box.height / 2}px`
    panel.append(spark)
    spark
      .animate([{ transform: 'translate(0, 0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * 46}px, ${Math.sin(a) * 46}px) scale(0.2)`, opacity: 0 }], { duration: 520, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' })
      .finished.then(() => spark.remove(), () => spark.remove())
  }
}

/** Coins fly from the day's total into the purse, which counts up as each lands. */
function flyCoins(from: HTMLElement, to: HTMLElement, value: HTMLElement, before: number, amount: number): void {
  if (amount <= 0) return
  const done = () => {
    value.textContent = `${before + amount}`
    to.classList.remove('bump')
    void to.offsetWidth
    to.classList.add('bump')
  }
  if (calm()) return done()
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const n = Math.min(10, Math.max(3, Math.round(amount / 25)))
  for (let i = 0; i < n; i++) {
    const coin = icon('coin', 'icon fly-coin')
    const x0 = a.left + a.width * (0.3 + 0.4 * ((i * 37) % 10) / 10)
    const y0 = a.top + a.height / 2
    const x1 = b.left + 18
    const y1 = b.top + b.height / 2
    coin.style.left = `${x0}px`
    coin.style.top = `${y0}px`
    document.body.append(coin)
    const lift = -60 - ((i * 23) % 40)
    coin
      .animate(
        [
          { transform: 'translate(0, 0) scale(0.6)', opacity: 0 },
          { transform: `translate(${(x1 - x0) * 0.35}px, ${lift}px) scale(1.15)`, opacity: 1, offset: 0.35 },
          { transform: `translate(${x1 - x0}px, ${y1 - y0}px) scale(0.8)`, opacity: 1 },
        ],
        { duration: 720, delay: i * 70, easing: 'cubic-bezier(0.5, 0, 0.6, 1)', fill: 'backwards' },
      )
      .finished.then(
        () => {
          coin.remove()
          value.textContent = `${before + Math.round((amount * (i + 1)) / n)}`
          to.classList.remove('bump')
          void to.offsetWidth
          to.classList.add('bump')
          if (i === n - 1) done()
        },
        () => coin.remove(),
      )
  }
}

/** A short parchment toast at the top of the screen (a building put up, a look bought, a new rank). */
export function toast(iconName: IconName | HTMLElement, title: string, sub = '', gold = false): void {
  let layer = document.querySelector<HTMLElement>('.toast-layer')
  if (!layer) {
    layer = el('div', 'toast-layer')
    document.body.append(layer)
  }
  const node = el('div', `toast${gold ? ' gold' : ''}`)
  node.setAttribute('role', 'status')
  node.dataset.testid = 'toast'
  const text = el('span', '', title)
  if (sub) text.append(el('span', 'toast-sub', sub))
  node.append(typeof iconName === 'string' ? icon(iconName) : iconName, text)
  layer.replaceChildren(node)
  setTimeout(() => node.remove(), 3000)
}


function goalReached(level: LevelSpec, r: DayResult): string {
  switch (level.goal.type) {
    case 'wool':
      return `${Math.round(r.wool * 10) / 10} / ${level.goal.target}`
    case 'home':
      return `${r.home} / ${r.total}`
    case 'lambs':
      return `${r.lambsHome} / ${level.goal.target}`
    case 'fog':
      return `${r.home} / ${level.goal.target}`
    case 'ram':
      return r.ramHome ? `${Math.round(Math.min(r.ramWool, 1.6) * 100)} % / ${Math.round(RAM_FLEECE * 100)} %` : '0 %'
    case 'cheese':
      return `${r.cheese} / ${level.goal.target}`
    case 'herbs':
      return `${r.herbs} / ${level.goal.target}`
    case 'herd':
      return `${r.home} / ${r.total}`
  }
}

// ---------------------------------------------------------------- salaš

export interface SalasActions {
  buy: (o: Offer) => void
  wear: (id: CosmeticId) => void
  back: () => void
}

function effectText(id: BuildingId, tier: number): string {
  switch (id) {
    case 'shed':
      return t('effect.shed', { v: SHED_PRICE[tier] })
    case 'pens':
      return t('effect.pens', { v: PEN_CAPACITY[tier], l: PEN_LAMBS[tier] })
    case 'dairy':
      return t('effect.dairy', { v: MILK_PER_CHEESE[tier] })
    default:
      return t(`effect.${id}${tier}` as TextKey)
  }
}

/** The salaš sheet: the valley stays visible above it, the buildings grow by the pen as they are bought. */
export function salasScreen(levels: readonly LevelSpec[], p: Progress2, actions: SalasActions): HTMLElement {
  const root = el('div', 'screen salas-screen')
  // look2: the owner's painted salaš above the sheet (the valley is not drawn under it on a phone).
  const backdrop = el('div', 'salas-art')
  backdrop.style.backgroundImage = `url(${artUrl('salas.webp')})`
  root.append(backdrop)
  const panel = el('div', 'panel sheet salas')
  panel.dataset.testid = 'shop'
  const head = el('div', 'salas-head')
  const wallet = el('span', 'chip')
  wallet.append(icon('coin'), el('span', '', `${p.coins}`))
  wallet.dataset.testid = 'wallet'
  const rank = rankOf(p.xp)
  const rankChip = el('span', 'chip')
  rankChip.append(icon('rank'), el('span', '', `${t(`rank.${rankTitle(rank)}` as TextKey)} ${rank}`))
  const flock = el('span', 'chip')
  flock.setAttribute('aria-label', t('ownFlock'))
  flock.append(icon('sheep'), el('span', '', `${p.flock} / ${PEN_CAPACITY[Math.min(3, p.buildings.pens)]}`))
  head.append(el('h2', '', t('salas')), wallet, rankChip, flock)
  panel.append(head)
  const list = el('div', 'cards')
  const winDay = (u: string) => levels.find((l) => l.unlock.includes(u as UnlockId))?.id ?? 0
  for (const o of offers(p, levels)) {
    if (o.kind !== 'building') continue
    const card = el('div', `card building${o.state === 'buy' ? ' can' : ''}`)
    card.dataset.testid = `building-${o.id}`
    const owned = p.buildings[o.id]
    const max = o.state === 'owned'
    const text = el('div')
    const name = el('h3')
    name.append(el('span', '', t(`building.${o.id}` as TextKey)))
    const pips = el('span', 'pips')
    const tiers = o.id === 'bridge' ? 1 : 3
    for (let k = 0; k < tiers; k++) pips.append(el('span', `pip${k < owned ? ' on' : ''}`))
    name.append(pips)
    text.append(name, el('p', '', max ? effectText(o.id, owned) : effectText(o.id, o.tier)))
    let action: HTMLElement
    if (max) {
      action = el('span', 'owned')
      action.setAttribute('aria-label', t('maxed'))
      action.append(icon('check'))
    } else if (o.state === 'locked-level' || o.state === 'locked-rank') {
      action = el('span', 'lock')
      action.append(icon('lock'), el('span', '', o.state === 'locked-rank' ? t('needsRank', { n: o.rank }) : t('needsDay', { n: winDay(`${o.id}${o.tier}`) })))
    } else {
      const b = el('button', 'button primary')
      b.type = 'button'
      b.append(icon('coin'), el('span', '', `${o.price}`))
      b.setAttribute('aria-label', `${t('buy')} ${t(`building.${o.id}` as TextKey)} ${o.tier}, ${o.price}`)
      b.disabled = o.state !== 'buy'
      b.dataset.testid = `buy-${o.id}`
      b.addEventListener('click', () => actions.buy(o))
      action = b
    }
    card.append(buildingIcon(o.id), text, action)
    list.append(card)
  }
  panel.append(list)
  const looks = el('div', 'looks')
  looks.append(el('h3', '', t('looks')))
  const grid = el('div', 'look-grid')
  for (const o of offers(p, levels)) {
    if (o.kind !== 'cosmetic') continue
    const tile = el('button', `look${o.state === 'owned' ? ' owned' : ''}${p.hat === o.id || p.cloak === o.id ? ' on' : ''}`)
    tile.type = 'button'
    tile.dataset.testid = `look-${o.id}`
    const i = cosmeticIcon(o.id)
    if (!COSMETIC_ART[o.id]) i.classList.add('tinted')
    tile.append(i, el('span', 'look-name', t(`cosmetic.${o.id}` as TextKey)))
    if (o.state === 'owned') tile.append(el('span', 'look-state', p.hat === o.id || p.cloak === o.id || o.id === 'bellGold' ? t('wearing') : t('wear')))
    else if (o.state === 'locked-level') {
      const lock = el('span', 'look-state')
      lock.append(icon('lock', 'icon tiny'), el('span', '', `${winDay(o.id)}`))
      tile.append(lock)
    } else {
      const price = el('span', 'look-state')
      price.append(icon('coin', 'icon tiny'), el('span', '', `${o.price}`))
      tile.append(price)
    }
    tile.disabled = o.state === 'locked-level' || o.state === 'poor'
    tile.addEventListener('click', () => (o.state === 'owned' ? actions.wear(o.id) : actions.buy(o)))
    grid.append(tile)
  }
  looks.append(grid)
  panel.append(looks, button(t('back'), 'map', '', actions.back, 'back'))
  root.append(panel)
  return root
}
