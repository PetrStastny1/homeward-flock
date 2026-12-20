import { PEN, WOODS, WOOL_CAP } from '../game/logic/config.ts'
import type { DayState } from '../game/logic/day.ts'
import type { Valley } from '../game/logic/valley.ts'
import { t } from '../i18n/i18n.ts'

/**
 * The corner map: the whole valley at a glance. Pasture quality as grass colour (rich alpine meadow gold with
 * flowers), the stream, rocks, the pen; the flock as white dots, the shepherd gold, the dog dark, wolves as red
 * heads (pulsing while they warn), and the camera's view as a frame. A tap enlarges it; on the big map a tap
 * sends the shepherd there.
 */
export class Minimap {
  readonly root: HTMLButtonElement
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private background: HTMLCanvasElement | null = null
  private drawnFor: Valley | null = null
  private frame = 0
  big = false
  /** World point under a tap on the big map. */
  onPick: ((x: number, y: number) => void) | null = null
  /** A tap on a wolf's head (small or big map): the shepherd goes after that wolf. */
  onPickWolf: ((id: number) => void) | null = null
  private state: DayState | null = null

  constructor() {
    this.root = document.createElement('button')
    this.root.type = 'button'
    this.root.className = 'minimap'
    this.root.dataset.testid = 'minimap'
    this.root.setAttribute('aria-label', t('map'))
    this.canvas = document.createElement('canvas')
    this.ctx = this.canvas.getContext('2d')!
    this.root.append(this.canvas)
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.root.addEventListener('click', (e) => {
      e.stopPropagation()
      const wolf = e.detail !== 0 ? this.wolfAt(e.clientX, e.clientY) : null
      if (wolf !== null && this.onPickWolf) {
        // A wolf head under the finger: go after it; the big map closes, the small one stays small.
        this.onPickWolf(wolf)
        if (this.big) {
          this.big = false
          this.root.classList.remove('big')
          this.frame = 0
        }
        return
      }
      if (this.big && this.drawnFor && this.onPick) {
        const box = this.canvas.getBoundingClientRect()
        const x = ((e.clientX - box.left) / box.width) * this.drawnFor.width
        const y = ((e.clientY - box.top) / box.height) * this.drawnFor.length
        if (e.detail !== 0) this.onPick(x, y)
      }
      this.big = !this.big
      this.root.classList.toggle('big', this.big)
      this.frame = 0
    })
  }

  /** The wolf whose head is under a tap at client (x, y), if one is coming or hunting. */
  private wolfAt(clientX: number, clientY: number): number | null {
    const state = this.state
    if (!state) return null
    const box = this.canvas.getBoundingClientRect()
    if (!box.width || !box.height) return null
    // A finger-sized reach, never less than a few metres on the big map.
    const reach = Math.max(18, box.width * 0.04)
    let best: number | null = null
    let bestD = reach
    for (const w of state.wolves) {
      if (w.state !== 'warning' && w.state !== 'stalking' && w.state !== 'herding') continue
      const px = box.left + (w.x / state.valley.width) * box.width
      const py = box.top + (w.y / state.valley.length) * box.height
      const d = Math.hypot(px - clientX, py - clientY)
      if (d < bestD) {
        bestD = d
        best = w.id
      }
    }
    return best
  }

  /** The static layer: grass quality, stream, rocks, pen. Built once per day. */
  private paintBackground(valley: Valley): void {
    const scale = 2
    const bg = document.createElement('canvas')
    bg.width = valley.width * scale
    bg.height = valley.length * scale
    const g = bg.getContext('2d')!
    g.fillStyle = '#3f6a33'
    g.fillRect(0, 0, bg.width, bg.height)
    const tile = valley.width / valley.cols
    for (let r = 0; r < valley.rows; r++) {
      for (let c = 0; c < valley.cols; c++) {
        const q = valley.quality[r * valley.cols + c]
        if (q === 0) continue
        // Pale for thin grass, deep green for good meadows, gold for the alpine one.
        g.fillStyle = q > 1.2 ? '#f0cf45' : q > 0.8 ? '#2f9a3a' : q > 0.5 ? '#4fae3e' : q > 0.28 ? '#86c25a' : '#bcd59a'
        g.fillRect(c * tile * scale, r * tile * scale, tile * scale + 0.5, tile * scale + 0.5)
      }
    }
    // Rich meadows get a ring so they read as places to go; the alpine one gets flowers.
    for (const p of valley.patches) {
      if (p.quality < 0.65) continue
      g.strokeStyle = p.prize ? '#fff3a8' : 'rgba(255,255,255,0.8)'
      g.lineWidth = p.prize ? 4 : 2.5
      g.setLineDash(p.prize ? [] : [4, 4])
      g.beginPath()
      g.arc(p.x * scale, p.y * scale, p.r * scale, 0, Math.PI * 2)
      g.stroke()
      if (p.prize) {
        g.setLineDash([])
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4
          const d = (i / 9) * p.r * 0.8
          g.fillStyle = ['#ff9fb0', '#ffffff', '#c9a2ef'][i % 3]
          g.beginPath()
          g.arc((p.x + Math.cos(a) * d) * scale, (p.y + Math.sin(a) * d) * scale, 2.2, 0, Math.PI * 2)
          g.fill()
        }
      }
    }
    g.setLineDash([])
    // Woodland where the wolves wait: darker sides and top.
    g.fillStyle = 'rgba(30, 60, 30, 0.45)'
    g.fillRect(0, 0, WOODS.x0 * scale, bg.height)
    g.fillRect(WOODS.x1 * scale, 0, bg.width - WOODS.x1 * scale, bg.height)
    for (const tree of valley.trees) {
      g.fillStyle = '#2f5a2c'
      g.beginPath()
      g.arc(tree.x * scale, tree.y * scale, Math.max(1.5, tree.r * scale), 0, Math.PI * 2)
      g.fill()
    }
    g.strokeStyle = '#69b8e0'
    g.lineWidth = 5
    g.lineCap = 'round'
    g.beginPath()
    valley.streamLine.forEach((p, i) => (i ? g.lineTo(p.x * scale, p.y * scale) : g.moveTo(p.x * scale, p.y * scale)))
    g.stroke()
    g.fillStyle = '#b98b55'
    for (const b of valley.bridges) g.fillRect((b.x - 3) * scale, (b.y - 2.5) * scale, 6 * scale, 5 * scale)
    g.fillStyle = '#9a9a92'
    for (const rock of valley.rocks) {
      g.beginPath()
      g.arc(rock.x * scale, rock.y * scale, rock.r * scale, 0, Math.PI * 2)
      g.fill()
    }
    // The pen and its gate.
    g.fillStyle = '#d6c293'
    g.fillRect(PEN.x0 * scale, PEN.y0 * scale, (PEN.x1 - PEN.x0) * scale, (PEN.y1 - PEN.y0) * scale)
    g.strokeStyle = '#6e4a2a'
    g.lineWidth = 3
    g.strokeRect(PEN.x0 * scale, PEN.y0 * scale, (PEN.x1 - PEN.x0) * scale, (PEN.y1 - PEN.y0) * scale)
    g.strokeStyle = '#d6c293'
    g.beginPath()
    g.moveTo(valley.gate.x0 * scale, valley.gate.y * scale)
    g.lineTo(valley.gate.x1 * scale, valley.gate.y * scale)
    g.stroke()
    // The salaš roof.
    g.fillStyle = '#6e4a2a'
    g.beginPath()
    const hx = (PEN.x0 + PEN.x1) / 2
    const hy = PEN.y1 + 7
    g.moveTo((hx - 8) * scale, hy * scale)
    g.lineTo(hx * scale, (hy - 6) * scale)
    g.lineTo((hx + 8) * scale, hy * scale)
    g.closePath()
    g.fill()
    this.background = bg
    this.drawnFor = valley
  }

  /**
   * Redraws the moving layer. `view` is the camera's footprint on the ground (four corners, world metres), so
   * the player sees which part of the valley is on screen. `now` drives the warning pulse.
   */
  update(state: DayState, view: ({ x: number; y: number } | null)[], now: number, reduceMotion: boolean): void {
    this.state = state
    // The small map redraws ten times a second; the big one every frame.
    if (!this.big && this.frame++ % 6 !== 0) return
    const valley = state.valley
    if (this.drawnFor !== valley) this.paintBackground(valley)
    const box = this.root.getBoundingClientRect()
    const dpr = Math.min(2, devicePixelRatio || 1)
    const w = Math.max(1, Math.round(box.width * dpr))
    const h = Math.max(1, Math.round(box.height * dpr))
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    const g = this.ctx
    const sx = w / valley.width
    const sy = h / valley.length
    const unit = Math.max(1, w / 100)
    g.drawImage(this.background!, 0, 0, w, h)

    // The camera's view.
    if (view.every((p) => p)) {
      g.strokeStyle = 'rgba(255, 247, 232, 0.9)'
      g.lineWidth = unit * 1.2
      g.beginPath()
      view.forEach((p, i) => (i ? g.lineTo(p!.x * sx, p!.y * sy) : g.moveTo(p!.x * sx, p!.y * sy)))
      g.closePath()
      g.stroke()
    }
    // v6 home call: the pen pulses gold (and the shepherd's way there is drawn) until the flock is in.
    if (state.home.called && state.flock.out > 0) {
      const k = reduceMotion ? 0.5 : (now * 1.1) % 1
      const px = ((PEN.x0 + PEN.x1) / 2) * sx
      const py = ((PEN.y0 + PEN.y1) / 2) * sy
      const pw = (PEN.x1 - PEN.x0) * sx
      const ph = (PEN.y1 - PEN.y0) * sy
      g.fillStyle = `rgba(255, 210, 60, ${(0.55 - k * 0.35).toFixed(2)})`
      g.fillRect(px - pw / 2, py - ph / 2, pw, ph)
      g.strokeStyle = `rgba(255, 210, 60, ${(1 - k).toFixed(2)})`
      g.lineWidth = unit * 1.6
      const grow = unit * (2 + k * 10)
      g.strokeRect(px - pw / 2 - grow, py - ph / 2 - grow, pw + grow * 2, ph + grow * 2)
    }
    for (const s of state.sheep) {
      if (s.state === 'gone') continue
      // Fleece shows too: a full sheep is a bigger, whiter dot.
      const full = Math.min(1, s.wool / WOOL_CAP)
      g.fillStyle = s.state === 'bolting' ? '#ff8a73' : full >= 1 ? '#ffffff' : '#ece4d4'
      g.strokeStyle = 'rgba(40, 30, 20, 0.6)'
      g.lineWidth = unit * 0.4
      g.beginPath()
      g.arc(s.x * sx, s.y * sy, unit * (1.4 + full * 0.9), 0, Math.PI * 2)
      g.fill()
      g.stroke()
    }
    for (const d of state.dogs) {
      g.fillStyle = '#1e1a1c'
      g.strokeStyle = '#ffffff'
      g.lineWidth = unit * 0.6
      g.beginPath()
      g.arc(d.x * sx, d.y * sy, unit * 2, 0, Math.PI * 2)
      g.fill()
      g.stroke()
    }
    const sh = state.shepherd
    g.fillStyle = '#ffd23c'
    g.strokeStyle = '#5e3b1c'
    g.lineWidth = unit * 1
    g.beginPath()
    g.arc(sh.x * sx, sh.y * sy, unit * 3, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    if (sh.dest) {
      // Gold to where he walks; red to the wolf he runs after.
      const chasing = sh.chase >= 0
      g.strokeStyle = chasing ? '#ff3b2a' : '#ffd23c'
      g.lineWidth = unit * (chasing ? 1.1 : 0.8)
      g.setLineDash([unit * 2, unit * 2])
      g.beginPath()
      g.moveTo(sh.x * sx, sh.y * sy)
      g.lineTo(sh.dest.x * sx, sh.dest.y * sy)
      g.stroke()
      g.setLineDash([])
    }
    for (const wolf of state.wolves) {
      if (wolf.state === 'waiting') continue
      const x = wolf.x * sx
      const y = wolf.y * sy
      const warn = wolf.state === 'warning'
      if (warn || wolf.state === 'stalking' || wolf.state === 'herding') {
        // A blip ring that keeps expanding while the wolf warns or hunts.
        const k = reduceMotion ? 0.5 : (now * 1.4) % 1
        g.strokeStyle = `rgba(255, 60, 40, ${(1 - k).toFixed(2)})`
        g.lineWidth = unit * 1.2
        g.beginPath()
        g.arc(x, y, unit * (4 + k * 9), 0, Math.PI * 2)
        g.stroke()
      }
      wolfHead(g, x, y, unit * (warn ? 4 : 3.4), wolf.state === 'fleeing' ? '#b07a70' : '#e02818')
    }
  }
}

/** A small red wolf head: two ears and a muzzle, so it is not just another dot. */
function wolfHead(g: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string): void {
  g.fillStyle = colour
  g.strokeStyle = '#2a0c08'
  g.lineWidth = r * 0.25
  g.beginPath()
  g.moveTo(x - r, y - r * 1.1)
  g.lineTo(x - r * 0.35, y - r * 0.5)
  g.lineTo(x + r * 0.35, y - r * 0.5)
  g.lineTo(x + r, y - r * 1.1)
  g.lineTo(x + r * 0.95, y + r * 0.1)
  g.lineTo(x, y + r * 1.05)
  g.lineTo(x - r * 0.95, y + r * 0.1)
  g.closePath()
  g.fill()
  g.stroke()
}
