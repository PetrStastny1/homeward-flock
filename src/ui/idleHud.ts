import { t, type TextKey } from '../i18n/i18n.ts'
import { SHEAR_SPOT, currentQuest, offerVisible, waveSize, type IdleEvent, type IdleState, type OfferId, type Quest } from '../game/logic/idle.ts'
import { icon, type IconName } from './icons.ts'

/** What the HUD needs from the pasture: world to screen. */
export interface Projector {
  toScreen(x: number, y: number, width: number, height: number, lift?: number): { x: number; y: number; behind: boolean }
}

const OFFER_ICON: Record<OfferId, IconName> = { sheep: 'sheep', basket: 'basket', wheel: 'yarn', crook: 'target', fence: 'fence', towerW: 'lantern', stall: 'hut', dog: 'dog', towerE: 'lantern', dairy: 'dairy', press: 'cheese', helper: 'hat', bridge: 'bridge' }

/**
 * The salaš HUD: the purse and the basket in the green bar, the pause button, labels over the rings (what it
 * buys, what is left to pay) and over the pads, floating "+21" and short notes, wolf markers at the screen edge,
 * the joystick ring, and the card when the bridge is bought. Every cue is visual (most people play muted).
 */
export class IdleHud {
  readonly pause: HTMLButtonElement
  private readonly root: HTMLElement
  private readonly coinValue: HTMLElement
  private readonly coinChip: HTMLElement
  private readonly basketValue: HTMLElement
  private readonly basketChip: HTMLElement
  private readonly sheepValue: HTMLElement
  private readonly tags = new Map<OfferId, { node: HTMLElement; price: HTMLElement }>()
  private readonly padTags: HTMLElement[] = []
  private readonly layer: HTMLElement
  private readonly wolves: HTMLElement[] = []
  private readonly stickRing: HTMLElement
  private readonly stickKnob: HTMLElement
  private readonly hint: HTMLElement
  private hintFor = 0
  private readonly quest: HTMLElement
  private readonly questIcon: HTMLElement
  private readonly questText: HTMLElement
  private readonly questBar: HTMLElement
  private readonly questReward: HTMLElement
  private readonly waveChip: HTMLElement
  private readonly waveText: HTMLElement
  private readonly banner: HTMLElement
  private shownQuest = ''
  private shownWave = ''
  private shownCoins = -1
  private shownBasket = ''
  private shownSheep = -1
  onEnd: (() => void) | null = null

  constructor(root: HTMLElement, keyboard: boolean) {
    this.root = root
    root.replaceChildren()
    const top = document.createElement('div')
    top.className = 'hud-top'
    const bar = document.createElement('div')
    bar.className = 'hud-bar'
    const chip = (name: IconName, testid: string) => {
      const c = document.createElement('div')
      c.className = 'chip'
      const v = document.createElement('span')
      v.dataset.testid = testid
      c.append(icon(name), v)
      return { c, v }
    }
    const coins = chip('coin', 'idle-coins')
    const basket = chip('basket', 'idle-basket')
    const sheep = chip('sheep', 'idle-sheep')
    this.coinChip = coins.c
    this.coinValue = coins.v
    this.basketChip = basket.c
    this.basketValue = basket.v
    this.sheepValue = sheep.v
    bar.append(icon('ornament', 'icon ornament'), coins.c, basket.c, sheep.c, icon('ornament', 'icon ornament'))
    this.pause = document.createElement('button')
    this.pause.type = 'button'
    this.pause.className = 'round-button'
    this.pause.setAttribute('aria-label', t('menu'))
    this.pause.dataset.testid = 'pause-button'
    this.pause.append(icon('pause'))
    const row = document.createElement('div')
    row.className = 'hud-row'
    const spacer = document.createElement('div')
    const corner = document.createElement('div')
    corner.className = 'corner'
    corner.append(this.pause)
    row.append(spacer, corner)
    // The quest: what to do now, how far, and what it pays.
    this.quest = document.createElement('div')
    this.quest.className = 'idle-quest'
    this.quest.dataset.testid = 'idle-quest'
    this.questIcon = document.createElement('span')
    this.questText = document.createElement('span')
    this.questText.className = 'idle-quest-text'
    const track = document.createElement('div')
    track.className = 'idle-quest-track'
    this.questBar = document.createElement('div')
    this.questBar.className = 'idle-quest-fill'
    track.append(this.questBar)
    this.questReward = document.createElement('span')
    this.questReward.className = 'idle-quest-reward'
    const body = document.createElement('div')
    body.className = 'idle-quest-body'
    body.append(this.questText, track)
    this.quest.append(this.questIcon, body, this.questReward)
    // The wolf clock.
    this.waveChip = document.createElement('div')
    this.waveChip.className = 'idle-wave'
    this.waveChip.dataset.testid = 'idle-wave'
    this.waveText = document.createElement('span')
    this.waveChip.append(icon('wolfHead'), this.waveText)
    this.waveChip.hidden = true
    spacer.append(this.quest, this.waveChip)
    spacer.className = 'idle-left'
    top.append(bar, row)
    this.banner = document.createElement('div')
    this.banner.className = 'idle-banner'
    this.banner.hidden = true
    this.layer = document.createElement('div')
    this.layer.className = 'idle-layer'
    this.stickRing = document.createElement('div')
    this.stickRing.className = 'stick'
    this.stickKnob = document.createElement('div')
    this.stickKnob.className = 'stick-knob'
    this.stickRing.append(this.stickKnob)
    this.hint = document.createElement('div')
    this.hint.className = 'hint'
    this.hint.append(icon('hand'), document.createTextNode(keyboard ? t('idleHintKeys') : t('idleHintTouch')))
    root.append(this.layer, top, this.banner, this.stickRing, this.hint)
  }

  stick(at: { x: number; y: number } | null, knob = { x: 0, y: 0 }): void {
    this.stickRing.classList.toggle('on', !!at)
    if (at) {
      this.stickRing.style.left = `${at.x}px`
      this.stickRing.style.top = `${at.y}px`
      this.stickKnob.style.transform = `translate(${knob.x.toFixed(1)}px, ${knob.y.toFixed(1)}px)`
      this.hint.hidden = true
    }
  }

  private place(node: HTMLElement, at: { x: number; y: number; behind: boolean }, width: number, height: number): boolean {
    const show = !at.behind && at.x > -60 && at.x < width + 60 && at.y > -60 && at.y < height + 60
    node.hidden = !show
    if (show) {
      node.style.left = `${at.x.toFixed(1)}px`
      node.style.top = `${at.y.toFixed(1)}px`
    }
    return show
  }

  update(state: IdleState, view: Projector, width: number, height: number): void {
    // The hint goes once he has walked a bit, or after a few seconds.
    if (!this.hint.hidden) {
      this.hintFor += 1 / 60
      const sh = state.day.shepherd
      if (this.hintFor > 7 || Math.hypot(sh.x - 100, sh.y - 226) > 6) this.hint.hidden = true
    }
    const coins = Math.floor(state.coins)
    if (coins !== this.shownCoins) {
      this.shownCoins = coins
      this.coinValue.textContent = `${coins}`
    }
    const basket = `${state.carry.length}/${state.basket}`
    if (basket !== this.shownBasket) {
      this.shownBasket = basket
      this.basketValue.textContent = basket
      this.basketChip.classList.toggle('full', state.carry.length >= state.basket)
    }
    this.updateQuest(state)
    this.updateWave(state)
    const sheep = state.day.sheep.filter((s) => s.state !== 'gone').length
    if (sheep !== this.shownSheep) {
      this.shownSheep = sheep
      this.sheepValue.textContent = `${sheep}`
    }
    // Ring labels: what it buys and the coins still to pay. Only the near ones and the quest's ring carry a name;
    // far affordable rings show a small coin chip, far rings he cannot pay yet are hidden (a calm field).
    const quest = currentQuest(state)
    const sh = state.day.shepherd
    for (const o of state.offers) {
      let tag = this.tags.get(o.id)
      if (!tag) {
        const node = document.createElement('div')
        node.className = 'idle-tag'
        node.dataset.testid = `ring-${o.id}`
        const name = document.createElement('span')
        name.className = 'idle-tag-name'
        name.textContent = t(`offer.${o.id}` as TextKey)
        const price = document.createElement('span')
        price.className = 'idle-tag-price'
        node.append(icon(OFFER_ICON[o.id]), name, price)
        this.layer.append(node)
        tag = { node, price }
        this.tags.set(o.id, tag)
      }
      if (!offerVisible(state, o)) {
        tag.node.hidden = true
        continue
      }
      const left = Math.ceil(o.prices[o.level] - o.paid)
      const afford = state.coins >= left
      const near = Math.hypot(o.at.x - sh.x, o.at.y - sh.y) < 13 || o.paid > 0 || (quest?.kind === 'buy' && quest.offer === o.id)
      if (!near && !afford) {
        tag.node.hidden = true
        continue
      }
      tag.node.hidden = false
      const priceText = `${left}`
      if (tag.price.textContent !== priceText) tag.price.textContent = priceText
      tag.node.classList.toggle('compact', !near)
      // One bump when it becomes affordable, never a constant pulse.
      if (afford && !tag.node.classList.contains('afford')) {
        tag.node.classList.remove('bumped')
        void tag.node.offsetWidth
        tag.node.classList.add('bumped')
      }
      tag.node.classList.toggle('afford', afford)
      this.place(tag.node, view.toScreen(o.at.x, o.at.y, width, height, 0.4), width, height)
    }
    // Pad badges: what goes in, what comes out, where to sell, where the coins are.
    const pads: { at: { x: number; y: number }; name: IconName; show: boolean; count: number }[] = [
      ...state.stations.flatMap((st) => [
        { at: st.input, name: (st.from === 'wool' ? 'wool' : 'milk') as IconName, show: st.built, count: st.queue },
        { at: st.output, name: (st.to === 'yarn' ? 'yarn' : 'cheese') as IconName, show: st.built, count: st.ready },
      ]),
      { at: state.stall.drop, name: 'hut', show: true, count: state.stall.stock.yarn + state.stall.stock.cheese },
      { at: state.stall.cash, name: 'coin', show: true, count: state.stall.coins },
      { at: SHEAR_SPOT, name: 'shears', show: true, count: 0 },
    ]
    pads.forEach((p, i) => {
      let node = this.padTags[i]
      if (!node) {
        node = document.createElement('div')
        node.className = 'idle-pad'
        node.append(icon(p.name), document.createElement('span'))
        this.layer.append(node)
        this.padTags[i] = node
      }
      if (!p.show) {
        node.hidden = true
        return
      }
      const span = node.lastElementChild as HTMLElement
      const text = p.count > 0 ? `${p.count}` : ''
      if (span.textContent !== text) span.textContent = text
      this.place(node, view.toScreen(p.at.x, p.at.y, width, height, 0), width, height)
    })
    this.updateWolves(state, view, width, height)
  }

  private updateQuest(state: IdleState): void {
    const q = currentQuest(state)
    if (!q) {
      this.quest.hidden = true
      return
    }
    const key = `${state.questIndex}:${q.progress}`
    if (key === this.shownQuest) return
    this.shownQuest = key
    this.quest.hidden = false
    this.questIcon.replaceChildren(icon(questIcon(q)))
    this.questText.textContent = questText(q)
    this.questBar.style.width = `${Math.round((q.progress / q.goal) * 100)}%`
    this.questReward.replaceChildren(...(q.reward ? [icon('coin'), document.createTextNode(`${q.reward}`)] : []))
    this.questReward.hidden = !q.reward
  }

  private updateWave(state: IdleState): void {
    const w = state.wave
    const show = state.questIndex >= 4 || w.n > 0
    this.waveChip.hidden = !show
    if (!show) return
    const wolves = state.day.wolves.filter((x) => x.state === 'warning' || x.state === 'stalking' || x.state === 'herding').length
    const text = w.active ? t('waveNow', { n: wolves }) : t('waveIn', { s: `${Math.max(0, Math.ceil(w.next))}` })
    if (text !== this.shownWave) {
      this.shownWave = text
      this.waveText.textContent = text
      this.waveChip.classList.toggle('on', w.active)
      this.waveChip.classList.toggle('soon', !w.active && w.next <= 10)
    }
  }

  private showBanner(text: string, name: IconName, kind: 'bad' | 'good'): void {
    this.banner.replaceChildren(icon(name), document.createTextNode(text))
    this.banner.className = `idle-banner ${kind}`
    this.banner.hidden = false
    clearTimeout(this.bannerTimer)
    this.bannerTimer = setTimeout(() => (this.banner.hidden = true), 2200)
  }

  private bannerTimer: ReturnType<typeof setTimeout> | undefined = undefined

  private updateWolves(state: IdleState, view: Projector, width: number, height: number): void {
    const active = state.day.wolves.filter((w) => w.state === 'warning' || w.state === 'stalking' || w.state === 'herding')
    while (this.wolves.length < active.length) {
      const m = document.createElement('div')
      m.className = 'marker wolf'
      m.dataset.testid = 'wolf-marker'
      const pointer = document.createElement('div')
      pointer.className = 'pointer'
      pointer.append(icon('arrow'))
      m.append(icon('wolfHead'), pointer)
      this.layer.append(m)
      this.wolves.push(m)
    }
    this.wolves.forEach((m, i) => {
      const w = active[i]
      if (!w) {
        m.hidden = true
        return
      }
      m.hidden = false
      const at = view.toScreen(w.x, w.y, width, height, 1.5)
      const pad = 44
      const top = 120
      let x = at.x
      let y = at.y
      if (at.behind) {
        x = width - x
        y = height
      }
      const inside = !at.behind && x > pad && x < width - pad && y > top && y < height - pad
      m.classList.toggle('grab', w.state === 'herding')
      const full = waveSize(Math.max(0, state.wave.n - 1)).nerve
      const left = Math.max(0, (state.nerve[w.id] ?? full) / full)
      let bar = m.querySelector<HTMLElement>('.idle-nerve > div')
      if (!bar) {
        const track = document.createElement('div')
        track.className = 'idle-nerve'
        bar = document.createElement('div')
        track.append(bar)
        m.append(track)
      }
      bar.style.width = `${Math.round(left * 100)}%`
      const cx = Math.min(width - pad, Math.max(pad, x))
      const cy = Math.min(height - pad, Math.max(top, y))
      m.style.left = `${cx}px`
      m.style.top = `${inside ? cy - 52 : cy}px`
      m.classList.toggle('near', inside)
      const pointer = m.querySelector<HTMLElement>('.pointer')!
      pointer.hidden = inside
      if (!inside) pointer.style.transform = `rotate(${Math.atan2(y - cy, x - cx) + Math.PI / 2}rad)`
    })
  }

  /** Floating notes: coins collected, a full basket, a sheep taken, a purchase. */
  react(state: IdleState, events: IdleEvent[], view: Projector, width: number, height: number): void {
    const sh = state.day.shepherd
    for (const e of events) {
      if (e.type === 'cash') {
        this.float(`+${Math.round(e.amount)}`, 'coin', view.toScreen(e.at.x, e.at.y, width, height, 1.5), 'gold')
        this.coinChip.classList.remove('bump')
        void this.coinChip.offsetWidth
        this.coinChip.classList.add('bump')
      } else if (e.type === 'full') this.float(t('basketFull'), 'basket', view.toScreen(sh.x, sh.y, width, height, 6), 'note')
      else if (e.type === 'sheepLost') this.float(t('sheepTaken'), 'wolfHead', view.toScreen(sh.x, sh.y, width, height, 6), 'bad')
      else if (e.type === 'wolfScared') {
        const w = state.day.wolves[e.wolf]
        if (w) this.float(e.by === 'dog' ? t('dogChased') : t('wolfChased'), e.by === 'dog' ? 'dog' : 'wolfHead', view.toScreen(w.x, w.y, width, height, 3), 'note')
      } else if (e.type === 'bought') {
        const o = state.offers.find((x) => x.id === e.offer)!
        this.float(t(`offer.${e.offer}` as TextKey), OFFER_ICON[e.offer], view.toScreen(o.at.x, o.at.y, width, height, 3), 'gold')
      } else if (e.type === 'questDone') {
        this.float(e.quest.reward ? `${t('questDone')} +${e.quest.reward}` : t('questDone'), 'check', view.toScreen(sh.x, sh.y, width, height, 7), 'gold')
      } else if (e.type === 'waveSoon') this.showBanner(t('waveSoon'), 'wolfHead', 'bad')
      else if (e.type === 'waveStart') this.showBanner(t('waveStart', { n: e.wave }), 'wolfHead', 'bad')
      else if (e.type === 'waveCleared') this.showBanner(t('waveCleared', { n: e.reward }), 'coin', 'good')
      else if (e.type === 'sold') {
        // A small coin pops over the counter for every sale.
        this.float(`+${e.price}`, 'coin', view.toScreen(state.stall.counter.x, state.stall.counter.y, width, height, 3.5), 'small')
      }
    }
  }

  private float(text: string, name: IconName, at: { x: number; y: number; behind: boolean }, kind: 'gold' | 'note' | 'bad' | 'small'): void {
    if (at.behind) return
    const node = document.createElement('div')
    node.className = `idle-float ${kind}`
    node.append(icon(name), document.createTextNode(text))
    node.style.left = `${at.x}px`
    node.style.top = `${at.y}px`
    this.layer.append(node)
    setTimeout(() => node.remove(), 1400)
  }

  /** The end of the prototype: the bridge to the next valley is built. */
  showEnd(state: IdleState): void {
    const card = document.createElement('div')
    card.className = 'idle-end'
    card.dataset.testid = 'idle-end'
    const h = document.createElement('h2')
    h.textContent = t('idleEndTitle')
    const p = document.createElement('p')
    p.textContent = t('idleEndText')
    const stats = document.createElement('div')
    stats.className = 'idle-end-stats'
    const stat = (name: IconName, n: number) => {
      const s = document.createElement('span')
      s.append(icon(name), document.createTextNode(`${n}`))
      return s
    }
    stats.append(stat('yarn', state.sold.yarn), stat('cheese', state.sold.cheese), stat('sheep', state.day.sheep.filter((s) => s.state !== 'gone').length))
    const ok = document.createElement('button')
    ok.type = 'button'
    ok.className = 'button primary'
    ok.dataset.testid = 'idle-end-ok'
    ok.textContent = t('idleEndOk')
    ok.addEventListener('click', () => {
      card.remove()
      this.onEnd?.()
    })
    card.append(h, p, stats, ok)
    this.root.append(card)
  }
}

function questIcon(q: Quest): IconName {
  switch (q.kind) {
    case 'shear':
      return 'shears'
    case 'spin':
      return 'wool'
    case 'pickYarn':
      return 'yarn'
    case 'sell':
    case 'sold':
      return 'hut'
    case 'cash':
      return 'coin'
    case 'wave':
      return 'wolfHead'
    case 'buy':
      return OFFER_ICON[q.offer!]
  }
}

function questText(q: Quest): string {
  const n = `${q.progress}/${q.goal}`
  if (q.kind === 'buy') return t('questBuy', { what: t(`offer.${q.offer}` as TextKey) })
  return t(`quest.${q.kind}` as TextKey, { n })
}
