import { UPGRADES, WOOL_PRICE, type UpgradeId } from '../game/logic/config.ts'
import type { DayResult } from '../game/logic/day.ts'
import { canBuy, lambsAfter, priceOf, type Progress } from '../game/logic/economy.ts'
import { t, type TextKey } from '../i18n/i18n.ts'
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

export interface TitleActions {
  /** Absent when there is nothing to continue. */
  continue: (() => void) | null
  newGame: () => void
  settings: () => void
}

/** Title: Continue (when there is a saved game), New game, Settings. */
export function titleScreen(continueDay: number | null, actions: TitleActions): HTMLElement {
  const root = el('div', 'screen title')
  // look2: the owner's painted title picture (shepherd, collie, flock, the cabin ahead); the logo sits in its sky.
  root.style.backgroundImage = `url(${import.meta.env.BASE_URL}art/title.webp)`
  const head = el('div')
  head.append(el('h1', 'logo', t('title')), el('p', 'tagline', t('tagline')))
  const bottom = el('div', 'title-actions menu-stack')
  if (actions.continue && continueDay) bottom.append(button(t('continueDayN', { day: continueDay }), 'play', 'primary', actions.continue, 'continue'))
  bottom.append(button(actions.continue ? t('newGame') : t('play'), actions.continue ? 'restart' : 'play', actions.continue ? 'quiet' : 'primary', actions.newGame, actions.continue ? 'new-game' : 'play'))
  bottom.append(button(t('settings'), 'gear', 'quiet', actions.settings, 'settings'))
  root.append(head, bottom)
  return root
}

/** A yes/no sheet for a step that loses progress. */
export function confirmScreen(title: string, text: string, yes: string, onYes: () => void, onNo: () => void): HTMLElement {
  const root = el('div', 'screen dim')
  const panel = el('div', 'panel')
  panel.dataset.testid = 'confirm'
  panel.append(el('h2', '', title), el('p', 'note', text))
  const col = el('div', 'title-actions menu-stack')
  col.style.marginTop = 'var(--space-5)'
  col.append(button(yes, 'restart', 'primary', onYes, 'confirm-yes'), button(t('cancel'), null, 'quiet', onNo, 'confirm-no'))
  panel.append(col)
  root.append(panel)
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
  settings: () => void
  restart: () => void
  quit: () => void
}

/** The in-day menu: a sheet over the paused valley. */
export function pauseScreen(day: number, actions: PauseActions): HTMLElement {
  const root = el('div', 'screen dim')
  const panel = el('div', 'panel sheet')
  panel.dataset.testid = 'pause'
  panel.append(el('h2', '', t('pause')), el('p', 'note', t('day', { day })))
  const col = el('div', 'title-actions menu-stack')
  col.style.marginTop = 'var(--space-4)'
  col.append(
    button(t('resume'), 'play', 'primary', actions.resume, 'resume'),
    button(t('settings'), 'gear', 'quiet', actions.settings, 'open-settings'),
    button(t('restartDay'), 'restart', 'quiet', actions.restart, 'restart'),
    button(t('quitToTitle'), 'exit', 'quiet', actions.quit, 'quit'),
  )
  panel.append(col)
  root.append(panel)
  return root
}

export interface SettingsView {
  controls: 'joystick' | 'tap'
  sfx: number
  music: number
  zoom: 'near' | 'normal' | 'far'
  reduceMotion: boolean
  autoDefend: boolean
  locale: 'en' | 'cs'
}

function slider(label: string, iconName: IconName, value: number, onChange: (v: number) => void, testId: string): HTMLElement {
  const row = el('label', 'setting')
  const input = el('input', 'slider')
  input.type = 'range'
  input.min = '0'
  input.max = '100'
  input.step = '5'
  input.value = `${Math.round(value * 100)}`
  input.dataset.testid = testId
  input.setAttribute('aria-label', label)
  const paint = () => input.style.setProperty('--fill', `${input.value}%`)
  paint()
  input.addEventListener('input', () => {
    paint()
    onChange(Number(input.value) / 100)
  })
  row.append(icon(iconName), el('span', 'setting-label', label), input)
  return row
}

function segmented<T extends string>(label: string, iconName: IconName, options: readonly { value: T; text: string }[], value: T, onChange: (v: T) => void, testId: string): HTMLElement {
  const row = el('div', 'setting')
  const group = el('div', 'segmented')
  group.setAttribute('role', 'radiogroup')
  group.setAttribute('aria-label', label)
  group.dataset.testid = testId
  for (const o of options) {
    const b = el('button', 'segment', o.text)
    b.type = 'button'
    b.setAttribute('role', 'radio')
    b.setAttribute('aria-checked', `${o.value === value}`)
    b.dataset.value = o.value
    b.addEventListener('click', () => {
      for (const other of group.children) other.setAttribute('aria-checked', `${other === b}`)
      onChange(o.value)
    })
    group.append(b)
  }
  row.append(icon(iconName), el('span', 'setting-label', label), group)
  return row
}

export interface SettingsActions {
  sfx: (v: number) => void
  music: (v: number) => void
  zoom: (v: SettingsView['zoom']) => void
  reduceMotion: (on: boolean) => void
  controls: (c: SettingsView['controls']) => void
  autoDefend: (on: boolean) => void
  locale: (l: SettingsView['locale']) => void
  back: () => void
}

/** Settings: volumes, language, the default camera distance, the wolf assist and reduced motion. Changes apply at once. */
export function settingsScreen(view: SettingsView, actions: SettingsActions): HTMLElement {
  const root = el('div', 'screen dim')
  const panel = el('div', 'panel sheet')
  panel.dataset.testid = 'settings-panel'
  panel.append(el('h2', '', t('settings')))
  const list = el('div', 'settings')
  list.append(
    segmented(t('controls'), 'hand', [{ value: 'joystick', text: t('controlsStick') }, { value: 'tap', text: t('controlsTap') }] as const, view.controls, actions.controls, 'controls'),
    slider(t('sfx'), 'soundOn', view.sfx, actions.sfx, 'sfx'),
    slider(t('music'), 'music', view.music, actions.music, 'music'),
    segmented(t('language'), 'globe', [{ value: 'cs', text: 'Čeština' }, { value: 'en', text: 'English' }] as const, view.locale, actions.locale, 'language'),
    segmented(t('cameraZoom'), 'camera', [{ value: 'near', text: t('zoomNear') }, { value: 'normal', text: t('zoomNormal') }, { value: 'far', text: t('zoomFar') }] as const, view.zoom, actions.zoom, 'zoom'),
    segmented(t('autoDefend'), 'wolfHead', [{ value: 'off', text: t('off') }, { value: 'on', text: t('on') }] as const, view.autoDefend ? 'on' : 'off', (v) => actions.autoDefend(v === 'on'), 'auto-defend'),
    segmented(t('reduceMotion'), 'motion', [{ value: 'off', text: t('off') }, { value: 'on', text: t('on') }] as const, view.reduceMotion ? 'on' : 'off', (v) => actions.reduceMotion(v === 'on'), 'reduce-motion'),
  )
  panel.append(list, button(t('back'), null, '', actions.back, 'settings-back'))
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
