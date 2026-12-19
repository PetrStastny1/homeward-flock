import { UPGRADES, WOOL_PRICE, type UpgradeId } from '../game/logic/config.ts'
import type { DayResult } from '../game/logic/day.ts'
import { canBuy, lambsAfter, priceOf, type Progress } from '../game/logic/economy.ts'
import { currentLocale, t, type TextKey } from '../i18n/i18n.ts'
import { icon, type IconName } from './icons.ts'

/** Accessible DOM screens over the 3D valley. Every screen is readable from its icons alone; text supports them. */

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
  b.append(el('span', '', label))
  b.addEventListener('click', onClick)
  if (testId) b.dataset.testid = testId
  return b
}

function roundButton(label: string, iconName: IconName, onClick: () => void, testId?: string): HTMLButtonElement {
  const b = el('button', 'round-button')
  b.type = 'button'
  b.setAttribute('aria-label', label)
  b.title = label
  b.append(icon(iconName))
  b.addEventListener('click', onClick)
  if (testId) b.dataset.testid = testId
  return b
}

export interface TitleActions {
  play: () => void
  newGame: () => void
  toggleSound: () => void
  toggleLanguage: () => void
}

export function titleScreen(progress: Progress, sound: boolean, actions: TitleActions): HTMLElement {
  const root = el('div', 'screen title')
  const head = el('div')
  head.append(el('h1', 'logo', t('title')), el('p', 'tagline', t('tagline')))
  const play = button(progress.day > 1 ? t('continueDay', { day: progress.day }) : t('play'), 'play', 'primary', actions.play, 'play')
  const row = el('div', 'row')
  row.append(roundButton(t('sound'), sound ? 'soundOn' : 'soundOff', actions.toggleSound, 'sound'))
  const lang = el('button', 'round-button')
  lang.type = 'button'
  lang.setAttribute('aria-label', t('language'))
  lang.textContent = currentLocale() === 'cs' ? 'CZ' : 'EN'
  lang.style.fontWeight = '900'
  lang.addEventListener('click', actions.toggleLanguage)
  lang.dataset.testid = 'language'
  row.append(lang)
  if (progress.day > 1) row.append(roundButton(t('newGame'), 'restart', actions.newGame, 'new-game'))
  const bottom = el('div', 'title-actions')
  bottom.append(play, row)
  root.append(head, bottom)
  return root
}

export function dayIntro(day: number, sheep: number, lambs: number, wolves: number): HTMLElement {
  const root = el('div', 'screen')
  root.style.pointerEvents = 'none'
  const box = el('div', 'intro')
  box.append(el('h2', '', t('day', { day })))
  const row = el('div', 'row')
  const flock = el('span', 'row')
  flock.append(icon('sheep'), el('span', '', `${sheep}`))
  row.append(flock)
  if (lambs > 0) row.append(el('span', '', t('lambs', { n: lambs })))
  const wolfRow = el('span', 'row')
  wolfRow.setAttribute('aria-label', t('wolves'))
  for (let i = 0; i < wolves; i++) wolfRow.append(icon('wolfHead'))
  row.append(wolfRow)
  box.append(row)
  root.append(box)
  return root
}

export interface ResultActions {
  next: () => void
  shop: () => void
}

export function resultScreen(result: DayResult, earned: number, progress: Progress, day: number, shears: boolean, actions: ResultActions, onCount: (i: number) => void): HTMLElement {
  const root = el('div', 'screen dim')
  const panel = el('div', 'panel')
  panel.dataset.testid = 'results'
  panel.append(el('h2', '', result.allHome ? t('allHome') : t('day', { day })))
  const lost = result.total - result.home
  const flock = el('div', 'flock-row')
  flock.setAttribute('aria-label', `${t('home')}: ${result.home} / ${result.total}`)
  const icons: HTMLElement[] = []
  for (let i = 0; i < result.total; i++) {
    const s = icon(i < result.home ? 'sheep' : 'sheepLost')
    icons.push(s)
    flock.append(s)
  }
  const stats = el('div', 'row')
  const home = el('span', 'big-stat')
  home.dataset.testid = 'home-count'
  home.append(icon('sheep'), el('span', '', `${result.home}`))
  stats.append(home)
  if (lost > 0) {
    const gone = el('span', 'big-stat muted')
    gone.append(icon('sheepLost'), el('span', '', `${lost}`))
    stats.append(gone)
  }
  const stars = el('div', 'stars')
  stars.setAttribute('aria-label', `${result.stars} / 3`)
  for (let i = 0; i < 3; i++) stars.append(icon('star', `icon${i < result.stars ? ' on' : ''}`))
  const trade = el('div', 'trade')
  const coins = el('span', '', '0')
  coins.dataset.testid = 'earned'
  trade.append(icon('wool'), el('span', '', `${Math.round(result.wool * 10) / 10}`), el('span', '', `× ${shears ? Math.round(WOOL_PRICE * 1.3 * 10) / 10 : WOOL_PRICE}`), icon('arrow', 'icon arrow'), icon('coin'), coins)
  panel.append(stats, flock, stars, trade)
  if (lost > 0) panel.append(el('p', 'note', `${t('lost')}: ${lost}. ${t('comeBack')}`))
  const lambs = lambsAfter(day)
  if (lambs > 0) panel.append(el('p', 'note', t('lambs', { n: lambs })))
  const row = el('div', 'row')
  row.style.marginTop = 'var(--space-4)'
  const anyAffordable = UPGRADES.some((u) => canBuy(progress, u.id))
  const shop = button(t('upgrades'), 'hut', anyAffordable ? 'primary' : 'quiet', actions.shop, 'shop')
  shop.style.minWidth = '0'
  row.append(shop, button(t('nextDay'), 'sun', '', actions.next, 'next-day'))
  panel.append(row)
  root.append(panel)

  // Count the flock in, then let the fleece become coins.
  let i = 0
  const countIn = () => {
    if (!root.isConnected && i > 0) return
    if (i < icons.length) {
      icons[i].classList.add('in')
      if (i < result.home) onCount(i)
      i++
      setTimeout(countIn, Math.max(25, 900 / icons.length))
      return
    }
    const steps = 18
    let k = 0
    const tick = () => {
      k++
      coins.textContent = `${Math.round((earned * k) / steps)}`
      if (k < steps && root.isConnected) setTimeout(tick, 40)
    }
    tick()
  }
  setTimeout(countIn, 250)
  return root
}

export function shopScreen(progress: Progress, buy: (id: UpgradeId) => void, back: () => void): HTMLElement {
  const root = el('div', 'screen dim')
  const panel = el('div', 'panel')
  panel.dataset.testid = 'shop'
  const head = el('div', 'row')
  head.style.alignItems = 'center'
  const wallet = el('span', 'big-stat')
  wallet.append(icon('coin'), el('span', '', `${progress.coins}`))
  wallet.dataset.testid = 'wallet'
  head.append(icon('hut'), el('h2', '', t('upgrades')), wallet)
  const cards = el('div', 'cards')
  const icons: Record<UpgradeId, IconName> = { shears: 'shears', fence: 'fence', dog2: 'dog' }
  for (const u of UPGRADES) {
    const card = el('div', 'card')
    const text = el('div')
    text.append(el('h3', '', t(`upgrade.${u.id}.name` as TextKey)), el('p', '', t(`upgrade.${u.id}.text` as TextKey)))
    let action: HTMLElement
    if (progress.upgrades.includes(u.id)) {
      action = el('span', 'owned')
      action.setAttribute('aria-label', t('owned'))
      action.append(icon('check'))
    } else {
      const b = el('button', 'button primary')
      b.type = 'button'
      b.style.minWidth = '0'
      b.append(icon('coin'), el('span', '', `${priceOf(u.id)}`))
      b.setAttribute('aria-label', `${t('buy')} ${t(`upgrade.${u.id}.name` as TextKey)}, ${priceOf(u.id)}`)
      b.disabled = !canBuy(progress, u.id)
      b.dataset.testid = `buy-${u.id}`
      b.addEventListener('click', () => buy(u.id))
      action = b
    }
    card.append(icon(icons[u.id]), text, action)
    cards.append(card)
  }
  panel.append(head, cards, button(t('nextDay'), 'sun', '', back, 'back'))
  root.append(panel)
  return root
}

export interface PauseActions {
  resume: () => void
  restart: () => void
  toggleSound: () => void
}

export function pauseScreen(sound: boolean, actions: PauseActions): HTMLElement {
  const root = el('div', 'screen dim')
  const panel = el('div', 'panel')
  panel.dataset.testid = 'pause'
  panel.append(el('h2', '', t('pause')))
  const col = el('div', 'title-actions')
  col.style.marginTop = 'var(--space-5)'
  col.append(button(t('resume'), 'play', 'primary', actions.resume, 'resume'), button(t('restartDay'), 'restart', 'quiet', actions.restart, 'restart'), button(t('sound'), sound ? 'soundOn' : 'soundOff', 'quiet', actions.toggleSound, 'pause-sound'))
  panel.append(col)
  root.append(panel)
  return root
}

export function noWebglScreen(): HTMLElement {
  const root = el('div', 'screen')
  const panel = el('div', 'panel')
  panel.append(el('h2', '', t('title')), el('p', 'note', t('noWebgl')))
  root.append(panel)
  return root
}
