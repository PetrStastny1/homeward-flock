import {
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DataTexture,
  LinearFilter,
  RGBAFormat,
  DoubleSide,
  Float32BufferAttribute,
  LinearMipmapLinearFilter,
  MeshLambertMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Uint16BufferAttribute,
  type Material,
  type Texture,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { paintedGeometry, type PaintedPart } from './painted.ts'
import { IcosahedronGeometry } from 'three'

/**
 * look2: the pasture closer to Petr's painted reference. Flower cards from a painted atlas (4 triangles a
 * flower instead of ~200), the big broadleaf tree, the textured boulder, the home pin and the tourist mark, the
 * fleece texture. Textures come from public/art/ (built by `npm run assets`), loaded lazily.
 */

const loader = new TextureLoader()
const art = (path: string) => `${import.meta.env.BASE_URL}art/${path}`

/** A tiling texture from public/art/; colour maps in sRGB, normal maps linear. */
export function artTexture(path: string, colour = true, repeat = 1): Texture {
  const t = loader.load(art(path))
  if (colour) t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 2
  return t
}

// ---------------------------------------------------------------- flower cards

/** Atlas cells (2 × 2): lupins, daisies, buttercups, grass with clover and speedwell. */
export const CARD = { lupin: 0, daisy: 1, buttercup: 2, grass: 3 } as const

function paintCell(ctx: CanvasRenderingContext2D, cell: number, rand: () => number): void {
  const S = 256
  const ox = (cell % 2) * S
  const oy = Math.floor(cell / 2) * S
  ctx.save()
  ctx.beginPath()
  ctx.rect(ox, oy, S, S)
  ctx.clip()
  ctx.translate(ox, oy)
  const blade = (x: number, h: number, lean: number, w: number, colour: string) => {
    ctx.fillStyle = colour
    ctx.beginPath()
    ctx.moveTo(x - w, S)
    ctx.quadraticCurveTo(x + lean * 0.3, S - h * 0.6, x + lean, S - h)
    ctx.quadraticCurveTo(x + lean * 0.3 + w * 0.3, S - h * 0.6, x + w, S)
    ctx.fill()
  }
  const stem = (x0: number, x1: number, top: number, w: number) => {
    ctx.strokeStyle = '#4f8a32'
    ctx.lineWidth = w
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x0, S)
    ctx.quadraticCurveTo(x0, (S + top) / 2, x1, top)
    ctx.stroke()
  }
  const greens = ['#4f8f33', '#63a43c', '#3f7a2b', '#78b347']
  // A few grass blades at the foot of every cell, so a card sits in the turf.
  for (let i = 0; i < 14; i++) blade(20 + rand() * 216, 40 + rand() * 60, (rand() - 0.5) * 40, 3 + rand() * 3, greens[i % 4])
  if (cell === CARD.lupin) {
    const spikes = [
      { x: 128, top: 18, w: 26, hue: 0 },
      { x: 70, top: 70, w: 20, hue: 1 },
      { x: 190, top: 56, w: 21, hue: 2 },
    ]
    for (const s of spikes) {
      // Palmate leaves at the foot.
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI / 2 + (k - 3) * 0.42
        ctx.fillStyle = k % 2 ? '#4c8a34' : '#5f9e3d'
        ctx.beginPath()
        ctx.ellipse(s.x + Math.cos(a) * 18, 214 + Math.sin(a) * 12, 18, 5, a, 0, Math.PI * 2)
        ctx.fill()
      }
      stem(s.x, s.x + (rand() - 0.5) * 6, s.top + 20, 5)
      const palette = [
        ['#7558d0', '#9a7ee8', '#c7b4fa', '#f0e8ff'],
        ['#a45bc4', '#c584e0', '#e4b8f2', '#fbeaff'],
        ['#6a6ed8', '#8c92ec', '#bcc4fa', '#eef0ff'],
      ][s.hue]
      const bottom = 196
      const rows = 16
      for (let r = 0; r < rows; r++) {
        const t = r / (rows - 1)
        const y = bottom - t * (bottom - s.top)
        const w = s.w * (1 - t * 0.75)
        for (let k = -1; k <= 1; k++) {
          const x = s.x + k * w * 0.55 + (r % 2 ? 3 : -3)
          const c = palette[Math.min(3, Math.floor(t * 3.2 + (k === 0 ? 0.6 : 0)))]
          ctx.fillStyle = c
          ctx.beginPath()
          ctx.ellipse(x, y, w * 0.42, w * 0.3, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = 'rgba(255,255,255,0.35)'
          ctx.beginPath()
          ctx.ellipse(x - w * 0.1, y - w * 0.1, w * 0.16, w * 0.1, 0, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
  } else if (cell === CARD.daisy || cell === CARD.buttercup) {
    const daisy = cell === CARD.daisy
    const heads = daisy ? 6 : 8
    for (let i = 0; i < heads; i++) {
      const x = 34 + rand() * 188
      const top = 60 + rand() * 110
      stem(x + (rand() - 0.5) * 20, x, top, 3.5)
      // Leaves on the stem.
      ctx.fillStyle = '#5c9a3a'
      ctx.beginPath()
      ctx.ellipse(x + 8, top + 60, 12, 4, 0.6, 0, Math.PI * 2)
      ctx.fill()
      const r = daisy ? 22 + rand() * 8 : 15 + rand() * 6
      const squash = 0.62 + rand() * 0.3
      const petals = daisy ? 14 : 5
      for (let k = 0; k < petals; k++) {
        const a = (k / petals) * Math.PI * 2
        ctx.fillStyle = daisy ? (k % 2 ? '#ffffff' : '#f3efe6') : k % 2 ? '#ffd22e' : '#ffc21a'
        ctx.beginPath()
        ctx.ellipse(x + Math.cos(a) * r * 0.55, top + Math.sin(a) * r * 0.55 * squash, daisy ? r * 0.5 : r * 0.55, daisy ? r * 0.16 : r * 0.42, a, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = daisy ? '#f2b21e' : '#f6a80e'
      ctx.beginPath()
      ctx.ellipse(x, top, r * (daisy ? 0.26 : 0.22), r * (daisy ? 0.22 : 0.2) * squash, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.55)'
      ctx.beginPath()
      ctx.ellipse(x - r * 0.08, top - r * 0.06, r * 0.08, r * 0.05, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    for (let i = 0; i < 40; i++) blade(10 + rand() * 236, 70 + rand() * 120, (rand() - 0.5) * 70, 3 + rand() * 4, greens[i % 4])
    for (let i = 0; i < 5; i++) {
      const x = 30 + rand() * 196
      const top = 110 + rand() * 80
      stem(x, x + 4, top, 3)
      const pink = i % 2 === 0
      for (let k = 0; k < 9; k++) {
        ctx.fillStyle = pink ? (k % 2 ? '#e88fb4' : '#f4b4cf') : k % 2 ? '#7f9cf0' : '#a9bdf8'
        ctx.beginPath()
        ctx.arc(x + Math.cos(k * 2.4) * 7, top + Math.sin(k * 2.4) * 6, pink ? 6 : 4, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  ctx.restore()
}

/**
 * The flower atlas, painted once on a canvas (no download). The transparent texels take the colour of their
 * nearest painted neighbour (edge padding), so mipmaps never bleed black fringes round the petals; uploaded as
 * a DataTexture, rows flipped so v = 1 is the top of the picture as with an image.
 */
export function flowerAtlas(): DataTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  let seed = 11
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let cell = 0; cell < 4; cell++) paintCell(ctx, cell, rand)
  const src = ctx.getImageData(0, 0, S, S).data
  const rgba = new Uint8Array(S * S * 4)
  for (let y = 0; y < S; y++) rgba.set(src.subarray(y * S * 4, (y + 1) * S * 4), (S - 1 - y) * S * 4)
  // Edge padding: a few passes of copying an opaque neighbour's colour into the transparent texels.
  const filled = new Uint8Array(S * S)
  for (let i = 0; i < S * S; i++) filled[i] = rgba[i * 4 + 3] > 0 ? 1 : 0
  for (let pass = 0; pass < 12; pass++) {
    const next = filled.slice()
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x
        if (filled[i]) continue
        for (const j of [i - 1, i + 1, i - S, i + S]) {
          if (j < 0 || j >= S * S || !filled[j] || (j === i - 1 && x === 0) || (j === i + 1 && x === S - 1)) continue
          rgba[i * 4] = rgba[j * 4]
          rgba[i * 4 + 1] = rgba[j * 4 + 1]
          rgba[i * 4 + 2] = rgba[j * 4 + 2]
          next[i] = 1
          break
        }
      }
    }
    filled.set(next)
  }
  const t = new DataTexture(rgba, S, S, RGBAFormat)
  t.colorSpace = SRGBColorSpace
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 2
  t.needsUpdate = true
  return t
}

/** Two crossed upright quads, 1 m wide and tall, standing on y = 0 (4 triangles). */
export function flowerCardGeometry(): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  for (const [dx, dz] of [
    [0.5, 0],
    [0, 0.5],
  ]) {
    const base = positions.length / 3
    positions.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz)
    // Normals tilted up: the cards light like the turf, never dark on their back.
    for (let k = 0; k < 4; k++) normals.push(0, 1, 0.12)
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1)
    index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  g.setIndex(index)
  return g
}

/** Lambert with the atlas: a per-instance cell (attribute `cell`) and a gentle sway of the tops in the breeze. */
export function flowerCardMaterial(atlas: Texture, time: { value: number }): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ map: atlas, alphaTest: 0.42, side: DoubleSide })
  material.customProgramCacheKey = () => 'flower-card'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time
    // Both faces light as the front (DoubleSide would turn the back's normal down, into the dark).
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float cell;\nuniform float time;')
      .replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvMapUv = vMapUv * 0.5 + vec2(mod(cell, 2.0) * 0.5, 0.5 - floor(cell / 2.0) * 0.5);',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfloat swayPhase = instanceMatrix[3][0] * 0.31 + instanceMatrix[3][2] * 0.17;\ntransformed.x += sin(time * 1.6 + swayPhase) * 0.07 * position.y;\ntransformed.z += cos(time * 1.3 + swayPhase) * 0.05 * position.y;',
      )
  }
  return material
}

// ---------------------------------------------------------------- big broadleaf tree

function lumpy(detail: number, amount: number, seed: number): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const n = 1 + amount * (Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 + seed * 1.3) + 0.5 * Math.sin(y * 4.3 + seed * 0.7))
    p.setXYZ(i, x * n, y * n, z * n)
  }
  g.computeVertexNormals()
  return g
}

/**
 * The reference's big broadleaf (lime/beech): a crown of ~20 leafy clumps, sunlit gold-green on top and deep
 * green below, about 13 m tall at scale 1. Vertex colours, toon material, one draw call for every instance.
 */
export function bigCrownGeometry(lod = false): BufferGeometry {
  const parts: PaintedPart[] = []
  let seed = 5
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  // The hero crown has 14 clumps of 80 triangles; the forest edge's LOD 9 clumps of 20 and a painted trunk.
  const n = lod ? 9 : 14
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996
    const t = i / (n - 1)
    const y = 6.2 + t * 6.2
    const spread = 4.6 * Math.sin(Math.PI * (0.25 + t * 0.7))
    const r = (lod ? 2.3 : 1.9) + rand() * 1.1
    const top = t > 0.55
    const c = top ? (rand() < 0.5 ? '#9ac94e' : '#86bb45') : t > 0.25 ? (rand() < 0.5 ? '#5f9e3a' : '#6aa83e') : '#3f7a2e'
    parts.push({ geometry: lumpy(lod ? 0 : 1, 0.16, i * 1.7), colour: c, at: [Math.cos(a) * spread, y, Math.sin(a) * spread], scale: [r * 1.15, r * 0.85, r * 1.15] })
  }
  if (lod) parts.push({ geometry: new CylinderGeometry(0.5, 0.85, 7, 6), colour: '#5a4030', at: [0, 3.5, 0] })
  const g = paintedGeometry(parts)
  // Sun on the top: brighten vertices by how much they face up (the toon ramp then gives clean bands).
  const nrm = g.getAttribute('normal')
  const col = g.getAttribute('color')
  for (let i = 0; i < nrm.count; i++) {
    const up = nrm.getY(i)
    const k = 0.82 + 0.3 * Math.max(0, up) - 0.12 * Math.max(0, -up)
    col.setXYZ(i, Math.min(1, col.getX(i) * k), Math.min(1, col.getY(i) * k), Math.min(1, col.getZ(i) * k))
  }
  return g
}

/** The trunk and the main limbs, with UVs for the bark texture. */
export function bigTrunkGeometry(): BufferGeometry {
  const pieces: BufferGeometry[] = []
  const trunk = new CylinderGeometry(0.5, 0.85, 7.5, 10, 4)
  trunk.translate(0, 3.75, 0)
  // Root flare and a slight bend.
  const p = trunk.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    const flare = y < 1 ? 1 + (1 - y) * 0.35 : 1
    p.setXYZ(i, p.getX(i) * flare + Math.sin(y * 0.4) * 0.3, y, p.getZ(i) * flare)
  }
  pieces.push(trunk)
  const limbs = [
    [1, 0.3, 5.2, 0.8],
    [-1, 0.5, 5.6, -0.7],
    [0.3, -1, 6, 0.6],
    [-0.4, 1, 6.3, -0.5],
  ]
  for (const [x, z, y, lean] of limbs) {
    const limb = new CylinderGeometry(0.18, 0.32, 4, 7)
    limb.translate(0, 2, 0)
    limb.rotateZ(-x * 0.75 + lean * 0.1)
    limb.rotateX(z * 0.7)
    limb.translate(0, y, 0)
    pieces.push(limb)
  }
  for (const piece of pieces) {
    // Bark tiles about every 1.6 m round and up.
    const uv = piece.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 3)
  }
  const merged = mergeGeometries(pieces.map((g) => (g.index ? g.toNonIndexed() : g)))
  if (!merged) throw new Error('trunk')
  merged.computeVertexNormals()
  return merged
}

// ---------------------------------------------------------------- boulder

/** The simplified Poly Haven boulder (tools/boulder.ts): about 2 m across, standing on y = 0. */
export async function loadBoulder(): Promise<BufferGeometry> {
  const res = await fetch(art('boulder.bin'))
  if (!res.ok) throw new Error('boulder')
  const buffer = await res.arrayBuffer()
  const [vertices, indices] = new Uint32Array(buffer, 0, 2)
  const data = new Float32Array(buffer, 8, vertices * 8)
  const index = new Uint16Array(buffer, 8 + vertices * 32, indices)
  const position = new Float32Array(vertices * 3)
  const normal = new Float32Array(vertices * 3)
  const uv = new Float32Array(vertices * 2)
  for (let i = 0; i < vertices; i++) {
    position.set(data.subarray(i * 8, i * 8 + 3), i * 3)
    normal.set(data.subarray(i * 8 + 3, i * 8 + 6), i * 3)
    uv.set(data.subarray(i * 8 + 6, i * 8 + 8), i * 2)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(new Uint16BufferAttribute(index, 1))
  g.computeBoundingSphere()
  return g
}

// ---------------------------------------------------------------- marks

/** The Czech tourist mark (white, red, white) on a soft weathered edge, for the rock by the path. */
export function touristMarkTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 96
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#f4f1ea'
  ctx.fillRect(8, 8, 112, 80)
  ctx.fillStyle = '#d2302a'
  ctx.fillRect(8, 36, 112, 26)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

/** The home pin: a cream teardrop with a gold rim and the pen's gable, as in the reference. */
export function homePinTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 160
  const ctx = c.getContext('2d')!
  const drop = () => {
    ctx.beginPath()
    ctx.arc(64, 58, 50, Math.PI * 0.8, Math.PI * 0.2)
    ctx.quadraticCurveTo(84, 110, 64, 152)
    ctx.quadraticCurveTo(44, 110, 64 - 50 * Math.cos(Math.PI * 0.2), 58 + 50 * Math.sin(Math.PI * 0.2))
    ctx.closePath()
  }
  ctx.shadowColor = 'rgba(60,40,10,0.45)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 3
  drop()
  ctx.fillStyle = '#c98a1c'
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.save()
  ctx.translate(64, 58)
  ctx.scale(0.84, 0.84)
  ctx.translate(-64, -58)
  drop()
  ctx.fillStyle = '#fff6e2'
  ctx.fill()
  ctx.restore()
  // The pen's gable.
  ctx.fillStyle = '#c9652f'
  ctx.strokeStyle = '#5e2f14'
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(34, 60)
  ctx.lineTo(64, 34)
  ctx.lineTo(94, 60)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#e58a3c'
  ctx.fillRect(40, 58, 48, 28)
  ctx.strokeRect(40, 58, 48, 28)
  ctx.fillStyle = '#8a4a22'
  ctx.fillRect(54, 64, 20, 22)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

/**
 * The fleece texture on the sheep: sampled tri-planar in the fleece's own space (the painted geometry has no
 * UVs), it multiplies the wool colour and darkens the curls' gaps a little, so the coat reads curly and soft.
 */
export function woolFleece(material: Material & { onBeforeCompile: Material['onBeforeCompile'] }, wool: Texture, on: { value: number }): void {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey.bind(material)
  material.customProgramCacheKey = () => `${key()}-wool`
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.woolMap = { value: wool }
    shader.uniforms.woolOn = on
    shader.vertexShader = `varying vec3 vWoolPos;\nvarying vec3 vWoolN;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWoolPos = position;\nvWoolN = normal;')}`
    shader.fragmentShader = `uniform sampler2D woolMap;\nuniform float woolOn;\nvarying vec3 vWoolPos;\nvarying vec3 vWoolN;\n${shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
if (woolOn > 0.5) {
  vec3 w = pow(abs(normalize(vWoolN)), vec3(4.0));
  w /= (w.x + w.y + w.z);
  vec3 p = vWoolPos * 1.7;
  vec3 wool = texture2D(woolMap, p.yz).rgb * w.x + texture2D(woolMap, p.xz).rgb * w.y + texture2D(woolMap, p.xy).rgb * w.z;
  float l = dot(wool, vec3(0.333));
  diffuseColor.rgb *= mix(0.86, 1.1, smoothstep(0.5, 0.9, l)) * vec3(0.98, 1.0, 1.04);
}`,
    )}`
  }
}
