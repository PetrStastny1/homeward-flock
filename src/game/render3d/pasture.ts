import {
  AdditiveBlending,
  BackSide,
  CircleGeometry,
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
  MeshToonMaterial,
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
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three'
import { DUSK_AT, FOREST_MARGIN, GOLDEN_AT, PEN, TILE } from '../logic/config.ts'
import { dayFraction, type DayState } from '../logic/day.ts'
import { seeded } from '../logic/rng.ts'
import type { Valley } from '../logic/valley.ts'
import {
  beechGeometry,
  bellGeometry,
  bushGeometry,
  fleeceGeometry,
  flowerClumpGeometry,
  flowerGeometry,
  hutGeometry,
  legGeometry,
  postGeometry,
  railGeometry,
  rockGeometry,
  sheepHeadGeometry,
  spruceGeometry,
  tuftGeometry,
} from './models.ts'
import { CanineRig, ShepherdRig, dogRig, rimMaterial, wolfRig, type CanineMode, type RimMaterial } from './rigs.ts'
import { barkTexture, eyesTexture, softDot, starTexture } from './textures.ts'

/** Texels per grass tile along each side: enough for flowers and noise, few enough to upload often. */
const TEXELS = 4
const MAX_SHEEP = 48
const MAX_DOGS = 2
const MAX_WOLVES = 4
const PUFFS = 14
const PATH_DOTS = 48
const SWING_SECONDS = 0.55
/** Characters are drawn a little larger than their logic radius so they read on a phone. */
const SHEEP_SCALE = 1.12

interface Light {
  at: number
  skyTop: string
  sky: string
  sun: string
  sunPower: number
  hemiSky: string
  hemiGround: string
  hemiPower: number
}

/** The day's light, keyed by day fraction: fresh morning, gold, then a bright blue dusk (never a dark screen). */
const LIGHT: readonly Light[] = [
  { at: 0, skyTop: '#8fc3ea', sky: '#e2eef0', sun: '#fff1d8', sunPower: 2.1, hemiSky: '#e8f3ff', hemiGround: '#7d9a58', hemiPower: 1.25 },
  { at: 0.3, skyTop: '#7fbde9', sky: '#d4ecf5', sun: '#fffaf0', sunPower: 2.3, hemiSky: '#eef6ff', hemiGround: '#82a05a', hemiPower: 1.3 },
  { at: GOLDEN_AT, skyTop: '#9cc0e4', sky: '#fbe1b2', sun: '#ffdca0', sunPower: 2.3, hemiSky: '#fff1dc', hemiGround: '#8c9a62', hemiPower: 1.25 },
  { at: DUSK_AT, skyTop: '#8a9ad6', sky: '#f6c7a8', sun: '#ffd6b8', sunPower: 1.9, hemiSky: '#e9e0ee', hemiGround: '#7c8a78', hemiPower: 1.2 },
  { at: 0.86, skyTop: '#5f6fb8', sky: '#c3b2dc', sun: '#e6c8d6', sunPower: 1.4, hemiSky: '#d3d4f6', hemiGround: '#6f7f8c', hemiPower: 1.15 },
  { at: 1, skyTop: '#3e4d94', sky: '#93a2d8', sun: '#c4ccff', sunPower: 1.05, hemiSky: '#bcc8f4', hemiGround: '#5d6e86', hemiPower: 1.1 },
]

const tmpB = new Color()

function lightAt(f: number) {
  let i = 0
  while (i < LIGHT.length - 2 && f > LIGHT[i + 1].at) i++
  const a = LIGHT[i]
  const b = LIGHT[i + 1]
  const t = Math.min(1, Math.max(0, (f - a.at) / (b.at - a.at)))
  const mix = (x: string, y: string) => new Color(x).lerp(tmpB.set(y), t)
  return {
    skyTop: mix(a.skyTop, b.skyTop),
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
const tmpA = new Color()
const GRAZED = srgb('#d3c983')
const POOR = srgb('#93c566')
const GOOD = srgb('#7fbc59')
const LUSH = srgb('#5aa84b')
const FOREST_FLOOR = srgb('#5d8449')
const DIRT = srgb('#d6c293')
const FLOWER_HEX = ['#fff6c8', '#ffd34d', '#c9a2ef', '#ffffff', '#ff9fb0']
const FLOWERS = FLOWER_HEX.map(srgb)
const FLOWER_TINTS = FLOWER_HEX.map((c) => new Color(c))
/** Tuft tints in three's linear space. */
const TUFT_GOOD = new Color('#7cb85a')
const TUFT_LUSH = new Color('#5aa548')
const SHORN = new Color('#e2d5c0')
const FULL = new Color('#ffffff')

/**
 * Breaks up the grass texture's tiles with world-space noise: patches of lighter and darker turf, fine
 * speckle like blades seen from above. Costs a few ALU ops per pixel, no extra texture or draw call.
 */
export function mottledGround<T extends MeshLambertMaterial>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vGround;
float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float broad = gNoise(vGround * 0.09) * 0.6 + gNoise(vGround * 0.23) * 0.4;
float fine = gNoise(vGround * 2.7);
diffuseColor.rgb *= 0.86 + 0.2 * broad + 0.08 * fine;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 1.02, 0.86), smoothstep(0.55, 0.8, broad) * 0.6);`,
      )
  }
  return material
}

export interface CameraView {
  /** World point the camera looks at. */
  x: number
  y: number
}

export interface FrameInfo {
  calls: number
  triangles: number
}

interface Fx {
  sprite: Sprite
  age: number
  life: number
  rise: number
  grow: number
  from: number
}

/**
 * The 2.5D valley: three.js draws the grass, flock, shepherd, dog and wolves from the day state each frame.
 * Nothing here changes the day. Two lights and no shadow maps: shadows are soft blobs, glows are additive
 * sprites, figures are toon-shaded with a rim (red for the wolves), so a phone keeps its budget.
 */
export class Pasture {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(40, 1, 1, 700)
  private readonly hemi = new HemisphereLight()
  private readonly sun = new DirectionalLight()
  private readonly fog = new Fog('#cfe5ee', 95, 340)
  private readonly dot: Texture = softDot()
  private readonly raycaster = new Raycaster()
  private readonly groundPlane = new Plane(new Vector3(0, 1, 0), 0)
  private readonly sky: Mesh
  private readonly skyMaterial: ShaderMaterial

  private valley: Valley | null = null
  private readonly valleyGroup = new Object3D()
  private grassTexture: DataTexture | null = null
  private grassData: Uint8Array = new Uint8Array(0)
  private texelNoise: Float32Array = new Float32Array(0)
  private texelFlower: Int8Array = new Int8Array(0)
  private drawnGrass: Uint8Array = new Uint8Array(0)
  private tufts: InstancedMesh | null = null
  private blooms: InstancedMesh | null = null
  private tuftSlot: Int32Array = new Int32Array(0)
  private tuftTiles: Int32Array = new Int32Array(0)
  private tuftBase: Float32Array = new Float32Array(0)
  private frameNo = 0

  private readonly toon: MeshToonMaterial
  private readonly figure: RimMaterial
  private readonly wolfMaterial: RimMaterial
  private readonly fleece: InstancedMesh
  private readonly heads: InstancedMesh
  private readonly legs: InstancedMesh
  private readonly bell: InstancedMesh
  private readonly shadows: InstancedMesh
  private readonly shepherd: ShepherdRig
  private readonly ghost: ShepherdRig
  private readonly selectRing: Mesh
  private readonly destRing: Mesh
  private readonly pathDots: InstancedMesh
  private readonly lanternGlow: Sprite
  private readonly dogs: CanineRig[] = []
  private readonly dogStill = new Float32Array(MAX_DOGS)
  private readonly wolves: CanineRig[] = []
  private readonly wolfRings: Mesh[] = []
  private readonly wolfGlows: Mesh[] = []
  private readonly eyes: Sprite[] = []
  private readonly chaseRing: Mesh
  private readonly penLight = new PointLight('#ffb35c', 0, 40, 1.6)
  private readonly penGlow: Sprite
  private readonly windowGlow: Sprite
  private readonly whistleRing: Mesh
  private readonly commandRing: Mesh
  private readonly puffs: { sprite: Sprite; age: number }[] = []
  private readonly fx: Fx[] = []
  private readonly smoke: { sprite: Sprite; age: number }[] = []
  private readonly smokeFrom = new Vector3()
  private readonly pendingBonks: { wolf: number; at: number }[] = []
  private readonly star: Texture = starTexture()
  private readonly barkMap: Texture = barkTexture()
  private readonly phase = new Float32Array(MAX_SHEEP)
  private lastNow = 0
  private lastHeading = 0
  private shownHeading = -Math.PI / 2
  /** Set by the app: the shepherd is selected (gold ring), and where the pointer hovers (ghost preview). */
  selected = false
  hover: { x: number; y: number } | null = null
  /** Milliseconds the last renderer.render() call held the main thread (with software GL that includes rasterising). */
  drawMs = 0

  constructor(canvas: HTMLCanvasElement, keepFrames: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: (devicePixelRatio || 1) < 1.5, powerPreference: 'high-performance', preserveDrawingBuffer: keepFrames })
    this.scene.fog = this.fog
    this.scene.add(this.hemi, this.sun, this.sun.target, this.valleyGroup, this.penLight)
    this.toon = new MeshToonMaterial({ vertexColors: true, gradientMap: rimMaterial('#000000', 0).gradientMap })
    this.figure = rimMaterial('#fff1d6', 0.28)
    this.wolfMaterial = rimMaterial('#ff2a14', 1.4)
    const cloak = rimMaterial('#fff1d6', 0.2, { doubleSided: true })
    const ghostMaterial = rimMaterial('#fff3b0', 0.9, { transparent: true, opacity: 0.42 })

    // Sky: a gradient dome from the zenith to a hazy horizon that matches the fog.
    this.skyMaterial = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new Color() }, horizon: { value: new Color() } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying vec3 vDir;\nvoid main() {\n  float h = clamp(vDir.y * 2.2, 0.0, 1.0);\n  gl_FragColor = vec4(mix(horizon, top, pow(h, 0.8)), 1.0);\n  #include <colorspace_fragment>\n}',
    })
    this.sky = new Mesh(new SphereGeometry(520, 24, 12), this.skyMaterial)
    this.sky.renderOrder = -1
    this.scene.add(this.sky)

    this.fleece = new InstancedMesh(fleeceGeometry(), this.figure, MAX_SHEEP)
    this.heads = new InstancedMesh(sheepHeadGeometry(), this.figure, MAX_SHEEP)
    this.legs = new InstancedMesh(legGeometry(), this.figure, MAX_SHEEP * 4)
    this.bell = new InstancedMesh(bellGeometry(), this.figure, 1)
    for (let i = 0; i < MAX_SHEEP; i++) this.fleece.setColorAt(i, FULL)
    const shadowMaterial = new MeshBasicMaterial({ map: this.dot, color: '#24401c', transparent: true, opacity: 0.34, depthWrite: false })
    this.shadows = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMaterial, MAX_SHEEP + 2 + MAX_DOGS + MAX_WOLVES)
    this.shadows.renderOrder = 1
    for (const m of [this.fleece, this.heads, this.legs, this.bell, this.shadows]) {
      m.frustumCulled = false
      m.count = 0
      this.scene.add(m)
    }

    this.shepherd = new ShepherdRig(this.figure, cloak)
    this.ghost = new ShepherdRig(ghostMaterial, ghostMaterial)
    this.ghost.root.visible = false
    this.ghost.root.traverse((o) => (o.renderOrder = 3))
    this.scene.add(this.shepherd.root, this.ghost.root)
    const flat = (inner: number, colour: string, opacity: number) => {
      const m = new Mesh(new RingGeometry(inner, 1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false }))
      m.renderOrder = 2
      m.visible = false
      this.scene.add(m)
      return m
    }
    this.selectRing = flat(0.78, '#ffd75e', 0.95)
    this.destRing = flat(0.7, '#fff6d8', 0.9)
    this.chaseRing = flat(0.82, '#ff3b2a', 0.95)
    this.pathDots = new InstancedMesh(new CircleGeometry(0.16, 10).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#fff6d8', transparent: true, opacity: 0.85, depthWrite: false }), PATH_DOTS)
    this.pathDots.renderOrder = 2
    this.pathDots.frustumCulled = false
    this.pathDots.count = 0
    this.scene.add(this.pathDots)

    this.lanternGlow = new Sprite(new SpriteMaterial({ map: this.dot, color: '#ffc46b', blending: AdditiveBlending, depthWrite: false, transparent: true }))
    this.lanternGlow.scale.setScalar(3)
    this.scene.add(this.lanternGlow)
    for (let i = 0; i < MAX_DOGS; i++) {
      const rig = dogRig(this.figure)
      rig.root.visible = false
      this.dogs.push(rig)
      this.scene.add(rig.root)
    }
    const eyeMap = eyesTexture()
    for (let i = 0; i < MAX_WOLVES; i++) {
      const rig = wolfRig(this.wolfMaterial)
      rig.root.scale.setScalar(1.2)
      rig.root.visible = false
      this.wolves.push(rig)
      // Enemy marking: a red ring and a soft red glow on the ground under every wolf.
      const ring = new Mesh(new RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ff3b26', transparent: true, opacity: 0.9, depthWrite: false }))
      const glow = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: this.dot, color: '#ff3020', transparent: true, opacity: 0.25, depthWrite: false }))
      ring.renderOrder = 2
      glow.renderOrder = 2
      ring.visible = glow.visible = false
      this.wolfRings.push(ring)
      this.wolfGlows.push(glow)
      const e = new Sprite(new SpriteMaterial({ map: eyeMap, blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }))
      e.visible = false
      e.renderOrder = 6
      this.eyes.push(e)
      this.scene.add(rig.root, ring, glow, e)
    }

    this.penGlow = new Sprite(new SpriteMaterial({ map: this.dot, color: '#ffb54f', blending: AdditiveBlending, depthWrite: false, transparent: true }))
    this.penGlow.scale.setScalar(9)
    this.windowGlow = new Sprite(new SpriteMaterial({ map: this.dot, color: '#ffc66b', blending: AdditiveBlending, depthWrite: false, transparent: true }))
    this.windowGlow.scale.setScalar(4)
    this.scene.add(this.penGlow, this.windowGlow)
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
    for (let i = 0; i < 16; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: this.dot, transparent: true, depthWrite: false, depthTest: false }))
      sprite.visible = false
      sprite.renderOrder = 5
      this.fx.push({ sprite, age: 1, life: 1, rise: 0, grow: 0, from: 1 })
      this.scene.add(sprite)
    }
    for (let i = 0; i < 7; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: this.dot, color: '#f2eee8', transparent: true, depthWrite: false }))
      this.smoke.push({ sprite, age: i / 7 })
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
    const ground = new Mesh(new PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2), mottledGround(new MeshLambertMaterial({ color: '#86b85c' })))
    ground.position.y = -0.05
    this.scene.add(ground)
    const rand = seeded(42)
    // Rolling Carpathian hills round the valley, fading into the haze.
    const hills = new InstancedMesh(new IcosahedronGeometry(1, 2), new MeshLambertMaterial({ color: '#ffffff' }), 46)
    const m = new Matrix4()
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const colour = new Color()
    for (let i = 0; i < 46; i++) {
      const side = i % 3
      const along = rand()
      const out = 40 + rand() * 120
      const x = side === 0 ? -60 - out : side === 1 ? 60 + out : (along - 0.5) * 360
      const z = side === 2 ? -100 - out : (along - 0.5) * 300 - 40
      const r = 35 + rand() * 45
      m.compose(new Vector3(x, -r * 0.55, z), q.setFromAxisAngle(up, rand() * 6), new Vector3(r, r * (0.75 + rand() * 0.4), r))
      hills.setMatrixAt(i, m)
      hills.setColorAt(i, colour.set(rand() < 0.5 ? '#5f9455' : '#70a15a').lerp(tmpA.set('#86aeb0'), Math.min(1, out / 190)))
    }
    this.scene.add(hills)

    // Forest: spruces with beeches along the edge, as two instanced meshes; bushes dotted at the margin.
    const W = 120
    const L = 200
    const spruces: Vector3[] = []
    const beeches: Vector3[] = []
    const bushes: Vector3[] = []
    for (let i = 0; i < 560; i++) {
      const band = rand()
      let x: number
      let y: number
      if (band < 0.36) {
        x = -26 + rand() * (26 + FOREST_MARGIN - 1)
        y = rand() * (L + 10) - 10
      } else if (band < 0.72) {
        x = W - FOREST_MARGIN + 1 + rand() * 26
        y = rand() * (L + 10) - 10
      } else {
        x = -26 + rand() * (W + 52)
        y = -30 + rand() * (30 + FOREST_MARGIN - 1)
      }
      // A gap of open pasture by the salaš.
      if (y > PEN.y0 - 30 && x > FOREST_MARGIN && x < W - FOREST_MARGIN) continue
      const edge = x > FOREST_MARGIN - 6 && x < W - FOREST_MARGIN + 6 && y > -2
      ;(edge && rand() < 0.4 ? beeches : spruces).push(new Vector3(x - W / 2, 0, y - L / 2))
    }
    for (let i = 0; i < 40; i++) {
      const left = rand() < 0.5
      const x = left ? FOREST_MARGIN + 0.5 + rand() * 2 : W - FOREST_MARGIN - 0.5 - rand() * 2
      const y = FOREST_MARGIN + rand() * (PEN.y0 - 40)
      bushes.push(new Vector3(x - W / 2, 0, y - L / 2))
    }
    const plant = (geometry: ReturnType<typeof spruceGeometry>, at: Vector3[], min: number, spread: number) => {
      const mesh = new InstancedMesh(geometry, this.toon, at.length)
      at.forEach((p, i) => {
        const s = min + rand() * spread
        m.compose(p, q.setFromAxisAngle(up, rand() * 6), new Vector3(s, s * (0.9 + rand() * 0.35), s))
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, colour.setRGB(0.88 + rand() * 0.2, 0.9 + rand() * 0.15, 0.88 + rand() * 0.2))
      })
      this.scene.add(mesh)
    }
    plant(spruceGeometry(), spruces, 0.85, 0.75)
    plant(beechGeometry(), beeches, 0.8, 0.5)
    plant(bushGeometry(), bushes, 0.9, 0.9)

    // The salaš beside the pen, with chimney smoke, a lit window at dusk and a lantern post at the gate.
    const hut = new Mesh(hutGeometry(), this.toon)
    hut.position.set(PEN.x1 + 8 - W / 2, 0, (PEN.y0 + PEN.y1) / 2 - L / 2)
    hut.rotation.y = Math.PI / 2
    this.scene.add(hut)
    hut.updateMatrixWorld()
    this.smokeFrom.set(2.4, 6.4, 1.1).applyMatrix4(hut.matrixWorld)
    this.windowGlow.position.set(1.9, 1.75, -3.4).applyMatrix4(hut.matrixWorld)
    const post = new Mesh(postGeometry(), this.toon)
    post.scale.set(1, 2.3, 1)
    const lamp = new Mesh(new SphereGeometry(0.28, 12, 8), new MeshLambertMaterial({ color: '#ffd27a', emissive: '#ffad3b', emissiveIntensity: 0.7 }))
    const gateX = (PEN.x0 + PEN.x1) / 2 - W / 2 - 6
    post.position.set(gateX, 0, PEN.y0 - L / 2 - 0.6)
    lamp.position.set(gateX, 3.35, PEN.y0 - L / 2 - 0.6)
    this.penLight.position.set(gateX, 4, PEN.y0 - L / 2 + 2)
    this.penGlow.position.set(gateX, 3.35, PEN.y0 - L / 2 - 0.6)
    this.scene.add(post, lamp)
  }

  /** Builds what changes per day: grass texture and tufts, rocks, fences. */
  private prepare(valley: Valley): void {
    if (valley === this.valley) return
    this.valley = valley
    for (const child of this.valleyGroup.children) {
      if (!(child instanceof Mesh)) continue
      child.geometry.dispose()
      for (const material of [child.material].flat()) if (material !== this.toon) material.dispose()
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
    const meadow = new Mesh(new PlaneGeometry(W, L, 1, 1).rotateX(-Math.PI / 2), mottledGround(new MeshLambertMaterial({ map: tex })))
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
    const tufts = new InstancedMesh(tuftGeometry(), this.toon, Math.max(1, tiles.length))
    const blooms = new InstancedMesh(flowerClumpGeometry(), this.toon, Math.max(1, tiles.length))
    this.tuftSlot = new Int32Array(tiles.length)
    let nTufts = 0
    let nBlooms = 0
    const colour = new Color()
    tiles.forEach((tile, k) => {
      const q = valley.quality[tile]
      const c = tile % valley.cols
      const r = Math.floor(tile / valley.cols)
      this.tuftBase[k * 3] = (c + 0.2 + rand() * 0.6) * TILE - W / 2
      this.tuftBase[k * 3 + 1] = (r + 0.2 + rand() * 0.6) * TILE - L / 2
      this.tuftBase[k * 3 + 2] = rand() * 6
      // Flower meadows carry clumps of flowers; they shrink away as the flock grazes them.
      const flower = q > 0.7 && rand() < (q > 1 ? 0.55 : 0.25)
      if (flower) {
        this.tuftSlot[k] = -(nBlooms + 1)
        blooms.setColorAt(nBlooms++, colour.setRGB(0.92 + rand() * 0.08, 0.92 + rand() * 0.08, 0.92 + rand() * 0.08))
      } else {
        this.tuftSlot[k] = nTufts
        tufts.setColorAt(nTufts++, colour.copy(TUFT_GOOD).lerp(TUFT_LUSH, Math.min(1, q)).multiplyScalar(0.9 + rand() * 0.2))
      }
    })
    tufts.count = nTufts
    blooms.count = nBlooms
    this.tufts = tufts
    this.blooms = blooms
    this.placeTufts(true)
    this.valleyGroup.add(tufts, blooms)

    const rocks = new InstancedMesh(rockGeometry(), this.toon, Math.max(1, valley.rocks.length))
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
      for (const h of [0.5, 1.0]) rails.push(new Matrix4().compose(new Vector3((f.a.x + f.b.x) / 2 - W / 2, h, (f.a.y + f.b.y) / 2 - L / 2), q.setFromAxisAngle(new Vector3(0, 1, 0), angle), new Vector3(len, 1, 1)))
    }
    const postMesh = new InstancedMesh(postGeometry(), this.toon, posts.length)
    posts.forEach((p, i) => postMesh.setMatrixAt(i, p))
    const railMesh = new InstancedMesh(railGeometry(), this.toon, rails.length)
    rails.forEach((p, i) => railMesh.setMatrixAt(i, p))
    this.valleyGroup.add(postMesh, railMesh)

    // Decoration on the plain pasture: grass clumps and single flowers that nobody grazes, for texture.
    const clumps: Matrix4[] = []
    const decoBlooms: { m: Matrix4; c: Color }[] = []
    const deco = seeded(valley.rocks.length * 31 + 5)
    for (let i = 0; i < 1400; i++) {
      const x = FOREST_MARGIN + deco() * (W - 2 * FOREST_MARGIN)
      const y = FOREST_MARGIN + deco() * (L - FOREST_MARGIN)
      const tile = Math.floor(y / TILE) * valley.cols + Math.floor(x / TILE)
      if (valley.quality[tile] > 0.3 || valley.quality[tile] === 0) continue
      if (x > PEN.x0 - 1 && x < PEN.x1 + 1 && y > PEN.y0 - 4) continue
      const s = 0.5 + deco() * 0.5
      const mm = new Matrix4().compose(new Vector3(x - W / 2, 0, y - L / 2), q.setFromAxisAngle(new Vector3(0, 1, 0), deco() * 6), new Vector3(s, s * (0.8 + deco() * 0.5), s))
      if (deco() < 0.25) decoBlooms.push({ m: mm, c: FLOWER_TINTS[Math.floor(deco() * FLOWER_TINTS.length)] })
      else clumps.push(mm)
    }
    const clumpMesh = new InstancedMesh(tuftGeometry(), this.toon, Math.max(1, clumps.length))
    clumps.forEach((mm, i) => {
      clumpMesh.setMatrixAt(i, mm)
      clumpMesh.setColorAt(i, colour.copy(TUFT_GOOD).multiplyScalar(0.85 + deco() * 0.25))
    })
    const bloomMesh = new InstancedMesh(flowerGeometry(), this.toon, Math.max(1, decoBlooms.length))
    decoBlooms.forEach((b, i) => {
      bloomMesh.setMatrixAt(i, b.m)
      bloomMesh.setColorAt(i, b.c)
    })
    this.valleyGroup.add(clumpMesh, bloomMesh)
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
      else base = colour.copy(POOR).lerp(q < 0.5 ? GOOD : LUSH, q < 0.5 ? q * 2 : Math.min(1, (q - 0.5) * 2))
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
          // A faint hint of blossom in the turf of the flower meadows; the flowers themselves are 3D clumps.
          if (flower >= 0 && q > 0.65 && g > 0.45) {
            const f = FLOWERS[flower]
            r += (f.r - r) * 0.25
            gg += (f.g - gg) * 0.25
            b += (f.b - b) * 0.25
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
      const slot = this.tuftSlot[k]
      if (slot >= 0) tufts.setMatrixAt(slot, m)
      else this.blooms!.setMatrixAt(-slot - 1, m)
      changed = true
    }
    if (changed) {
      tufts.instanceMatrix.needsUpdate = true
      this.blooms!.instanceMatrix.needsUpdate = true
    }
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
    const distance = (portrait ? 34 : 40) * zoom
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

  /** The crook is on its way down: the impact shows when it lands, a moment after the logic's hit. */
  bonk(wolf: number): void {
    this.pendingBonks.push({ wolf, at: this.lastNow + SWING_SECONDS * 0.42 })
  }

  /** A dog barks: its head snaps up and sound arcs leave its mouth. */
  bark(dog: number): void {
    const rig = this.dogs[dog]
    if (!rig || !rig.root.visible) return
    rig.bark = 0.35
    const head = new Vector3(0.75, 0.85, 0).applyMatrix4(rig.root.matrixWorld)
    this.spawnFx(this.barkMap, '#ffffff', head, 0.45, 0.9, 1.2, 0.5)
  }

  private spawnFx(map: Texture, colour: string, at: Vector3, life: number, from: number, grow: number, rise: number): void {
    const slot = this.fx.find((f) => f.age >= f.life) ?? this.fx[0]
    const material = slot.sprite.material as SpriteMaterial
    material.map = map
    material.color.set(colour)
    material.needsUpdate = true
    slot.sprite.position.copy(at)
    slot.sprite.visible = true
    slot.age = 0
    slot.life = life
    slot.from = from
    slot.grow = grow
    slot.rise = rise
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
    this.skyMaterial.uniforms.top.value.copy(light.skyTop)
    this.skyMaterial.uniforms.horizon.value.copy(light.sky)
    this.sky.position.copy(this.camera.position)
    this.fog.color.copy(light.sky)
    this.hemi.color.copy(light.hemiSky)
    this.hemi.groundColor.copy(light.hemiGround)
    this.hemi.intensity = light.hemiPower
    this.sun.color.copy(light.sun)
    this.sun.intensity = light.sunPower
    // The sun crosses from the east (left) in the morning to the west in the evening, low at both ends.
    const arc = Math.PI * (0.08 + f * 0.84)
    this.sun.position.set(-Math.cos(arc) * 200 + this.camera.position.x, Math.sin(arc) * 160 + 30, 40 + this.camera.position.z)
    this.sun.target.position.set(this.camera.position.x, 0, this.camera.position.z - 60)
    const evening = Math.min(1, Math.max(0, (f - GOLDEN_AT) / (DUSK_AT - GOLDEN_AT)))
    this.penLight.intensity = evening * 60
    this.penGlow.visible = evening > 0
    ;(this.penGlow.material as SpriteMaterial).opacity = evening * (0.75 + 0.2 * Math.sin(now * 3))
    this.windowGlow.visible = evening > 0
    ;(this.windowGlow.material as SpriteMaterial).opacity = evening * 0.8
    // The enemy rim pulses a little so a wolf reads at a glance even in the warm evening light.
    this.wolfMaterial.rimStrength.value = 1.2 + (reduceMotion ? 0 : 0.35 * Math.sin(now * 6))

    if (this.frameNo % 3 === 0) {
      this.placeTufts(false)
      this.paintGrass(false)
    }

    // Chimney smoke: soft puffs rising and fading, drifting with the evening breeze.
    for (const s of this.smoke) {
      s.age += dt / 6
      if (s.age >= 1) s.age -= 1
      s.sprite.position.set(this.smokeFrom.x + s.age * 3, this.smokeFrom.y + s.age * 7, this.smokeFrom.z - s.age * 1.5)
      s.sprite.scale.setScalar(0.9 + s.age * 3)
      ;(s.sprite.material as SpriteMaterial).opacity = Math.sin(s.age * Math.PI) * 0.55
    }

    // Flock.
    const m = new Matrix4()
    const q = new Quaternion()
    const hq = new Quaternion()
    const tilt = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const zAxis = new Vector3(0, 0, 1)
    const pos = new Vector3()
    const scl = new Vector3()
    const legQ = new Quaternion()
    const tint = new Color()
    let n = 0
    let legs = 0
    let shadows = 0
    let bells = 0
    for (const s of state.sheep) {
      if (s.state === 'gone') continue
      const speed = Math.hypot(s.vx, s.vy)
      this.phase[s.id] += dt * (2 + speed * 3.4)
      const ph = this.phase[s.id]
      // Up to a full fleece the sheep swell fast; the alpine meadow's extra wool adds a little more.
      const size = (0.72 + Math.min(1, s.wool) * 0.42 + Math.max(0, s.wool - 1) * 0.3) * SHEEP_SCALE
      const bob = reduceMotion ? 0 : Math.abs(Math.sin(ph)) * Math.min(0.12, speed * 0.04)
      const hip = 0.42 * SHEEP_SCALE
      const bodyY = hip + 0.32 * size + bob
      const x = s.x - W / 2
      const z = s.y - L / 2
      const turn = -s.heading
      q.setFromAxisAngle(up, turn)
      // A slight roll with the stride makes the walk read as a waddle.
      tilt.setFromAxisAngle(new Vector3(1, 0, 0), reduceMotion ? 0 : Math.sin(ph) * Math.min(0.08, speed * 0.03))
      m.compose(pos.set(x, bodyY, z), q.clone().multiply(tilt), scl.set(size, size * 0.92, size))
      this.fleece.setMatrixAt(n, m)
      this.fleece.setColorAt(n, tint.copy(SHORN).lerp(FULL, Math.min(1, s.wool)))
      // Head: down in the grass while grazing, looking round when standing, steady when walking.
      const graze = s.grazing ? 1 : 0
      const cos = Math.cos(s.heading)
      const sin = Math.sin(s.heading)
      const hx = 0.5 * size + 0.08 + graze * 0.1
      const hy = bodyY + 0.14 * size - graze * (bodyY - 0.32)
      const idle = speed < 0.3 && !s.grazing ? 1 : 0
      const yaw = reduceMotion ? 0 : idle * Math.sin(now * 0.6 + s.id * 1.7) * 0.6 + (s.grazing ? Math.sin(now * 0.9 + s.id) * 0.25 : 0)
      const pitch = graze * -0.9 + (s.grazing && !reduceMotion ? Math.sin(ph * 2.5) * 0.08 : 0)
      hq.setFromAxisAngle(up, turn + yaw).multiply(legQ.setFromAxisAngle(zAxis, pitch))
      const headScale = SHEEP_SCALE * 1.05
      m.compose(pos.set(x + cos * hx, hy, z + sin * hx), hq, scl.set(headScale, headScale, headScale))
      this.heads.setMatrixAt(n, m)
      if (s.kind === 'leader') {
        m.compose(pos.set(x + cos * (hx - 0.05), hy - 0.22, z + sin * (hx - 0.05)), q, scl.set(1, 1, 1))
        this.bell.setMatrixAt(bells++, m)
      }
      const swing = reduceMotion ? 0 : Math.sin(ph) * Math.min(0.7, speed * 0.25)
      for (let k = 0; k < 4; k++) {
        const lx = (k < 2 ? 0.34 : -0.34) * size
        const lz = k % 2 === 0 ? 0.2 * size : -0.2 * size
        const a = (k === 0 || k === 3 ? 1 : -1) * swing
        legQ.setFromAxisAngle(zAxis, a)
        const rot = q.clone().multiply(legQ)
        const legTop = bodyY - 0.28 * size
        m.compose(pos.set(x + cos * lx - sin * lz, legTop, z + sin * lx + cos * lz), rot, scl.set(SHEEP_SCALE, legTop, SHEEP_SCALE))
        this.legs.setMatrixAt(legs++, m)
      }
      m.compose(pos.set(x, 0.03, z), q, scl.set(2.1 * size, 1, 1.5 * size))
      this.shadows.setMatrixAt(shadows++, m)
      n++
    }
    this.fleece.count = n
    this.heads.count = n
    this.legs.count = legs
    this.bell.count = bells
    for (const mesh of [this.fleece, this.heads, this.legs, this.bell]) mesh.instanceMatrix.needsUpdate = true
    if (this.fleece.instanceColor) this.fleece.instanceColor.needsUpdate = true

    // Shepherd: walks, turns into his heading, swings the crook at a wolf.
    const sh = state.shepherd
    const walk = Math.hypot(sh.vx, sh.vy)
    let dHeading = sh.heading - this.lastHeading
    while (dHeading > Math.PI) dHeading -= Math.PI * 2
    while (dHeading < -Math.PI) dHeading += Math.PI * 2
    this.lastHeading = sh.heading
    const swingProgress = sh.swing > 0 ? 1 - sh.swing / SWING_SECONDS : 0
    this.shepherd.root.position.set(sh.x - W / 2, 0, sh.y - L / 2)
    // He turns into a new direction over a few frames rather than snapping round.
    let turnBy = sh.heading - this.shownHeading
    while (turnBy > Math.PI) turnBy -= Math.PI * 2
    while (turnBy < -Math.PI) turnBy += Math.PI * 2
    this.shownHeading += turnBy * (reduceMotion || sh.swing > 0 ? 1 : Math.min(1, dt * 12))
    this.shepherd.root.rotation.y = -this.shownHeading
    this.shepherd.pose(walk, dt, swingProgress, dt > 0 ? dHeading / dt : 0, now, reduceMotion)
    m.compose(pos.set(sh.x - W / 2, 0.03, sh.y - L / 2), q.identity(), scl.set(1.6, 1, 1.6))
    this.shadows.setMatrixAt(shadows++, m)
    this.lanternGlow.visible = evening > 0
    this.lanternGlow.position.set(sh.x - W / 2 + Math.sin(sh.heading) * 0.5, 0.9, sh.y - L / 2 - Math.cos(sh.heading) * 0.5)
    ;(this.lanternGlow.material as SpriteMaterial).opacity = evening * 0.5
    this.lanternGlow.scale.setScalar(1.4 + evening * 1.2)

    // Selection ring, the destination (a ghost figure standing where he will stop) and the path to it.
    const pulse = reduceMotion ? 1 : 1 + 0.08 * Math.sin(now * 6)
    this.selectRing.visible = this.selected
    this.selectRing.position.set(sh.x - W / 2, 0.06, sh.y - L / 2)
    this.selectRing.scale.setScalar(1.25 * pulse)
    const dest = sh.chase < 0 ? sh.dest : null
    const ghostAt = dest ?? (this.selected && this.hover ? this.hover : null)
    this.ghost.root.visible = !!ghostAt
    this.destRing.visible = !!dest
    if (ghostAt) {
      const from = dest ? (sh.path.length > 1 ? sh.path[sh.path.length - 2] : sh) : sh
      const face = Math.atan2(ghostAt.y - from.y, ghostAt.x - from.x)
      this.ghost.root.position.set(ghostAt.x - W / 2, 0, ghostAt.y - L / 2)
      this.ghost.root.rotation.y = -face
      this.ghost.pose(0, dt, 0, 0, now, true)
    }
    if (dest) {
      this.destRing.position.set(dest.x - W / 2, 0.06, dest.y - L / 2)
      this.destRing.scale.setScalar(1.1 + (reduceMotion ? 0 : 0.25 * ((now * 1.5) % 1)))
      ;(this.destRing.material as MeshBasicMaterial).opacity = reduceMotion ? 0.9 : 0.95 - 0.6 * ((now * 1.5) % 1)
    }
    let dots = 0
    if (dest && sh.path.length) {
      let ax = sh.x
      let ay = sh.y
      let carry = (now * 2.2) % 1.4
      for (const p of sh.path) {
        const len = Math.hypot(p.x - ax, p.y - ay)
        for (let d = 1.4 - carry; d < len - 0.6 && dots < PATH_DOTS; d += 1.4) {
          m.makeTranslation(ax + ((p.x - ax) * d) / len - W / 2, 0.05, ay + ((p.y - ay) * d) / len - L / 2)
          this.pathDots.setMatrixAt(dots++, m)
        }
        carry = 0
        ax = p.x
        ay = p.y
      }
    }
    this.pathDots.count = dots
    this.pathDots.instanceMatrix.needsUpdate = true

    // Dogs: run, trot, sit when there is nothing to do, bark.
    state.dogs.forEach((dog, i) => {
      const rig = this.dogs[i]
      rig.root.visible = true
      const v = Math.hypot(dog.vx, dog.vy)
      this.dogStill[i] = v < 0.5 ? this.dogStill[i] + dt : 0
      const mode: CanineMode = this.dogStill[i] > 0.6 ? 'sit' : 'move'
      rig.root.position.set(dog.x - W / 2, 0, dog.y - L / 2)
      rig.root.rotation.y = -dog.heading
      rig.pose(mode, v, dt, now, reduceMotion)
      rig.root.updateMatrixWorld()
      m.compose(pos.set(dog.x - W / 2, 0.03, dog.y - L / 2), q.identity(), scl.set(1.4, 1, 1.0))
      this.shadows.setMatrixAt(shadows++, m)
    })
    for (let i = state.dogs.length; i < MAX_DOGS; i++) this.dogs[i].root.visible = false

    // Wolves: during the warning the eyes glow at the forest edge; all of them carry the red enemy ring.
    for (let i = 0; i < MAX_WOLVES; i++) {
      const wolf = state.wolves[i]
      const rig = this.wolves[i]
      const eyes = this.eyes[i]
      const ring = this.wolfRings[i]
      const glow = this.wolfGlows[i]
      if (!wolf || wolf.state === 'waiting') {
        rig.root.visible = eyes.visible = ring.visible = glow.visible = false
        continue
      }
      rig.root.visible = ring.visible = glow.visible = true
      const v = Math.hypot(wolf.vx, wolf.vy)
      const mode: CanineMode =
        wolf.state === 'warning' ? 'watch' : wolf.state === 'fleeing' ? (wolf.hit > 0.45 ? 'stunned' : 'flee') : wolf.state === 'stalking' && v < 9.5 ? 'stalk' : 'move'
      const still = mode === 'watch' || mode === 'stunned'
      rig.root.position.set(wolf.x - W / 2, 0, wolf.y - L / 2)
      rig.root.rotation.y = -wolf.heading
      rig.pose(mode, still ? 0 : v, dt, now, reduceMotion)
      rig.root.updateMatrixWorld()
      const warn = wolf.state === 'warning'
      const beat = reduceMotion ? 1 : 1 + 0.12 * Math.sin(now * 8 + i)
      ring.position.set(wolf.x - W / 2, 0.07, wolf.y - L / 2)
      ring.scale.setScalar(1.5 * beat)
      glow.position.set(wolf.x - W / 2, 0.05, wolf.y - L / 2)
      glow.scale.setScalar(4.2 * beat)
      ;(ring.material as MeshBasicMaterial).opacity = wolf.state === 'fleeing' ? 0.45 : 0.9
      eyes.visible = warn || wolf.state === 'stalking'
      const pulseEyes = warn ? 1 + 0.35 * Math.sin(now * 10) : 1
      eyes.position.set(wolf.x - W / 2 + Math.cos(wolf.heading) * 1.0, 1.0, wolf.y - L / 2 + Math.sin(wolf.heading) * 1.0)
      eyes.scale.set(1.3 * pulseEyes * (warn ? 1.6 : 1), 0.65 * pulseEyes * (warn ? 1.6 : 1), 1)
      ;(eyes.material as SpriteMaterial).opacity = warn ? 0.95 : evening * 0.7
      m.compose(pos.set(wolf.x - W / 2, 0.03, wolf.y - L / 2), q.identity(), scl.set(2.2, 1, 1.3))
      this.shadows.setMatrixAt(shadows++, m)
    }
    this.shadows.count = shadows
    this.shadows.instanceMatrix.needsUpdate = true

    // The wolf the shepherd was sent after carries a target ring.
    const chased = sh.chase >= 0 ? state.wolves[sh.chase] : undefined
    this.chaseRing.visible = !!chased
    if (chased) {
      this.chaseRing.position.set(chased.x - W / 2, 0.08, chased.y - L / 2)
      this.chaseRing.scale.setScalar(2.3 + (reduceMotion ? 0 : 0.3 * Math.sin(now * 10)))
    }

    // Crook impacts: a burst star, a dust puff, little stars over the stunned wolf.
    for (let k = this.pendingBonks.length - 1; k >= 0; k--) {
      const b = this.pendingBonks[k]
      if (now < b.at) continue
      this.pendingBonks.splice(k, 1)
      const rig = this.wolves[b.wolf]
      if (!rig) continue
      const head = new Vector3(0.6, 1.0, 0).applyMatrix4(rig.root.matrixWorld)
      this.spawnFx(this.star, '#ffffff', head.clone().add(new Vector3(0, 0.5, 0)), 0.3, 0.8, 1.6, 0.6)
      this.spawnFx(this.dot, '#efe6d2', head.clone().setY(0.4), 0.7, 1.5, 2.5, 0.6)
      this.spawnFx(this.star, '#ffe07a', head.clone().add(new Vector3(0, 0.7, 0)), 0.6, 0.5, 0.2, 1.1)
    }
    for (const e of this.fx) {
      if (e.age >= e.life) continue
      e.age += dt
      const t = Math.min(1, e.age / e.life)
      e.sprite.position.y += dt * e.rise
      e.sprite.scale.setScalar(e.from + e.grow * t)
      ;(e.sprite.material as SpriteMaterial).opacity = 1 - t * t
      if (e.age >= e.life) e.sprite.visible = false
    }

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
