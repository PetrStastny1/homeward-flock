import { CanvasTexture, SRGBColorSpace } from 'three'

/** Soft round dot: blob shadows, glows, wool puffs. */
export function softDot(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.65)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

/** Two glowing eyes side by side, for the wolves at the forest edge. */
export function eyesTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const ctx = c.getContext('2d')!
  for (const x of [40, 88]) {
    const g = ctx.createRadialGradient(x, 32, 0, x, 32, 26)
    g.addColorStop(0, 'rgba(255,250,210,1)')
    g.addColorStop(0.25, 'rgba(255,214,90,0.95)')
    g.addColorStop(1, 'rgba(255,160,40,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 64)
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

/** A cartoon impact star with a warm core: where the crook lands. */
export function starTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  ctx.translate(64, 64)
  ctx.beginPath()
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? 22 : 58
    const a = (i / 16) * Math.PI * 2
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fillStyle = '#fff6d6'
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = '#ffb83d'
  ctx.stroke()
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

/** Three short arcs, like sound coming out of a barking dog's mouth. */
export function barkTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  ctx.strokeStyle = '#ffffff'
  ctx.lineCap = 'round'
  ctx.lineWidth = 6
  for (const r of [12, 24, 36]) {
    ctx.beginPath()
    ctx.arc(8, 32, r, -0.6, 0.6)
    ctx.stroke()
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}
