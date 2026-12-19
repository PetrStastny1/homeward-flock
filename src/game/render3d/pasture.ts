import {
  AdditiveBlending,
  Color,
  DataTexture,
  DirectionalLight,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Raycaster,
  RGBAFormat,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  BoxGeometry,
  CylinderGeometry,
  type Texture,
} from 'three'
import { DUSK_AT, FOREST_MARGIN, GOLDEN_AT, PEN, TILE } from '../logic/config.ts'
import { dayFraction, type DayState } from '../logic/day.ts'
import { seeded } from '../logic/rng.ts'
import type { Valley } from '../logic/valley.ts'
import {
  PALETTE,
  bellGeometry,
  dogGeometry,
  fleeceGeometry,
  hutGeometry,
  legGeometry,
  rockGeometry,
  sheepHeadGeometry,
  shepherdGeometry,
  spruceGeometry,
  tuftGeometry,
  wolfGeometry,
} from './models.ts'
import { eyesTexture, softDot } from './textures.ts'

/** Texels per grass tile along each side: enough for flowers and noise, few enough to upload often. */
const TEXELS = 4
const MAX_SHEEP = 48
const MAX_DOGS = 2
const MAX_WOLVES = 4
const PUFFS = 14

interface Light {
  at: number
  sky: string
  sun: string
  sunPower: number
  hemiSky: string
  hemiGround: string
  hemiPower: number
}

/** The day's light, keyed by day fraction: fresh morning, gold, then a bright blue dusk (never a dark screen). */
const LIGHT: readonly Light[] = [
  { at: 0, sky: '#d3e8f0', sun: '#fff1d8', sunPower: 1.7, hemiSky: '#e8f3ff', hemiGround: '#7d9a58', hemiPower: 1.3 },
  { at: 0.3, sky: '#b8ddf2', sun: '#fffaf0', sunPower: 2.0, hemiSky: '#eef6ff', hemiGround: '#82a05a', hemiPower: 1.35 },
  { at: GOLDEN_AT, sky: '#f7dcae', sun: '#ffe2ae', sunPower: 2.0, hemiSky: '#fff1dc', hemiGround: '#8c9a62', hemiPower: 1.3 },
  { at: DUSK_AT, sky: '#f0b9a0', sun: '#ffc39a', sunPower: 1.6, hemiSky: '#f2d8e4', hemiGround: '#7c8a78', hemiPower: 1.25 },
  { at: 0.86, sky: '#b8b0dc', sun: '#e9b8c8', sunPower: 1.15, hemiSky: '#d3d4f6', hemiGround: '#6f7f8c', hemiPower: 1.2 },
  { at: 1, sky: '#8e9fd8', sun: '#c4ccff', sunPower: 0.85, hemiSky: '#bcc8f4', hemiGround: '#5d6e86', hemiPower: 1.15 },
]

const tmpA = new Color()
const tmpB = new Color()

function lightAt(f: number): { sky: Color; sun: Color; sunPower: number; hemiSky: Color; hemiGround: Color; hemiPower: number } {
  let i = 0
  while (i < LIGHT.length - 2 && f > LIGHT[i + 1].at) i++
  const a = LIGHT[i]
  const b = LIGHT[i + 1]
  const t = Math.min(1, Math.max(0, (f - a.at) / (b.at - a.at)))
  const mix = (x: string, y: string) => new Color(x).lerp(tmpB.set(y), t)
  return {
    sky: mix(a.sky, b.sky),
    sun: mix(a.sun, b.sun),
    sunPower: a.sunPower + (b.sunPower - a.sunPower) * t,
    hemiSky: mix(a.hemiSky, b.hemiSky),
    hemiGround: mix(a.hemiGround, b.hemiGround),
    hemiPower: a.hemiPower + (b.hemiPower - a.hemiPower) * t,
  }
}

/** Texel colours are written straight into an sRGB texture, so they stay in sRGB (three's Color is linear). */
const srgb = (hex: string) => new Color(hex).convertLinearToSRGB()
const GRAZED = srgb('#d3c983')
const POOR = srgb('#a9cf72')
const GOOD = srgb('#78b957')
const LUSH = srgb('#58a44a')
const FOREST_FLOOR = srgb('#5d8449')
const DIRT = srgb('#d6c293')
const FLOWER_HEX = ['#fff6c8', '#ffd34d', '#c9a2ef', '#ffffff', '#ff9fb0']
const FLOWERS = FLOWER_HEX.map(srgb)
const FLOWER_TUFTS = FLOWER_HEX.map((c) => new Color(c))
/** Tuft tints in three's linear space. */
const TUFT_GOOD = new Color('#6aa94c')
const TUFT_LUSH = new Color('#4e9a40')

export interface CameraView {
  /** World point the camera looks at. */
  x: number
  y: number
}

export interface FrameInfo {
  calls: number
  triangles: number
}

/**
 * The 2.5D valley: three.js draws the grass, flock, shepherd, dog and wolves from the day state each frame.
 * Nothing here changes the day. Two lights and no shadow maps: shadows are soft blobs, glows are additive
 * sprites, the grass is a small texture plus one instanced tuft per good tile, so a phone keeps its budget.
 */
export class Pasture {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(40, 1, 1, 600)
  private readonly hemi = new HemisphereLight()
  private readonly sun = new DirectionalLight()
  private readonly fog = new Fog('#cfe5ee', 90, 330)
  private readonly dot: Texture = softDot()
  private readonly raycaster = new Raycaster()
  private readonly groundPlane = new Plane(new Vector3(0, 1, 0), 0)

  private valley: Valley | null = null
  private readonly valleyGroup = new Object3D()
  private grassTexture: DataTexture | null = null
  private grassData: Uint8Array = new Uint8Array(0)
  private texelNoise: Float32Array = new Float32Array(0)
  private texelFlower: Int8Array = new Int8Array(0)
  private drawnGrass: Uint8Array = new Uint8Array(0)
  private tufts: InstancedMesh | null = null
  private tuftTiles: Int32Array = new Int32Array(0)
  private tuftBase: Float32Array = new Float32Array(0)
  private frameNo = 0

  private readonly fleece: InstancedMesh
  private readonly heads: InstancedMesh
  private readonly legs: InstancedMesh
  private readonly bell: InstancedMesh
  private readonly shadows: InstancedMesh
  private readonly shepherd: Mesh
  private readonly lanternGlow: Sprite
  private readonly dogs: Mesh[] = []
  private readonly wolves: Mesh[] = []
  private readonly eyes: Sprite[] = []
  private readonly penLight = new PointLight('#ffb35c', 0, 40, 1.6)
  private readonly penGlow: Sprite
  private readonly whistleRing: Mesh
  private readonly commandRing: Mesh
  private readonly puffs: { sprite: Sprite; age: number }[] = []
  private readonly phase = new Float32Array(MAX_SHEEP)
  private readonly dogPhase = new Float32Array(MAX_DOGS)
  private lastNow = 0
  /** Milliseconds the last renderer.render() call held the main thread (with software GL that includes rasterising). */
  drawMs = 0

  constructor(canvas: HTMLCanvasElement, keepFrames: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: (devicePixelRatio || 1) < 1.5, powerPreference: 'high-performance', preserveDrawingBuffer: keepFrames })
    this.scene.fog = this.fog
    this.scene.add(this.hemi, this.sun, this.sun.target, this.valleyGroup, this.penLight)
    const lambert = new MeshLambertMaterial({ vertexColors: true, flatShading: true })

    this.fleece = new InstancedMesh(fleeceGeometry(), lambert, MAX_SHEEP)
    this.heads = new InstancedMesh(sheepHeadGeometry(), lambert, MAX_SHEEP)
    this.legs = new InstancedMesh(legGeometry(), lambert, MAX_SHEEP * 4)
    this.bell = new InstancedMesh(bellGeometry(), lambert, 1)
    const shadowMaterial = new MeshBasicMaterial({ map: this.dot, color: '#24401c', transparent: true, opacity: 0.32, depthWrite: false })
    this.shadows = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMaterial, MAX_SHEEP + 1 + MAX_DOGS + MAX_WOLVES)
    this.shadows.renderOrder = 1
    for (const m of [this.fleece, this.heads, this.legs, this.bell, this.shadows]) {
      m.frustumCulled = false
      m.count = 0
      this.scene.add(m)
    }

    this.shepherd = new Mesh(shepherdGeometry(), lambert)
    this.scene.add(this.shepherd)
    this.lanternGlow = new Sprite(new SpriteMaterial({ map: this.dot, color: '#ffc46b', blending: AdditiveBlending, depthWrite: false, transparent: true }))
    this.lanternGlow.scale.setScalar(3)
    this.scene.add(this.lanternGlow)
    const dog = dogGeometry()
    for (let i = 0; i < MAX_DOGS; i++) {
      const m = new Mesh(dog, lambert)
      m.visible = false
      this.dogs.push(m)
      this.scene.add(m)
    }
    const wolf = wolfGeometry()
    const eyeMap = eyesTexture()
    for (let i = 0; i < MAX_WOLVES; i++) {
      const m = new Mesh(wolf, lambert)
      m.visible = false
      this.wolves.push(m)
      const e = new Sprite(new SpriteMaterial({ map: eyeMap, blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }))
      e.visible = false
      e.renderOrder = 6
      this.eyes.push(e)
      this.scene.add(m, e)
    }

    this.penGlow = new Sprite(new SpriteMaterial({ map: this.dot, color: '#ffb54f', blending: AdditiveBlending, depthWrite: false, transparent: true }))
    this.penGlow.scale.setScalar(9)
    this.scene.add(this.penGlow)
    this.whistleRing = new Mesh(new RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#fff4d2', transparent: true, opacity: 0, depthWrite: false }))
    this.commandRing = new Mesh(new RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }))
    this.whistleRing.renderOrder = 2
    this.commandRing.renderOrder = 2
    this.scene.add(this.whistleRing, this.commandRing)
    for (let i = 0; i < PUFFS; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: this.dot, color: '#ffffff', transparent: true, depthWrite: false }))
      sprite.visible = false
      this.puffs.push({ sprite, age: 1 })
      this.scene.add(sprite)
    }
    this.buildBackdrop()
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    // Portrait sees a narrow strip: a wider lens keeps the flock and its edges in view.
    this.camera.fov = width < height ? 50 : 38
    this.camera.updateProjectionMatrix()
  }

  /** Static scenery outside the valley: hills, the forest belt, the salaš. Built once. */
  private buildBackdrop(): void {
    const ground = new Mesh(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: '#8cbc62' }))
    ground.position.y = -0.05
    this.scene.add(ground)
    const rand = seeded(42)
    // Rolling Carpathian hills round the valley, fading into the haze.
    const hillGeometry = new IcosahedronGeometry(1, 2)
    const hills = new InstancedMesh(hillGeometry, new MeshLambertMaterial({ color: '#ffffff', flatShading: true }), 46)
    const m = new Matrix4()
    const q = new Quaternion()
    const colour = new Color()
    for (let i = 0; i < 46; i++) {
      const side = i % 3
      const along = rand()
      const out = 40 + rand() * 120
      const x = side === 0 ? -60 - out : side === 1 ? 60 + out : (along - 0.5) * 360
      const z = side === 2 ? -100 - out : (along - 0.5) * 300 - 40
      const r = 35 + rand() * 45
      m.compose(new Vector3(x, -r * 0.55, z), q.setFromAxisAngle(new Vector3(0, 1, 0), rand() * 6), new Vector3(r, r * (0.75 + rand() * 0.4), r))
      hills.setMatrixAt(i, m)
      hills.setColorAt(i, colour.set(rand() < 0.5 ? '#5f8f55' : '#6e9c5a').lerp(tmpA.set('#7fa7a0'), Math.min(1, out / 200)))
    }
    this.scene.add(hills)

    // Spruce forest: the margin strips of the valley and a band beyond, as one instanced mesh.
    const spruce = spruceGeometry()
    const positions: Vector3[] = []
    const W = 120
    const L = 200
    for (let i = 0; i < 520; i++) {
      const band = rand()
      let x: number
      let y: number
      if (band < 0.36) {
        x = -24 + rand() * (24 + FOREST_MARGIN - 1)
        y = rand() * (L + 10) - 10
      } else if (band < 0.72) {
        x = W - FOREST_MARGIN + 1 + rand() * 24
        y = rand() * (L + 10) - 10
      } else {
        x = -24 + rand() * (W + 48)
        y = -28 + rand() * (28 + FOREST_MARGIN - 1)
      }
      // A gap of open pasture by the salaš.
      if (y > PEN.y0 - 30 && x > FOREST_MARGIN && x < W - FOREST_MARGIN) continue
      positions.push(new Vector3(x - W / 2, 0, y - L / 2))
    }
    const trees = new InstancedMesh(spruce, new MeshLambertMaterial({ vertexColors: true, flatShading: true }), positions.length)
    positions.forEach((p, i) => {
      const s = 0.9 + rand() * 0.7
      m.compose(p, q.setFromAxisAngle(new Vector3(0, 1, 0), rand() * 6), new Vector3(s, s * (0.9 + rand() * 0.4), s))
      trees.setMatrixAt(i, m)
    })
    this.scene.add(trees)

    // The salaš beside the pen, and a lantern post at the gate.
    const hut = new Mesh(hutGeometry(), new MeshLambertMaterial({ vertexColors: true, flatShading: true }))
    hut.position.set(PEN.x1 + 7 - W / 2, 0, (PEN.y0 + PEN.y1) / 2 - L / 2)
    hut.rotation.y = Math.PI / 2
    this.scene.add(hut)
    const post = new Mesh(new CylinderGeometry(0.12, 0.14, 3.2, 6), new MeshLambertMaterial({ color: PALETTE.woodDark }))
    const lamp = new Mesh(new BoxGeometry(0.45, 0.55, 0.45), new MeshLambertMaterial({ color: '#ffd27a', emissive: '#ffad3b', emissiveIntensity: 0.6 }))
    const gateX = (PEN.x0 + PEN.x1) / 2 - W / 2 - 6
    post.position.set(gateX, 1.6, PEN.y0 - L / 2 - 0.6)
    lamp.position.set(gateX, 3.3, PEN.y0 - L / 2 - 0.6)
    this.penLight.position.set(gateX, 4, PEN.y0 - L / 2 + 2)
    this.penGlow.position.set(gateX, 3.3, PEN.y0 - L / 2 - 0.6)
    this.scene.add(post, lamp)
  }

  /** Builds what changes per day: grass texture and tufts, rocks, fences. */
  private prepare(valley: Valley): void {
    if (valley === this.valley) return
    this.valley = valley
    for (const child of this.valleyGroup.children) {
      if (!(child instanceof Mesh)) continue
      child.geometry.dispose()
      for (const material of [child.material].flat()) material.dispose()
    }
    this.valleyGroup.clear()
    this.grassTexture?.dispose()
    const W = valley.width
    const L = valley.length
    const tw = valley.cols * TEXELS
    const th = valley.rows * TEXELS
    this.grassData = new Uint8Array(tw * th * 4)
    this.texelNoise = new Float32Array(tw * th)
    this.texelFlower = new Int8Array(tw * th)
    const rand = seeded(7)
    for (let i = 0; i < tw * th; i++) {
      this.texelNoise[i] = 0.9 + rand() * 0.16
      this.texelFlower[i] = rand() < 0.16 ? Math.floor(rand() * FLOWERS.length) : -1
    }
    this.drawnGrass = new Uint8Array(valley.cols * valley.rows).fill(255)
    const tex = new DataTexture(this.grassData, tw, th, RGBAFormat)
    tex.colorSpace = SRGBColorSpace
    tex.magFilter = LinearFilter
    tex.minFilter = LinearFilter
    tex.flipY = false
    this.grassTexture = tex
    this.paintGrass(true)
    const meadow = new Mesh(new PlaneGeometry(W, L).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map: tex }))
    // PlaneGeometry's v runs bottom to top; the texture rows run with world y (towards the camera).
    const uv = meadow.geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
    meadow.position.y = 0.01
    this.valleyGroup.add(meadow)

    // Tufts on every tile worth grazing.
    const tiles: number[] = []
    for (let i = 0; i < valley.quality.length; i++) if (valley.quality[i] > 0.3) tiles.push(i)
    this.tuftTiles = Int32Array.from(tiles)
    this.tuftBase = new Float32Array(tiles.length * 3)
    const tufts = new InstancedMesh(tuftGeometry(), new MeshLambertMaterial({ vertexColors: true, flatShading: true }), Math.max(1, tiles.length))
    const colour = new Color()
    tiles.forEach((tile, k) => {
      const q = valley.quality[tile]
      const c = tile % valley.cols
      const r = Math.floor(tile / valley.cols)
      this.tuftBase[k * 3] = (c + 0.2 + rand() * 0.6) * TILE - W / 2
      this.tuftBase[k * 3 + 1] = (r + 0.2 + rand() * 0.6) * TILE - L / 2
      this.tuftBase[k * 3 + 2] = rand() * 6
      const flower = q > 0.7 && rand() < (q > 1 ? 0.65 : 0.3)
      tufts.setColorAt(k, flower ? FLOWER_TUFTS[Math.floor(rand() * FLOWER_TUFTS.length)] : colour.copy(TUFT_GOOD).lerp(TUFT_LUSH, q).multiplyScalar(0.9 + rand() * 0.2))
    })
    tufts.count = tiles.length
    this.tufts = tufts
    this.placeTufts(true)
    this.valleyGroup.add(tufts)

    const rocks = new InstancedMesh(rockGeometry(), new MeshLambertMaterial({ vertexColors: true, flatShading: true }), Math.max(1, valley.rocks.length))
    const m = new Matrix4()
    const q = new Quaternion()
    valley.rocks.forEach((rock, i) => {
      m.compose(new Vector3(rock.x - W / 2, rock.r * 0.25, rock.y - L / 2), q.setFromAxisAngle(new Vector3(0, 1, 0), i * 1.7), new Vector3(rock.r, rock.r * (0.8 + (i % 3) * 0.15), rock.r))
      rocks.setMatrixAt(i, m)
    })
    rocks.count = valley.rocks.length
    this.valleyGroup.add(rocks)

    // Fences: posts every 2 m and two rails, one instanced mesh each.
    const posts: Matrix4[] = []
    const rails: Matrix4[] = []
    for (const f of valley.fences) {
      const dx = f.b.x - f.a.x
      const dy = f.b.y - f.a.y
      const len = Math.hypot(dx, dy)
      const n = Math.max(1, Math.round(len / 2))
      for (let i = 0; i <= n; i++) posts.push(new Matrix4().makeTranslation(f.a.x + (dx * i) / n - W / 2, 0.6, f.a.y + (dy * i) / n - L / 2))
      const angle = -Math.atan2(dy, dx)
      for (const h of [0.55, 1.0]) rails.push(new Matrix4().compose(new Vector3((f.a.x + f.b.x) / 2 - W / 2, h, (f.a.y + f.b.y) / 2 - L / 2), q.setFromAxisAngle(new Vector3(0, 1, 0), angle), new Vector3(len, 1, 1)))
    }
    const wood = new MeshLambertMaterial({ color: PALETTE.wood, flatShading: true })
    const postMesh = new InstancedMesh(new BoxGeometry(0.2, 1.2, 0.2), wood, posts.length)
    posts.forEach((p, i) => postMesh.setMatrixAt(i, p))
    const railMesh = new InstancedMesh(new BoxGeometry(1, 0.1, 0.08), wood, rails.length)
    rails.forEach((p, i) => railMesh.setMatrixAt(i, p))
    this.valleyGroup.add(postMesh, railMesh)
  }

  /** Repaints the grass texels of tiles whose grass changed since the last paint. */
  private paintGrass(all: boolean): void {
    const valley = this.valley!
    const tw = valley.cols * TEXELS
    const colour = new Color()
    let changed = false
    for (let tile = 0; tile < valley.grass.length; tile++) {
      const level = Math.round(valley.grass[tile] * 24)
      if (!all && level === this.drawnGrass[tile]) continue
      this.drawnGrass[tile] = level
      changed = true
      const q = valley.quality[tile]
      const g = level / 24
      const c0 = (tile % valley.cols) * TEXELS
      const r0 = Math.floor(tile / valley.cols) * TEXELS
      const x = (c0 / TEXELS + 0.5) * TILE
      const y = (r0 / TEXELS + 0.5) * TILE
      const inPen = x > PEN.x0 && x < PEN.x1 && y > PEN.y0 - 1
      let base: Color
      if (q === 0) base = inPen ? DIRT : x < FOREST_MARGIN || x > valley.width - FOREST_MARGIN || y < FOREST_MARGIN ? FOREST_FLOOR : POOR
      else base = colour.copy(POOR).lerp(q < 0.5 ? GOOD : LUSH, q < 0.5 ? q * 2 : (q - 0.5) * 2)
      const lush = q === 0 ? base : tmpA.copy(GRAZED).lerp(base, 0.15 + 0.85 * g)
      for (let dy = 0; dy < TEXELS; dy++) {
        for (let dx = 0; dx < TEXELS; dx++) {
          const t = (r0 + dy) * tw + c0 + dx
          const n = this.texelNoise[t]
          const flower = this.texelFlower[t]
          let r = lush.r * n
          let gg = lush.g * n
          let b = lush.b * n
          // The alpine meadow is thick with flowers, so it reads as the prize from afar.
          const alpine = q > 1 && (dx + dy * 2 + (r0 + c0)) % 3 === 0
          if ((flower >= 0 && q > 0.65 && g > 0.45) || (alpine && g > 0.45)) {
            const f = FLOWERS[flower >= 0 ? flower : (t >> 1) % FLOWERS.length]
            r = f.r
            gg = f.g
            b = f.b
          }
          const o = t * 4
          this.grassData[o] = Math.min(255, r * 255)
          this.grassData[o + 1] = Math.min(255, gg * 255)
          this.grassData[o + 2] = Math.min(255, b * 255)
          this.grassData[o + 3] = 255
        }
      }
    }
    if (changed && this.grassTexture) this.grassTexture.needsUpdate = true
  }

  private placeTufts(all: boolean): void {
    const valley = this.valley!
    const tufts = this.tufts!
    const m = new Matrix4()
    const q = new Quaternion()
    const s = new Vector3()
    const p = new Vector3()
    const up = new Vector3(0, 1, 0)
    let changed = all
    for (let k = 0; k < this.tuftTiles.length; k++) {
      const tile = this.tuftTiles[k]
      if (!all && Math.round(valley.grass[tile] * 24) === this.drawnGrass[tile] && this.frameNo > 2) continue
      const g = valley.grass[tile]
      const size = (0.7 + valley.quality[tile] * 0.8) * (0.12 + 0.88 * g)
      m.compose(p.set(this.tuftBase[k * 3], 0, this.tuftBase[k * 3 + 1]), q.setFromAxisAngle(up, this.tuftBase[k * 3 + 2]), s.set(size, size, size))
      tufts.setMatrixAt(k, m)
      changed = true
    }
    if (changed) tufts.instanceMatrix.needsUpdate = true
  }

  toWorld(sx: number, sy: number, width: number, height: number): { x: number; y: number } | null {
    this.raycaster.setFromCamera(new Vector2((sx / width) * 2 - 1, 1 - (sy / height) * 2), this.camera)
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, new Vector3())
    if (!hit || !this.valley) return null
    return { x: hit.x + this.valley.width / 2, y: hit.z + this.valley.length / 2 }
  }

  toScreen(x: number, y: number, width: number, height: number, lift = 0): { x: number; y: number; behind: boolean } {
    const W = this.valley?.width ?? 120
    const L = this.valley?.length ?? 200
    const v = new Vector3(x - W / 2, lift, y - L / 2).project(this.camera)
    return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, behind: v.z > 1 }
  }

  /** Points the camera at `view` from a fixed tilt; portrait sits farther back to show more of the flock. */
  aim(view: CameraView, portrait: boolean, zoom = 1, pitch = 0.98): void {
    const W = this.valley?.width ?? 120
    const L = this.valley?.length ?? 200
    const distance = (portrait ? 47 : 48) * zoom
    const tx = view.x - W / 2
    const tz = view.y - L / 2
    this.camera.position.set(tx, Math.cos(pitch) * distance, tz + Math.sin(pitch) * distance)
    this.camera.lookAt(tx, 0, tz)
    this.camera.updateMatrixWorld()
  }

  /** Starts a wool puff over a sheep that just put on wool. */
  puff(x: number, y: number, height: number): void {
    const slot = this.puffs.find((p) => p.age >= 1) ?? this.puffs[0]
    const W = this.valley?.width ?? 120
    const L = this.valley?.length ?? 200
    slot.age = 0
    slot.sprite.position.set(x - W / 2, height, y - L / 2)
    slot.sprite.visible = true
  }

  render(state: DayState, now: number, reduceMotion: boolean): FrameInfo {
    this.prepare(state.valley)
    const dt = this.lastNow ? Math.min(0.1, now - this.lastNow) : 0
    this.lastNow = now
    const W = state.valley.width
    const L = state.valley.length
    const f = dayFraction(state)
    this.frameNo++

    const light = lightAt(f)
    this.scene.background = light.sky
    this.fog.color.copy(light.sky)
    this.hemi.color.copy(light.hemiSky)
    this.hemi.groundColor.copy(light.hemiGround)
    this.hemi.intensity = light.hemiPower
    this.sun.color.copy(light.sun)
    this.sun.intensity = light.sunPower
    // The sun crosses from the east (left) in the morning to the west in the evening, low at both ends.
    const arc = Math.PI * (0.08 + f * 0.84)
    this.sun.position.set(-Math.cos(arc) * 200 + this.camera.position.x, Math.sin(arc) * 160 + 30, -60 + this.camera.position.z)
    this.sun.target.position.set(this.camera.position.x, 0, this.camera.position.z - 60)
    const evening = Math.min(1, Math.max(0, (f - GOLDEN_AT) / (DUSK_AT - GOLDEN_AT)))
    this.penLight.intensity = evening * 60
    this.penGlow.visible = evening > 0
    ;(this.penGlow.material as SpriteMaterial).opacity = evening * (0.75 + 0.2 * Math.sin(now * 3))

    if (this.frameNo % 3 === 0) {
      this.placeTufts(false)
      this.paintGrass(false)
    }

    // Flock.
    const m = new Matrix4()
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const pos = new Vector3()
    const scl = new Vector3()
    const legQ = new Quaternion()
    const zAxis = new Vector3(0, 0, 1)
    let n = 0
    let legs = 0
    let shadows = 0
    let bells = 0
    for (const s of state.sheep) {
      if (s.state === 'gone') continue
      const speed = Math.hypot(s.vx, s.vy)
      this.phase[s.id] += dt * (2 + speed * 3.2)
      const ph = this.phase[s.id]
      // Up to a full fleece the sheep swell fast; the alpine meadow's extra wool adds a little more.
      const size = 1 + Math.min(1, s.wool) * 0.85 + Math.max(0, s.wool - 1) * 0.6
      const bob = reduceMotion ? 0 : Math.abs(Math.sin(ph)) * Math.min(0.12, speed * 0.04)
      const bodyY = 0.4 + 0.4 * size + bob
      const x = s.x - W / 2
      const z = s.y - L / 2
      const turn = -s.heading
      q.setFromAxisAngle(up, turn)
      m.compose(pos.set(x, bodyY, z), q, scl.set(0.72 * size, 0.55 * size, 0.56 * size))
      this.fleece.setMatrixAt(n, m)
      // Head forward and up; down in the grass while grazing.
      const graze = s.grazing ? 1 : 0
      const hx = 0.66 * size + 0.18 + graze * 0.12
      const hy = bodyY + 0.22 - graze * (bodyY - 0.4) + (s.grazing && !reduceMotion ? Math.sin(ph * 2.5) * 0.04 : 0)
      const cos = Math.cos(s.heading)
      const sin = Math.sin(s.heading)
      m.compose(pos.set(x + cos * hx, hy, z + sin * hx), q, scl.set(1, 1, 1))
      this.heads.setMatrixAt(n, m)
      if (s.kind === 'leader') {
        m.compose(pos.set(x + cos * (hx - 0.12), hy - 0.32, z + sin * (hx - 0.12)), q, scl.set(1, 1, 1))
        this.bell.setMatrixAt(bells++, m)
      }
      const swing = reduceMotion ? 0 : Math.sin(ph) * Math.min(0.6, speed * 0.22)
      for (let k = 0; k < 4; k++) {
        const lx = (k < 2 ? 0.36 : -0.34) * Math.min(1.25, size)
        const lz = k % 2 === 0 ? 0.2 : -0.2
        const a = (k === 0 || k === 3 ? 1 : -1) * swing
        legQ.setFromAxisAngle(zAxis, a)
        const rot = q.clone().multiply(legQ)
        const hip = bodyY - 0.3 * size
        m.compose(pos.set(x + cos * lx - sin * lz, hip, z + sin * lx + cos * lz), rot, scl.set(1, hip, 1))
        this.legs.setMatrixAt(legs++, m)
      }
      m.compose(pos.set(x, 0.03, z), q, scl.set(2.2 * size * 0.8, 1, 1.5 * size * 0.8))
      this.shadows.setMatrixAt(shadows++, m)
      n++
    }
    this.fleece.count = n
    this.heads.count = n
    this.legs.count = legs
    this.bell.count = bells
    for (const mesh of [this.fleece, this.heads, this.legs, this.bell]) mesh.instanceMatrix.needsUpdate = true

    // Shepherd.
    const sh = state.shepherd
    const walk = Math.hypot(sh.vx, sh.vy)
    const shBob = reduceMotion ? 0 : Math.abs(Math.sin(now * 9)) * Math.min(0.1, walk * 0.025)
    this.shepherd.position.set(sh.x - W / 2, shBob, sh.y - L / 2)
    this.shepherd.rotation.y = -sh.heading
    m.compose(pos.set(sh.x - W / 2, 0.03, sh.y - L / 2), q.identity(), scl.set(1.8, 1, 1.8))
    this.shadows.setMatrixAt(shadows++, m)
    this.lanternGlow.visible = evening > 0
    const lx = Math.cos(sh.heading) * 0.45 - Math.sin(sh.heading) * 0.48
    const lz = Math.sin(sh.heading) * 0.45 + Math.cos(sh.heading) * 0.48
    this.lanternGlow.position.set(sh.x - W / 2 + lx, 2.4 + shBob, sh.y - L / 2 + lz)
    ;(this.lanternGlow.material as SpriteMaterial).opacity = evening * 0.9
    this.lanternGlow.scale.setScalar(2.5 + evening * 2)

    // Dogs.
    state.dogs.forEach((dog, i) => {
      const mesh = this.dogs[i]
      mesh.visible = true
      const v = Math.hypot(dog.vx, dog.vy)
      this.dogPhase[i] += dt * (4 + v * 1.6)
      const hop = reduceMotion ? 0 : Math.abs(Math.sin(this.dogPhase[i])) * Math.min(0.25, v * 0.03)
      mesh.position.set(dog.x - W / 2, hop, dog.y - L / 2)
      mesh.rotation.y = -dog.heading
      m.compose(pos.set(dog.x - W / 2, 0.03, dog.y - L / 2), q.identity(), scl.set(1.6, 1, 1.1))
      this.shadows.setMatrixAt(shadows++, m)
    })
    for (let i = state.dogs.length; i < MAX_DOGS; i++) this.dogs[i].visible = false

    // Wolves: during the warning only the eyes and a dark shape show at the forest edge.
    for (let i = 0; i < MAX_WOLVES; i++) {
      const wolf = state.wolves[i]
      const mesh = this.wolves[i]
      const eyes = this.eyes[i]
      if (!wolf || wolf.state === 'waiting') {
        mesh.visible = false
        eyes.visible = false
        continue
      }
      mesh.visible = true
      mesh.position.set(wolf.x - W / 2, 0, wolf.y - L / 2)
      mesh.rotation.y = -wolf.heading
      eyes.visible = wolf.state !== 'fleeing'
      const warn = wolf.state === 'warning'
      const pulse = warn ? 1 + 0.35 * Math.sin(now * 10) : 1
      const ex = Math.cos(wolf.heading) * 0.95
      const ez = Math.sin(wolf.heading) * 0.95
      eyes.position.set(wolf.x - W / 2 + ex, 1.15, wolf.y - L / 2 + ez)
      eyes.scale.set(1.6 * pulse * (warn ? 1.6 : 1), 0.8 * pulse * (warn ? 1.6 : 1), 1)
      ;(eyes.material as SpriteMaterial).opacity = 0.35 + Math.max(evening, 0.5) * 0.65
      m.compose(pos.set(wolf.x - W / 2, 0.03, wolf.y - L / 2), q.identity(), scl.set(2.2, 1, 1.4))
      this.shadows.setMatrixAt(shadows++, m)
    }
    this.shadows.count = shadows
    this.shadows.instanceMatrix.needsUpdate = true

    // Whistle ring spreads from the shepherd; the dog's command ring marks where it was sent.
    const w = state.whistle.active
    const ringMaterial = this.whistleRing.material as MeshBasicMaterial
    if (w > 0) {
      const t = 1 - w / 3
      this.whistleRing.position.set(sh.x - W / 2, 0.08, sh.y - L / 2)
      this.whistleRing.scale.setScalar(4 + t * 22)
      ringMaterial.opacity = (1 - t) * 0.8
    } else ringMaterial.opacity = 0
    const command = state.dogs.find((d) => d.job === 'command' && d.command && state.time < d.commandUntil)
    const commandMaterial = this.commandRing.material as MeshBasicMaterial
    if (command?.command) {
      this.commandRing.position.set(command.command.x - W / 2, 0.08, command.command.y - L / 2)
      this.commandRing.scale.setScalar(1.6 + 0.3 * Math.sin(now * 8))
      commandMaterial.opacity = 0.85
    } else commandMaterial.opacity = 0

    for (const p of this.puffs) {
      if (p.age >= 1) continue
      p.age += dt / 0.7
      p.sprite.position.y += dt * 1.6
      p.sprite.scale.setScalar(0.8 + p.age * 1.4)
      ;(p.sprite.material as SpriteMaterial).opacity = Math.max(0, 1 - p.age) * 0.9
      if (p.age >= 1) p.sprite.visible = false
    }

    const drawStart = performance.now()
    this.renderer.render(this.scene, this.camera)
    this.drawMs = performance.now() - drawStart
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }
  }
}

/** True when the browser can draw the valley at all. */
export function webglAvailable(): boolean {
  const c = document.createElement('canvas')
  return !!(c.getContext('webgl2') || c.getContext('webgl'))
}

