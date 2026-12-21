import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CircleGeometry,
  GreaterDepth,
  TorusGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  Group,
  Fog,
  HemisphereLight,
  InstancedMesh,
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
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three'
import { BRIDGE_WIDTH, BRIDGES, DUSK_AT, FOREST_MARGIN, GOLDEN_AT, PEN, STREAM_HALF, TILE, VALLEY_LENGTH, VALLEY_WIDTH } from '../logic/config.ts'
import { dayFraction, type DayState } from '../logic/day.ts'
import { seeded } from '../logic/rng.ts'
import { KIND, streamAt, type Valley } from '../logic/valley.ts'
import type { Buildings, BuildingId, CosmeticId } from '../logic/salas.ts'
import { buildLevelProps, buildSalas, salasSpot, type LevelProps } from './salas3d.ts'
import { bellGeometry, bridgeGeometry, fleeceGeometry, legGeometry, postGeometry, railGeometry, sheepHeadGeometry } from './models.ts'
export { loadCharacterModels } from './characters.ts'
import { CharacterFactory, type CanineFigure, type CharacterModels, type ShepherdFigure } from './characters.ts'
import { ShepherdRig, dogRig, rimMaterial, wolfRig, type CanineMode, type RimMaterial } from './rigs.ts'
import { DOG_SCALE, SHEEP_SCALE, SHEPHERD_SCALE, WOLF_SCALE } from './scale.ts'
import { artTexture, homePinTexture, woolFleece } from './look2.ts'
import { cardMesh, dataTexture, groundMaterial, hillsMesh, paintTextures, paintUniforms, streamMesh, sunGlowMesh, type Card, type PaintUniforms, type Sprite as CardSprite } from './paint.ts'
import { barkTexture, eyesTexture, plusWoolTexture, softDot, starTexture } from './textures.ts'

/** Texels per grass tile along each side: enough for flowers and noise, few enough to upload often. */
const TEXELS = 4
const MAX_SHEEP = 48
const MAX_DOGS = 3
const MAX_LAMBS = 4
/** v1: sheep closer than this to the shepherd are drawn see-through (screen-door), so he never hides in the flock. */
const SEE_THROUGH = 2.8
const MAX_WOLVES = 4
const PUFFS = 14
const PATH_DOTS = 48
/** Red dashes of the pursuit line from the shepherd to the wolf he runs after. */
const CHASE_DASHES = 64
const DASH = 1.1
const DASH_GAP = 0.75
const SWING_SECONDS = 0.55
/** look2: the two big field rocks nearest the way up to the stream carry the tourist mark (captures find them too). */
export function markedRocks(rocks: readonly { x: number; y: number; r: number }[]): number[] {
  const at = (i: number) => Math.hypot(rocks[i].x - MARK_TRAIL.x, rocks[i].y - MARK_TRAIL.y)
  return [...rocks.keys()].filter((i) => rocks[i].r > 1.2).sort((a, b) => at(a) - at(b)).slice(0, 2)
}
const MARK_TRAIL = { x: 100, y: 80 }
/** look2: the far cabin in a clearing at the head of the valley (valley metres, beyond the forest margin). */
const FAR_CABIN = { x: 124, y: -6 }

interface Light {
  at: number
  skyTop: string
  sky: string
  sun: string
  sunPower: number
  hemiSky: string
  hemiGround: string
  hemiPower: number
  /** painted: the light on the painted art (cards, ground, stream, hills), a multiplier. */
  paint: string
  /** painted: the haze in the distance. */
  haze: string
}

/**
 * The day's light, keyed by day fraction: a warm golden afternoon (Petr's reference) through the day, then a
 * bright blue dusk (never a dark screen). The figures are lit by the sun and the sky light; the painted art,
 * which carries its own light, only takes the `paint` tint, so both stay in one picture.
 */
const LIGHT: readonly Light[] = [
  { at: 0, skyTop: '#7fb4e6', sky: '#f4e6c8', sun: '#ffdcaa', sunPower: 2.5, hemiSky: '#dfe8f2', hemiGround: '#8a9868', hemiPower: 1.25, paint: '#fff8ee', haze: '#c9dbd2' },
  { at: 0.3, skyTop: '#78b0e4', sky: '#f6e0b8', sun: '#ffd498', sunPower: 2.6, hemiSky: '#e2e6ee', hemiGround: '#8e9862', hemiPower: 1.2, paint: '#fff4e2', haze: '#cddbcc' },
  { at: GOLDEN_AT, skyTop: '#86acdc', sky: '#fcd8a4', sun: '#ffc47a', sunPower: 2.6, hemiSky: '#e8e2e4', hemiGround: '#929462', hemiPower: 1.15, paint: '#ffe6c2', haze: '#e0d6bc' },
  { at: DUSK_AT, skyTop: '#8a9ad6', sky: '#f2c6aa', sun: '#ffe2c4', sunPower: 1.6, hemiSky: '#dcdff0', hemiGround: '#76847a', hemiPower: 1.25, paint: '#d8cbd6', haze: '#c9c2d6' },
  { at: 0.86, skyTop: '#5f6fb8', sky: '#c3b2dc', sun: '#dcdcec', sunPower: 1.3, hemiSky: '#d0d6f2', hemiGround: '#6a7a8a', hemiPower: 1.2, paint: '#a6acd8', haze: '#a4a8cc' },
  { at: 1, skyTop: '#3e4d94', sky: '#93a2d8', sun: '#c4ccff', sunPower: 1.0, hemiSky: '#b8c4f2', hemiGround: '#5a6a84', hemiPower: 1.15, paint: '#8088c0', haze: '#7f88b8' },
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
    paint: mix(a.paint, b.paint),
    haze: mix(a.haze, b.haze),
  }
}

/**
 * painted: grass tints, multipliers on the painted meadow tile (stored halved in the grass texture). Plain grass
 * is a little sun-bleached, the good meadows deep and juicy, the grazed turf goes yellow-brown and greens again as
 * it regrows.
 */
const T_POOR = [1.02, 0.97, 0.74] as const
const T_GOOD = [0.9, 0.97, 0.78] as const
const T_LUSH = [0.74, 0.9, 0.66] as const
const T_CLOVER = [0.72, 0.9, 0.74] as const
const T_ALPINE = [0.96, 0.98, 0.7] as const
const T_FOREST = [0.78, 0.86, 0.7] as const
const T_GRAZED = [1.5, 1.02, 0.4] as const
const SHORN = new Color('#dcd7cd')
/** painted: a warm cream fleece, as in the reference (not paper white). */
const FULL = new Color('#ffeccc')
/** v1: a village sheep's fleece is a little grey (lent sheep, half-price wool). */
const VILLAGE = new Color('#d9d6de')
const LAMB = new Color('#fffaf0')
const HAT_TINT: Partial<Record<CosmeticId, string>> = { hatBlack: '#3a3634', hatStraw: '#e6c46e', hatGreen: '#3f7a2d' }
const SHIRT_TINT: Partial<Record<CosmeticId, string>> = { cloakBlue: '#3c6fb0', cloakOchre: '#d08a2a' }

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
  /** Salaš (Dec 2026): the pen is the yard now; hide the home pin and its ring over the old gate. */
  noPen = false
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
  /** painted: per texel the grass tint (rgb, halved) and the grass left (a); the static detail mask. */
  private grassTexture: DataTexture | null = null
  private detailTexture: DataTexture | null = null
  private grassData: Uint8Array = new Uint8Array(0)
  private texelNoise: Float32Array = new Float32Array(0)
  private drawnGrass: Uint8Array = new Uint8Array(0)
  private frameNo = 0

  private readonly toon: MeshToonMaterial
  /** painted: the shared textures and uniforms of the painted art; the static cards (forest, cabins, stream stones). */
  private readonly paint = paintTextures()
  private readonly pu: PaintUniforms = paintUniforms()
  private readonly lite = { value: 0 }
  private readonly staticCards: Card[] = []
  private readonly hills: Mesh
  /** painted: the low sun's warm glow over the top-left of the frame (one additive screen quad). */
  private readonly sunGlow: Mesh
  private readonly tmpForward = new Vector3()
  private readonly tmpUp = new Vector3()
  private cards: Mesh | null = null
  private flora: Mesh | null = null
  private sceneryShadows: InstancedMesh
  private readonly homePin: Sprite
  private readonly homeRing: Mesh
  private readonly farSmoke: { sprite: Sprite; age: number }[] = []
  private readonly farSmokeFrom = new Vector3()
  /** look2: the fleece texture, off on the lowest quality rung (three lookups a pixel). */
  private readonly woolOn = { value: 1 }
  private readonly figure: RimMaterial
  private readonly wolfMaterial: RimMaterial
  private readonly fleece: InstancedMesh
  private readonly heads: InstancedMesh
  private readonly legs: InstancedMesh
  private readonly bell: InstancedMesh
  private readonly shadows: InstancedMesh
  private shepherd: ShepherdFigure
  private ghost: ShepherdFigure
  private readonly ghostMaterial: RimMaterial
  /** Wolf materials whose red rim pulses: the procedural wolf's, then the glTF wolf's once it is in. */
  private wolfRims: RimMaterial[] = []
  private readonly selectRing: Mesh
  private readonly destRing: Mesh
  private readonly pathDots: InstancedMesh
  private readonly lanternGlow: Sprite
  private readonly dogs: CanineFigure[] = []
  private readonly dogStill = new Float32Array(MAX_DOGS)
  private readonly wolves: CanineFigure[] = []
  private readonly wolfRings: Mesh[] = []
  private readonly wolfGlows: Mesh[] = []
  private readonly eyes: Sprite[] = []
  private readonly chaseRing: Mesh
  private readonly chaseDashes: InstancedMesh
  private readonly penLight = new PointLight('#ffb35c', 0, 40, 1.6)
  /** v1 shepherd visibility: a soft ochre halo on the ground, an ochre silhouette where the flock hides him. */
  private readonly halo: Mesh
  private readonly xray = new MeshBasicMaterial({ color: '#f08a1c', transparent: true, opacity: 0.62, depthFunc: GreaterDepth, depthWrite: false, fog: false })
  private readonly sheepMaterial: RimMaterial
  private readonly seeThrough = { value: new Vector3(0, 0, 0) }
  private readonly lambRings: Mesh[] = []
  private readonly ramRibbon: Mesh
  private readonly bellMaterial: MeshLambertMaterial
  private salas: Object3D | null = null
  private props: LevelProps | null = null
  private factory: CharacterFactory | null = null
  private looks: { hat: string | null; shirt: string | null } = { hat: null, shirt: null }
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
  private readonly plusWool: Texture = plusWoolTexture()
  /** Per sheep: seconds since its fleece last puffed up a step (drives the pop), and sheep waiting for a sparkle. */
  private readonly woolPop = new Float32Array(MAX_SHEEP).fill(9)
  private readonly pendingWool: number[] = []
  private readonly barkMap: Texture = barkTexture()
  private readonly phase = new Float32Array(MAX_SHEEP)
  private lastNow = 0
  private lastHeading = 0
  private shownHeading = -Math.PI / 2
  /** Set by the app: the shepherd is selected (gold ring), and where the pointer hovers (ghost preview). */
  selected = false
  hover: { x: number; y: number } | null = null
  /** Where the camera looks on the ground and how far back it is (the shadow box and the haze follow them). */
  private readonly lookAt = new Vector3()
  private viewDistance = 46
  private vegetation = 1
  /** Milliseconds the last renderer.render() call held the main thread (with software GL that includes rasterising). */
  drawMs = 0

  constructor(canvas: HTMLCanvasElement, keepFrames: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: (devicePixelRatio || 1) < 1.5, powerPreference: 'high-performance', preserveDrawingBuffer: keepFrames })
    // Draw calls and triangles summed over every pass of a frame (shadow map, world, shepherd), reset per frame.
    this.renderer.info.autoReset = false
    this.scene.fog = this.fog
    this.scene.add(this.hemi, this.sun, this.sun.target, this.valleyGroup, this.penLight)
    // painted: no shadow map. The painted art carries its own light; every figure and card gets a soft painted
    // contact shadow (blobs), which is what the reference shows and costs no shadow pass.
    this.renderer.shadowMap.enabled = false
    this.sun.castShadow = false
    this.toon = new MeshToonMaterial({ vertexColors: true, gradientMap: rimMaterial('#000000', 0).gradientMap })
    this.figure = rimMaterial('#fff1d6', 0.28)
    // Thin red edge only: the wolf's body must read first, the enemy red second.
    this.wolfMaterial = rimMaterial('#ff2a14', 1.1, { power: 4.5 })
    const wolfEyes = new MeshBasicMaterial({ vertexColors: true })
    const cloak = rimMaterial('#fff1d6', 0.2, { doubleSided: true })
    const ghostMaterial = rimMaterial('#fff3b0', 0.9, { transparent: true, opacity: 0.42 })
    this.ghostMaterial = ghostMaterial
    this.wolfRims = [this.wolfMaterial]

    // Sky: a gradient dome from the zenith to a hazy horizon that matches the fog.
    this.skyMaterial = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new Color() }, horizon: { value: new Color() }, sunDir: { value: new Vector3(0, 0.3, -1).normalize() }, glow: { value: new Color('#ffd9a0') } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // Look pass: a warm glow round the sun (top left in the default view).
      fragmentShader: 'uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 glow; varying vec3 vDir;\nvoid main() {\n  float h = clamp(vDir.y * 2.2, 0.0, 1.0);\n  vec3 c = mix(horizon, top, pow(h, 0.8));\n  float s = max(dot(normalize(vDir), sunDir), 0.0);\n  c += glow * (pow(s, 5.0) * 0.45 + pow(s, 90.0) * 0.9);\n  gl_FragColor = vec4(c, 1.0);\n  #include <colorspace_fragment>\n}',
    })
    this.sky = new Mesh(new SphereGeometry(520, 24, 12), this.skyMaterial)
    this.sky.renderOrder = -3
    this.scene.add(this.sky)
    this.hills = hillsMesh(this.paint.hills, this.pu)
    this.sunGlow = sunGlowMesh()
    this.scene.add(this.hills, this.sunGlow)

    // v1: the sheep's own material, which leaves out every other pixel near the shepherd (no sorting needed).
    const seeThrough = (material: RimMaterial, key: string) => {
      const rimCompile = material.onBeforeCompile
      material.customProgramCacheKey = () => key
      material.onBeforeCompile = (shader, renderer) => {
        rimCompile.call(material, shader, renderer)
        shader.uniforms.seeThrough = this.seeThrough
        shader.vertexShader = `varying vec3 vSheepWorld;\n${shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvSheepWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvSheepWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif')}`
        shader.fragmentShader = `uniform vec3 seeThrough;\nvarying vec3 vSheepWorld;\n${shader.fragmentShader.replace('void main() {', `void main() {\n  if (seeThrough.z > 0.5 && distance(vSheepWorld.xz, seeThrough.xy) < ${SEE_THROUGH.toFixed(1)} && vSheepWorld.z > seeThrough.y - 0.8 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 1.0) discard;`)}`
      }
      return material
    }
    this.sheepMaterial = seeThrough(rimMaterial('#fff1d6', 0.28), 'rim-sheep-see-through')
    // look2: the fleece has its own material with the painted wool texture (tri-planar, see look2.ts).
    const fleeceMaterial = seeThrough(rimMaterial('#fff1d6', 0.32), 'rim-fleece-see-through')
    woolFleece(fleeceMaterial, artTexture('wool.webp'), this.woolOn)
    // painted: painted wool is bright cream even in its shade.
    fleeceMaterial.emissive.set('#3a3126')
    this.fleece = new InstancedMesh(fleeceGeometry(), fleeceMaterial, MAX_SHEEP + MAX_LAMBS)
    this.heads = new InstancedMesh(sheepHeadGeometry(), this.sheepMaterial, MAX_SHEEP + MAX_LAMBS)
    this.legs = new InstancedMesh(legGeometry(), this.sheepMaterial, (MAX_SHEEP + MAX_LAMBS) * 4)
    this.bellMaterial = new MeshLambertMaterial({ color: '#ffffff', vertexColors: true })
    this.bell = new InstancedMesh(bellGeometry(), this.bellMaterial, 1)
    for (let i = 0; i < MAX_SHEEP + MAX_LAMBS; i++) this.fleece.setColorAt(i, FULL)
    const shadowMaterial = new MeshBasicMaterial({ map: this.dot, color: '#1f3412', transparent: true, opacity: 0.55, depthWrite: false })
    this.shadows = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMaterial, MAX_SHEEP + MAX_LAMBS + 2 + MAX_DOGS + MAX_WOLVES)
    this.shadows.renderOrder = 1
    this.fleece.name = 'sheep'
    this.heads.name = 'sheep'
    this.legs.name = 'sheep'
    this.shadows.name = 'blob-shadows'
    for (const m of [this.fleece, this.heads, this.legs, this.bell, this.shadows]) {
      m.frustumCulled = false
      m.count = 0
      this.scene.add(m)
    }

    this.shepherd = new ShepherdRig(this.figure, cloak)
    this.ghost = new ShepherdRig(ghostMaterial, ghostMaterial)
    this.shepherd.root.scale.setScalar(SHEPHERD_SCALE)
    this.ghost.root.scale.setScalar(SHEPHERD_SCALE)
    this.ghost.root.visible = false
    this.ghost.root.traverse((o) => (o.renderOrder = 3))
    this.scene.add(this.shepherd.root, this.ghost.root)
    this.toShepherdLayer(this.shepherd.root)
    // Lights reach the shepherd's own pass too (layer 1).
    for (const light of [this.hemi, this.sun, this.penLight]) {
      light.layers.enable(1)
      light.layers.enable(2)
    }
    // The flock is drawn last, on its own layer, so the shepherd's x-ray silhouette shows through trees and rocks
    // but never through the sheep (Petr: "pořád je průhledný mezi ovcemi").
    for (const m of [this.fleece, this.heads, this.legs, this.bell]) m.layers.set(2)
    // A soft ochre halo on the ground round him, always there, so the eye finds him first.
    this.halo = new Mesh(new RingGeometry(0.55, 1, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: this.dot, color: '#ffb347', transparent: true, opacity: 0.75, depthWrite: false }))
    this.halo.renderOrder = 2
    this.scene.add(this.halo)
    // The ram's red show ribbon, and pulsing rings round lost lambs.
    this.ramRibbon = new Mesh(new TorusGeometry(0.42, 0.13, 8, 18), new MeshLambertMaterial({ color: '#d6342b', emissive: '#6e1c16' }))
    this.ramRibbon.visible = false
    this.scene.add(this.ramRibbon)
    for (let i = 0; i < MAX_LAMBS; i++) {
      const ring = new Mesh(new RingGeometry(0.8, 1, 36).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffd25e', transparent: true, opacity: 0.9, depthWrite: false }))
      ring.renderOrder = 2
      ring.visible = false
      this.lambRings.push(ring)
      this.scene.add(ring)
    }
    const flat = (inner: number, colour: string, opacity: number) => {
      const m = new Mesh(new RingGeometry(inner, 1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false }))
      m.renderOrder = 2
      m.visible = false
      this.scene.add(m)
      return m
    }
    this.selectRing = flat(0.86, '#ffd75e', 0.9)
    this.destRing = flat(0.7, '#fff6d8', 0.9)
    this.chaseRing = flat(0.82, '#ff3b2a', 0.95)
    // A target mark on the wolf: four ticks round the ring, so it reads as "this one" and not as another wolf ring.
    for (let k = 0; k < 4; k++) {
      const tick = new Mesh(new PlaneGeometry(0.5, 0.16).rotateX(-Math.PI / 2), this.chaseRing.material)
      const a = (k * Math.PI) / 2
      tick.position.set(Math.cos(a) * 1.12, 0, Math.sin(a) * 1.12)
      tick.rotation.y = -a
      tick.renderOrder = 2
      this.chaseRing.add(tick)
    }
    this.chaseDashes = new InstancedMesh(new PlaneGeometry(DASH, 0.34).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ff3b2a', transparent: true, opacity: 0.9, depthWrite: false }), CHASE_DASHES)
    this.chaseDashes.renderOrder = 2
    this.chaseDashes.frustumCulled = false
    this.chaseDashes.count = 0
    this.scene.add(this.chaseDashes)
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
      rig.root.scale.setScalar(DOG_SCALE)
      rig.root.visible = false
      this.dogs.push(rig)
      this.scene.add(rig.root)
    }
    const eyeMap = eyesTexture()
    for (let i = 0; i < MAX_WOLVES; i++) {
      const rig = wolfRig(this.wolfMaterial, wolfEyes)
      rig.root.scale.setScalar(WOLF_SCALE)
      rig.root.visible = false
      this.wolves.push(rig)
      // Enemy marking, kept subtle: a thin red ring and a faint red glow on the ground under every wolf.
      const ring = new Mesh(new RingGeometry(0.84, 1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ff3b26', transparent: true, opacity: 0.8, depthWrite: false }))
      const glow = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: this.dot, color: '#ff3020', transparent: true, opacity: 0.3, depthWrite: false }))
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
    for (let i = 0; i < 28; i++) {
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
    // look2: the home pin over the gate and its golden ring on the ground (Petr's reference).
    this.homePin = new Sprite(new SpriteMaterial({ map: homePinTexture(), transparent: true, depthWrite: false }))
    this.homePin.center.set(0.5, 0)
    this.homePin.scale.set(2.1, 2.6, 1)
    this.homePin.renderOrder = 4
    this.homeRing = new Mesh(new RingGeometry(0.72, 1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffd34d', transparent: true, opacity: 0.85, depthWrite: false, blending: AdditiveBlending }))
    this.homeRing.renderOrder = 2
    this.scene.add(this.homePin, this.homeRing)
    for (let i = 0; i < 8; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: this.dot, color: '#f4efe8', transparent: true, depthWrite: false }))
      this.farSmoke.push({ sprite, age: i / 8 })
      this.scene.add(sprite)
    }
    // painted: soft contact shadows under the standing cards (trees, rocks, cabins), one draw call.
    this.sceneryShadows = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: this.dot, color: '#203a14', transparent: true, opacity: 0.38, depthWrite: false }), 1)
    this.sceneryShadows.name = 'card-shadows'
    this.sceneryShadows.renderOrder = 1
    this.sceneryShadows.frustumCulled = false
    this.sceneryShadows.count = 0
    this.scene.add(this.sceneryShadows)
    this.buildBackdrop()
  }

  /**
   * Swaps the procedural figures for the animated glTF characters. Called once the models have loaded; until
   * then (or if they never do) the procedural rigs play.
   */
  useModels(models: CharacterModels): void {
    const factory = new CharacterFactory(models, { colour: '#ff2a14', strength: 1.1, power: 4.5 })
    this.factory = factory
    factory.tint(this.looks.hat, this.looks.shirt)
    this.wolfRims = [this.wolfMaterial, ...(factory.wolfRimMaterials().filter((m) => 'rimStrength' in m) as RimMaterial[])]
    const swap = <T extends { root: Group }>(old: T, next: T, scale: number): T => {
      next.root.scale.setScalar(scale)
      next.root.traverse((o) => (o.castShadow = true))
      next.root.visible = old.root.visible
      this.scene.remove(old.root)
      this.scene.add(next.root)
      return next
    }
    this.shepherd = swap(this.shepherd, factory.shepherd(), SHEPHERD_SCALE)
    this.toShepherdLayer(this.shepherd.root)
    this.ghost = swap(this.ghost, factory.ghost(this.ghostMaterial), SHEPHERD_SCALE)
    this.ghost.root.traverse((o) => (o.renderOrder = 3))
    for (let i = 0; i < this.dogs.length; i++) this.dogs[i] = swap(this.dogs[i], factory.dog(), DOG_SCALE)
    for (let i = 0; i < this.wolves.length; i++) this.wolves[i] = swap(this.wolves[i], factory.wolf(), WOLF_SCALE)
    this.modelsInUse = true
  }

  /** True once the glTF characters replaced the procedural ones. */
  modelsInUse = false

  /** The shepherd is drawn in his own pass (layer 1): the x-ray silhouette needs the world's depth without him. */
  private toShepherdLayer(root: Object3D): void {
    root.traverse((o) => o.layers.set(1))
  }

  /** v1: the salaš buildings by the pen, at their tiers. */
  setSalas(b: Buildings): void {
    if (this.salas) {
      this.scene.remove(this.salas)
      this.salas.traverse((o) => (o instanceof Mesh || o instanceof InstancedMesh ? o.geometry.dispose() : undefined))
    }
    this.salas = buildSalas(b)
    this.scene.add(this.salas)
  }

  /** v1 looks: hat, vest and the bell ewe's golden bell. */
  setLooks(hat: CosmeticId | null, cloak: CosmeticId | null, goldBell: boolean): void {
    this.looks = { hat: (hat && HAT_TINT[hat]) ?? null, shirt: (cloak && SHIRT_TINT[cloak]) ?? null }
    this.factory?.tint(this.looks.hat, this.looks.shirt)
    this.bellMaterial.color.set(goldBell ? '#ffd23c' : '#ffffff')
    this.bellMaterial.emissive.set(goldBell ? '#7a4b10' : '#000000')
  }

  /** A burst of sparkles over a building just bought. */
  celebrate(id: BuildingId | null): void {
    const at = id ? salasSpot(id) : new Vector3(PEN.x1 + 8 - VALLEY_WIDTH / 2, 3, (PEN.y0 + PEN.y1) / 2 - VALLEY_LENGTH / 2)
    for (let k = 0; k < 6; k++) this.spawnFx(this.star, k % 2 ? '#ffe07a' : '#ffffff', at.clone().add(new Vector3((k - 2.5) * 0.9, k * 0.3, 0)), 0.9, 0.8, 1.6, 2.4)
  }

  /** A milk drop over a ewe whose udder just filled a quarter (clover). */
  milkUp(sheep: number): void {
    this.pendingMilk.push(sheep)
  }

  /** A red flash and a falling coin over a sheep in the neighbour's cabbage. */
  cabbageBite(sheep: number): void {
    this.pendingCabbage.push(sheep)
  }

  private readonly pendingMilk: number[] = []
  private readonly pendingCabbage: number[] = []

  setSize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    // Portrait sees a narrow strip: a wider lens keeps the flock and its edges in view.
    this.camera.fov = width < height ? 56 : 40
    this.camera.updateProjectionMatrix()
  }

  /**
   * painted: the static scenery as painted cards: the forest wall round the valley (broadleaves, birches and apple
   * trees on its edge, spruces behind), the far cabin in its clearing, the salaš cabin by the pen, the stones along
   * the painted stream and the bridges lying across it. The ground is one plane with the painted meadow shader.
   * Built once; the cards join the valley's own in one sorted mesh (prepare).
   */
  private buildBackdrop(): void {
    const W = VALLEY_WIDTH
    const L = VALLEY_LENGTH
    // The ground ends behind the forest belt (x −90 … W + 90, y −100 … L + 40); past it the painted hills show, so
    // the far fogged ground no longer draws a second, pale horizon under the painting (Petr: "dva horizonty").
    const ground = new Mesh(new PlaneGeometry(W + 180, L + 140).rotateX(-Math.PI / 2), groundMaterial(this.paint.grass, this.pu, this.lite))
    ground.position.set(0, 0, (-100 + L + 40) / 2 - L / 2)
    ground.name = 'ground'
    this.scene.add(ground)
    const rand = seeded(42)
    const cards = this.staticCards
    const tree = (x: number, y: number, depth: number, edge: boolean) => {
      const r = rand()
      let sprite: CardSprite
      let h: number
      if (edge) {
        if (r < 0.18) [sprite, h] = ['beech', 8 + rand() * 3.5]
        else if (r < 0.27) [sprite, h] = ['birch', 9 + rand() * 3]
        else if (r < 0.77) [sprite, h] = ['spruce', 10 + rand() * 5]
        else if (r < 0.94) [sprite, h] = ['spruceSmall', 5 + rand() * 2.5]
        else [sprite, h] = ['apple', 5 + rand() * 2]
      } else if (r < 0.7) [sprite, h] = ['spruce', 11 + rand() * 6]
      else if (r < 0.85) [sprite, h] = ['spruceSmall', 6 + rand() * 3]
      else [sprite, h] = ['beech', 9 + rand() * 4]
      // Deeper in the wood: a touch darker and cooler.
      const v = (0.84 + rand() * 0.14) * (1 - Math.min(1, depth / 40) * 0.22)
      cards.push({ sprite, x: x - W / 2, z: y - L / 2, height: h, flip: rand() < 0.5, tint: [v * 0.97, v, v * (1.0 + Math.min(1, depth / 50) * 0.06)], sway: sprite === 'birch' ? 0.25 : 0, fade: true, sink: 0.03 })
      if (edge && rand() < 0.35) cards.push({ sprite: rand() < 0.75 ? 'bush' : 'fern', x: x - W / 2 + (rand() - 0.5) * 4, z: y - L / 2 + 1.5 + rand() * 2, height: 1.5 + rand() * 1.2, flip: rand() < 0.5, fade: true })
    }
    const hutX = PEN.x1 + 8
    const outside = (x: number, y: number) => x < FOREST_MARGIN - 1 || x > W - FOREST_MARGIN + 1 || y < FOREST_MARGIN - 1 || y > L + 3
    const edgeDist = (x: number, y: number) => Math.max(FOREST_MARGIN - x, x - (W - FOREST_MARGIN), FOREST_MARGIN - y, y - L)
    for (let i = 0; i < 9000 && cards.length < 2600; i++) {
      // Dense in a 16 m belt round the valley, sparse behind it (the painted hills take over in the distance).
      const x = -80 + rand() * (W + 160)
      const y = -90 + rand() * (L + 110)
      if (!outside(x, y)) continue
      // Room by the salaš and the gate, so the pen is not walled in; a clearing for the far cabin.
      if (y > PEN.y0 - 6 && x > PEN.x0 - 10 && x < hutX + 26 && y < L + 12) continue
      // Salaš (Dec 2026): the camera stands south of the yard; no trees between it and the yard.
      if (y > L - 2 && x > PEN.x0 - 50 && x < PEN.x1 + 50 && y < L + 45) continue
      if (y < FOREST_MARGIN && y > FAR_CABIN.y - 18 && Math.abs(x - FAR_CABIN.x) < 20 - Math.max(0, FAR_CABIN.y - 6 - y) * 0.5) continue
      const depth = edgeDist(x, y)
      if (depth > 16 && rand() > 0.28) continue
      if (depth > 60) continue
      tree(x, y, depth, depth < 6)
    }
    // The far cabin, broadleaves beside it, its smoke.
    const cabinH = 10
    cards.push({ sprite: 'cabin', x: FAR_CABIN.x - W / 2, z: FAR_CABIN.y - L / 2, height: cabinH, sink: 0.12, fade: false })
    this.farSmokeFrom.set(FAR_CABIN.x - W / 2 + (0.235 - 0.5) * cabinH * (1328 / 902), (0.87 - 0.12) * cabinH, FAR_CABIN.y - L / 2)
    for (const [dx, dy, sp, h] of [
      [-15, -5, 'beech', 10],
      [14, -8, 'apple', 7],
      [-24, 1, 'birch', 11],
      [22, 0, 'beech', 9],
      [-9, 3, 'bush', 2.2],
      [10, 4, 'bush', 1.8],
    ] as const) cards.push({ sprite: sp, x: FAR_CABIN.x + dx - W / 2, z: FAR_CABIN.y + dy - L / 2, height: h, flip: dx > 0, fade: false })

    // The stream: a painted strip with soft wet banks; stones along both sides; the bridges lie across it.
    const line: Vector3[] = []
    for (let x = -60; x <= W + 60; x += 2) line.push(new Vector3(x - W / 2, 0, streamAt(x) - L / 2))
    this.scene.add(streamMesh(line, STREAM_HALF + 0.9, this.pu))
    for (let i = 0; i < 400; i++) {
      const x = FOREST_MARGIN - 6 + rand() * (W - 2 * FOREST_MARGIN + 12)
      if (BRIDGES.some((b) => Math.abs(b - x) < BRIDGE_WIDTH)) continue
      const side = rand() < 0.5 ? -1 : 1
      const y = streamAt(x) + side * (STREAM_HALF + 0.7 + rand() * 1.2)
      const h = 0.45 + rand() * rand() * 1.1
      cards.push({ sprite: 'boulder', x: x - W / 2, z: y - L / 2, height: h, flip: rand() < 0.5, sink: 0.06, tint: [0.92, 0.95, 0.95] })
      if (rand() < 0.3) cards.push({ sprite: rand() < 0.5 ? 'fern' : 'tuft', x: x - W / 2 + (rand() - 0.5) * 2, z: y - L / 2 + side * 0.8, height: 0.9 + rand() * 0.6, flip: rand() < 0.5, sway: 0.06 })
      if (cards.length > 3400) break
    }
    // Petr: the bridge drawn as a flat painted card looked odd; a real plank bridge across the stream instead.
    for (const x of BRIDGES) {
      const bridge = new Mesh(bridgeGeometry(), this.toon)
      const slope = Math.atan2(streamAt(x + 1) - streamAt(x - 1), 2)
      bridge.position.set(x - W / 2, 0, streamAt(x) - L / 2)
      bridge.rotation.y = Math.PI / 2 - slope
      bridge.scale.set(1.15, 1.15, BRIDGE_WIDTH / 2.2)
      bridge.castShadow = true
      this.scene.add(bridge)
    }

    // The salaš cabin beside the pen, with chimney smoke, a lit window at dusk and a lantern post at the gate.
    const hutH = 10
    // Salaš (Dec 2026): the cabin stands a little further east, clear of the dairy by the yard.
    const hutAt = new Vector3(hutX + 16 - W / 2, 0, (PEN.y0 + PEN.y1) / 2 - L / 2 + 2)
    cards.push({ sprite: 'cabin', x: hutAt.x, z: hutAt.z, height: hutH, sink: 0.12, fade: true })
    const hutW = hutH * (1328 / 902)
    this.smokeFrom.set(hutAt.x + (0.235 - 0.5) * hutW, (0.87 - 0.12) * hutH, hutAt.z)
    this.windowGlow.position.set(hutAt.x + (0.62 - 0.5) * hutW, (0.52 - 0.12) * hutH, hutAt.z + 0.3)
    const post = new Mesh(postGeometry(), this.toon)
    post.scale.set(1, 2.3, 1)
    const lamp = new Mesh(new SphereGeometry(0.28, 12, 8), new MeshLambertMaterial({ color: '#ffd27a', emissive: '#ffad3b', emissiveIntensity: 0.7 }))
    const gateX = (PEN.x0 + PEN.x1) / 2 - W / 2 - 6
    post.position.set(gateX, 0, PEN.y0 - L / 2 - 0.6)
    lamp.position.set(gateX, 3.35, PEN.y0 - L / 2 - 0.6)
    this.penLight.position.set(gateX, 4, PEN.y0 - L / 2 + 2)
    this.penGlow.position.set(gateX, 3.35, PEN.y0 - L / 2 - 0.6)
    const gateMid = (PEN.x0 + PEN.x1) / 2 - W / 2
    this.homePin.position.set(gateMid, 5.2, PEN.y0 - L / 2 - 1)
    this.homeRing.position.set(gateMid, 0.08, PEN.y0 - L / 2 - 2.5)
    this.scene.add(post, lamp)
  }

  /** Builds what changes per day: the grass and detail textures, the valley's cards (rocks, groves, flora), fences. */
  private prepare(valley: Valley): void {
    if (valley === this.valley) return
    this.valley = valley
    // Geometry is per valley; materials are shared (the toon, the props' palette) except the two card meshes'.
    for (const child of this.valleyGroup.children) child.traverse((o) => (o instanceof Mesh ? o.geometry.dispose() : undefined))
    for (const mesh of [this.cards, this.flora]) if (mesh) (mesh.material as ShaderMaterial).dispose()
    this.valleyGroup.clear()
    this.grassTexture?.dispose()
    this.detailTexture?.dispose()
    const W = valley.width
    const L = valley.length
    const tw = valley.cols * TEXELS
    const th = valley.rows * TEXELS
    this.grassData = new Uint8Array(tw * th * 4)
    this.texelNoise = new Float32Array(tw * th)
    const rand = seeded(7)
    for (let i = 0; i < tw * th; i++) this.texelNoise[i] = 0.95 + rand() * 0.08
    this.drawnGrass = new Uint8Array(valley.cols * valley.rows).fill(255)
    this.grassTexture = dataTexture(this.grassData, tw, th)
    this.paintGrass(true)
    this.detailTexture = dataTexture(this.paintDetail(valley, tw, th), tw, th)
    this.pu.grass.value = this.grassTexture
    this.pu.detail.value = this.detailTexture
    // World x/z → texture uv (texture rows run with world z).
    this.pu.grassBox.value.set(-W / 2, -L / 2, 1 / W, 1 / L)

    const cards: Card[] = [...this.staticCards]
    const flora: Card[] = []
    // Field rocks: the painted mossy boulder (the two nearest the trail up to the stream carry the tourist mark).
    const marked = new Set(markedRocks(valley.rocks))
    valley.rocks.forEach((rock, i) => {
      cards.push({ sprite: marked.has(i) ? 'boulderMarked' : 'boulder', x: rock.x - W / 2, z: rock.y - L / 2 + rock.r * 0.35, height: rock.r * 1.6, sink: 0.03, tint: [0.9, 0.92, 0.95], flip: !marked.has(i) && i % 2 === 1 })
      if (rand() < 0.7) flora.push({ sprite: rand() < 0.5 ? 'fern' : 'tuft', x: rock.x - W / 2 + (rand() - 0.5) * rock.r * 2, z: rock.y - L / 2 + rock.r * 0.8, height: 0.8 + rand() * 0.5, flip: rand() < 0.5, sway: 0.05, rank: rand() })
    })
    // Woodland groves round the core (the logic keeps bodies off their trunks), bushes at their feet.
    const groveRand = seeded(valley.trees.length * 13 + 1)
    for (const t of valley.trees) {
      const r = groveRand()
      const [sprite, h] = r < 0.36 ? (['beech', 7.5 + groveRand() * 2.5] as const) : r < 0.7 ? (['spruce', 9 + groveRand() * 4] as const) : r < 0.85 ? (['birch', 8.5 + groveRand() * 2.5] as const) : (['apple', 5.5 + groveRand() * 1.5] as const)
      const v = 0.94 + groveRand() * 0.12
      cards.push({ sprite, x: t.x - W / 2, z: t.y - L / 2, height: h, flip: groveRand() < 0.5, tint: [v, v, v], sway: sprite === 'birch' ? 0.2 : 0, fade: true, sink: 0.02 })
      if (groveRand() < 0.5) cards.push({ sprite: groveRand() < 0.7 ? 'bush' : 'fern', x: t.x - W / 2 + (groveRand() - 0.5) * 4, z: t.y - L / 2 + 1 + groveRand() * 2, height: 1.4 + groveRand() * 1.1, flip: groveRand() < 0.5, fade: true })
    }

    // Fences: posts every 2 m and two rails, one instanced mesh each (they are walls the flock meets).
    const posts: Matrix4[] = []
    const rails: Matrix4[] = []
    const q = new Quaternion()
    for (const f of valley.fences) {
      const dx = f.b.x - f.a.x
      const dy = f.b.y - f.a.y
      const len = Math.hypot(dx, dy)
      const n = Math.max(1, Math.round(len / 2))
      for (let i = 0; i <= n; i++) posts.push(new Matrix4().makeTranslation(f.a.x + (dx * i) / n - W / 2, 0.6, f.a.y + (dy * i) / n - L / 2))
      const angle = -Math.atan2(dy, dx)
      for (const h of [0.5, 1.0]) rails.push(new Matrix4().compose(new Vector3((f.a.x + f.b.x) / 2 - W / 2, h, (f.a.y + f.b.y) / 2 - L / 2), q.setFromAxisAngle(new Vector3(0, 1, 0), angle), new Vector3(len, 1, 1)))
    }
    const postMesh = new InstancedMesh(postGeometry(), this.toon, Math.max(1, posts.length))
    posts.forEach((p, i) => postMesh.setMatrixAt(i, p))
    postMesh.count = posts.length
    const railMesh = new InstancedMesh(railGeometry(), this.toon, Math.max(1, rails.length))
    rails.forEach((p, i) => railMesh.setMatrixAt(i, p))
    railMesh.count = rails.length
    postMesh.name = 'fence'
    railMesh.name = 'fence'
    this.valleyGroup.add(postMesh, railMesh)

    this.plantFlora(valley, flora, rand)
    // v1 level props: the cabbage field, herb bunches, the shortcut bridge.
    this.props = buildLevelProps(valley, this.toon)
    this.valleyGroup.add(this.props.group)

    this.cards = cardMesh(cards, this.paint.atlas, this.pu, true)
    this.cards.renderOrder = 2
    this.flora = cardMesh(flora, this.paint.atlas, this.pu, false)
    this.valleyGroup.add(this.cards, this.flora)
    // Soft contact shadows under everything that stands: offset towards the camera and right (the sun is low,
    // ahead and to the left).
    const standing = cards.filter((c) => !c.lie && c.sprite !== 'tuft' && c.sprite !== 'fern' && Math.abs(c.x) < W / 2 + 14 && c.z > -L / 2 - 24)
    if (this.sceneryShadows.instanceMatrix.count < standing.length) {
      this.scene.remove(this.sceneryShadows)
      const bigger = new InstancedMesh(this.sceneryShadows.geometry, this.sceneryShadows.material, standing.length)
      bigger.name = 'card-shadows'
      bigger.renderOrder = 1
      bigger.frustumCulled = false
      this.sceneryShadows = bigger
      this.scene.add(bigger)
    }
    const m = new Matrix4()
    const id = new Quaternion()
    standing.forEach((c, i) => {
      const w = Math.min(c.height * 0.9, c.sprite === 'cabin' ? c.height * 1.5 : c.height * 0.75)
      const big = c.sprite === 'cabin' ? 0.55 : 1
      m.compose(new Vector3(c.x + w * 0.12 * big, 0.02, c.z + w * 0.1 * big), id, new Vector3(w * 1.15, 1, w * 0.55))
      this.sceneryShadows.setMatrixAt(i, m)
    })
    this.sceneryShadows.count = standing.length
    this.sceneryShadows.instanceMatrix.needsUpdate = true
    this.setVegetation(this.vegetation)
  }

  /**
   * painted: the static ground detail mask (r trodden dirt: the pen, the cabbage field and the path from the gate
   * over the bridge to the far cabin; g the wet banks; b the forest floor round the valley).
   */
  private paintDetail(valley: Valley, tw: number, th: number): Uint8Array {
    const data = new Uint8Array(tw * th * 4)
    const W = valley.width
    const texel = W / tw
    const smooth = (a: number, b: number, t: number) => {
      const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
      return x * x * (3 - 2 * x)
    }
    const dirt = new Float32Array(tw * th)
    for (let j = 0; j < th; j++) {
      const y = (j + 0.5) * texel
      for (let i = 0; i < tw; i++) {
        const x = (i + 0.5) * texel
        const o = (j * tw + i) * 4
        const edge = Math.max(FOREST_MARGIN - x, x - (W - FOREST_MARGIN), FOREST_MARGIN - y)
        data[o + 2] = Math.round(255 * smooth(-3, 4, edge))
        const bank = Math.abs(y - streamAt(x))
        data[o + 1] = Math.round(200 * (1 - smooth(STREAM_HALF + 0.6, STREAM_HALF + 3.2, bank)))
        if (x > PEN.x0 + 0.5 && x < PEN.x1 - 0.5 && y > PEN.y0 + 0.5 && y < PEN.y1 - 0.5) dirt[j * tw + i] = 0.55
        const c = valley.cabbage
        if (c && x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1) dirt[j * tw + i] = 0.9
      }
    }
    // The trail: from the gate up the valley to the nearer bridge, then on to the far cabin (Catmull-Rom).
    const gate = (PEN.x0 + PEN.x1) / 2
    // The bridge east of the far cabin, so the trail comes down from the cabin over it as in the reference.
    const bridge = BRIDGES.reduce((best, b) => (Math.abs(b - FAR_CABIN.x - 30) < Math.abs(best - FAR_CABIN.x - 30) ? b : best), BRIDGES[0] as number)
    const sy = streamAt(bridge)
    const legs = [
      [
        [gate, PEN.y0 + 2],
        [gate, PEN.y0 - 3],
        [gate - 6, PEN.y0 - 40],
        [gate - 18, (PEN.y0 + sy) / 2 + 30],
        [bridge + 8, (PEN.y0 + sy) / 2 - 40],
        [bridge + 2, sy + 22],
        [bridge, sy + STREAM_HALF + 1],
        [bridge, sy],
      ],
      [
        [bridge, sy],
        [bridge, sy - STREAM_HALF - 1],
        [bridge + 6, sy - 12],
        [(bridge + FAR_CABIN.x) / 2, FAR_CABIN.y + 12],
        [FAR_CABIN.x - 3, FAR_CABIN.y + 4],
        [FAR_CABIN.x - 3, FAR_CABIN.y],
      ],
    ]
    for (const pts of legs) {
      for (let k = 0; k < pts.length - 1; k++) {
        const p0 = pts[Math.max(0, k - 1)]
        const p1 = pts[k]
        const p2 = pts[k + 1]
        const p3 = pts[Math.min(pts.length - 1, k + 2)]
        const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        for (let t = 0; t < 1; t += 0.25 / Math.max(1, len)) {
          const t2 = t * t
          const t3 = t2 * t
          const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3)
          const px = cr(p0[0], p1[0], p2[0], p3[0])
          const py = cr(p0[1], p1[1], p2[1], p3[1])
          const half = 0.9 + 0.25 * Math.sin(px * 0.7 + py * 0.3)
          const r = Math.ceil((half + 1) / texel)
          const ci = Math.floor(px / texel)
          const cj = Math.floor(py / texel)
          for (let dj = -r; dj <= r; dj++) {
            for (let di = -r; di <= r; di++) {
              const i = ci + di
              const j = cj + dj
              if (i < 0 || j < 0 || i >= tw || j >= th) continue
              const d = Math.hypot((i + 0.5) * texel - px, (j + 0.5) * texel - py)
              const v = 1 - smooth(half * 0.55, half + 0.8, d)
              if (v > dirt[j * tw + i]) dirt[j * tw + i] = v
            }
          }
        }
      }
    }
    for (let k = 0; k < tw * th; k++) data[k * 4] = Math.round(255 * dirt[k])
    return data
  }

  /**
   * painted: the flora cards. Wildflower drifts (lupins, daisies, buttercups, clover, mixed clumps) along the forest
   * edges, the stream and the rocks and out on the meadows, grass tufts and ferns; on the good meadows each kind
   * has its own blossom, and those shrink as the flock grazes the tile (the grass texture's alpha, in the shader).
   */
  private plantFlora(valley: Valley, flora: Card[], base: () => number): void {
    const W = valley.width
    const L = valley.length
    const rand = seeded(valley.rocks.length * 7 + 11 + Math.floor(base() * 5))
    const free = (x: number, y: number) => {
      if (x < FOREST_MARGIN - 3 || x > W - FOREST_MARGIN + 3 || y < FOREST_MARGIN - 4 || y > L) return false
      if (x > PEN.x0 - 2 && x < PEN.x1 + 2 && y > PEN.y0 - 3) return false
      if (Math.abs(y - streamAt(x)) < STREAM_HALF + 1.4) return false
      const c = valley.cabbage
      if (c && x > c.x0 - 1 && x < c.x1 + 1 && y > c.y0 - 1 && y < c.y1 + 1) return false
      return !valley.rocks.some((r) => Math.hypot(r.x - x, r.y - y) < r.r * 0.9)
    }
    const HEIGHT: Partial<Record<CardSprite, readonly [number, number]>> = {
      lupin: [1.25, 0.4],
      daisy: [0.8, 0.3],
      buttercup: [0.74, 0.25],
      clover: [0.7, 0.22],
      mixed: [1.05, 0.35],
      tuft: [0.85, 0.4],
      fern: [1.05, 0.4],
    }
    const place = (x: number, y: number, sprite: CardSprite, k = 1, grazeable = false) => {
      const [h0, dh] = HEIGHT[sprite] ?? [0.7, 0.3]
      flora.push({ sprite, x: x - W / 2, z: y - L / 2, height: (h0 + rand() * dh) * k, flip: rand() < 0.5, sway: sprite === 'tuft' || sprite === 'lupin' ? 0.07 : 0.04, grazeable, rank: rand(), sink: 0.05 })
    }
    // Drift centres: along the forest edges, by the stream and some out on the meadows.
    const centres: { x: number; y: number; r: number }[] = []
    for (let i = 0; i < 300; i++) {
      const edge = rand()
      const x = edge < 0.55 ? (rand() < 0.5 ? FOREST_MARGIN - 1 + rand() * 8 : W - FOREST_MARGIN + 1 - rand() * 8) : FOREST_MARGIN + rand() * (W - 2 * FOREST_MARGIN)
      centres.push({ x, y: FOREST_MARGIN + rand() * (L - FOREST_MARGIN - 6), r: 2.5 + rand() * 4.5 })
    }
    for (let x = FOREST_MARGIN; x < W - FOREST_MARGIN; x += 9) centres.push({ x, y: streamAt(x) + (rand() < 0.5 ? -1 : 1) * (STREAM_HALF + 2.2), r: 2.4 })
    for (const c of centres) {
      const n = Math.round(c.r * c.r * 0.75)
      const nearEdge = c.x < FOREST_MARGIN + 12 || c.x > W - FOREST_MARGIN - 12 || Math.abs(c.y - streamAt(c.x)) < 8
      const main: CardSprite = nearEdge && rand() < 0.5 ? 'lupin' : rand() < 0.45 ? 'daisy' : rand() < 0.5 ? 'buttercup' : 'mixed'
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2
        const d = Math.sqrt(rand()) * c.r
        const x = c.x + Math.cos(a) * d
        const y = c.y + Math.sin(a) * d
        if (!free(x, y)) continue
        const pick = rand()
        place(x, y, pick < 0.55 ? main : pick < 0.75 ? 'tuft' : pick < 0.88 ? 'daisy' : pick < 0.95 ? 'clover' : 'fern')
      }
    }
    // A sprinkle everywhere (the reference's meadow is never bare): small, low clumps and grass tufts out on the
    // open pasture (tall lupins stay in the drifts by the edges, so no flower hides a wolf).
    for (let i = 0; i < 6500; i++) {
      const x = FOREST_MARGIN + rand() * (W - 2 * FOREST_MARGIN)
      const y = FOREST_MARGIN + rand() * (L - FOREST_MARGIN)
      if (!free(x, y)) continue
      const pick = rand()
      place(x, y, pick < 0.26 ? 'daisy' : pick < 0.44 ? 'buttercup' : pick < 0.56 ? 'clover' : pick < 0.6 ? 'mixed' : 'tuft', 0.75)
    }
    // The good meadows bloom in their own colour; these shrink as the flock grazes them.
    for (let tile = 0; tile < valley.quality.length; tile++) {
      const qy = valley.quality[tile]
      const kind = valley.kind[tile]
      if (qy < 0.7 || kind === KIND.cabbage || rand() > (qy > 1 || kind !== KIND.grass ? 0.5 : 0.22)) continue
      const x = ((tile % valley.cols) + 0.2 + rand() * 0.6) * TILE
      const y = (Math.floor(tile / valley.cols) + 0.2 + rand() * 0.6) * TILE
      if (!free(x, y)) continue
      const sprite: CardSprite = kind === KIND.clover ? 'clover' : kind === KIND.herbs ? 'lupin' : kind === KIND.alpine ? 'buttercup' : rand() < 0.5 ? 'daisy' : 'mixed'
      place(x, y, sprite, 0.9, true)
    }
  }

  /**
   * look2 budget check (test hook): counts the draw calls and triangles of the next frame by what drew them
   * (object name, else geometry type), the shadow pass included.
   */
  drawBreakdown(): Promise<Record<string, { calls: number; triangles: number }>> {
    const renderer = this.renderer as WebGLRenderer & { renderBufferDirect: (...a: unknown[]) => void }
    const original = renderer.renderBufferDirect
    const out: Record<string, { calls: number; triangles: number }> = {}
    renderer.renderBufferDirect = function (this: unknown, ...args: unknown[]) {
      const geometry = args[2] as BufferGeometry
      const object = args[4] as Object3D & { count?: number; isInstancedMesh?: boolean }
      const key = object.name || `${object.type}:${geometry.type}`
      const instances = object.isInstancedMesh ? (object.count ?? 1) : Number.isFinite((geometry as BufferGeometry & { instanceCount?: number }).instanceCount) ? (geometry as BufferGeometry & { instanceCount: number }).instanceCount : 1
      const tris = ((geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0) / 3) * instances
      const slot = (out[key] ??= { calls: 0, triangles: 0 })
      slot.calls++
      slot.triangles += Math.round(tris)
      return original.apply(this, args as never)
    }
    // Counted over whole frames from the next one on, then averaged per frame.
    const from = this.frameNo + 1
    return new Promise((resolve) => {
      let start = -1
      const wait = () => {
        if (start < 0 && this.frameNo >= from) {
          for (const k of Object.keys(out)) delete out[k]
          start = this.frameNo
        }
        if (start < 0 || this.frameNo < start + 3) return void setTimeout(wait, 2)
        renderer.renderBufferDirect = original
        const frames = this.frameNo - start
        for (const v of Object.values(out)) {
          v.calls = Math.round(v.calls / frames)
          v.triangles = Math.round(v.triangles / frames)
        }
        resolve(out)
      }
      wait()
    })
  }

  /** True when WebGL runs on a software rasteriser (no GPU): the adaptive quality starts at its lowest rung. */
  softwareRenderer(): boolean {
    const gl = this.renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
    return /swiftshader|llvmpipe|software/i.test(name)
  }

  /** Kept for the app's phone path; the painted pasture has no shadow map. */
  shadowMapSize(size: number): void {
    this.sun.shadow.mapSize.set(size, size)
  }

  /**
   * Adaptive quality: the share of the flora drawn (0 … 1). painted: there is no shadow map any more, so the
   * `shadows` rung only softens the contact blobs a touch; the lowest rung (no flora) also draws the ground from
   * one sample of the meadow tile and leaves out the fleece texture and half the far smoke.
   */
  setQuality(shadows: boolean, vegetation: number): void {
    ;(this.shadows.material as MeshBasicMaterial).opacity = shadows ? 0.58 : 0.52
    this.setVegetation(vegetation)
  }

  private setVegetation(share: number): void {
    const lite = share === 0
    if ((this.woolOn.value === 0) !== lite) {
      this.woolOn.value = lite ? 0 : 1
      this.lite.value = lite ? 1 : 0
      for (const s of this.farSmoke.slice(4)) s.sprite.visible = !lite
    }
    this.vegetation = share
    this.pu.share.value = share
  }

  /** Repaints the grass texels of tiles whose grass changed since the last paint (tint ×½ in rgb, grass left in a). */
  private paintGrass(all: boolean): void {
    const valley = this.valley!
    const tw = valley.cols * TEXELS
    const tint = [0, 0, 0]
    const mix = (a: readonly number[], b: readonly number[], t: number) => {
      for (let k = 0; k < 3; k++) tint[k] = a[k] + (b[k] - a[k]) * t
    }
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
      const kind = valley.kind[tile]
      if (q === 0) mix(T_POOR, x < FOREST_MARGIN || x > valley.width - FOREST_MARGIN || y < FOREST_MARGIN ? T_FOREST : T_POOR, 1)
      else if (kind === KIND.clover) mix(T_GOOD, T_CLOVER, Math.min(1, q))
      else if (kind === KIND.alpine) mix(T_GOOD, T_ALPINE, Math.min(1, q))
      else if (q < 0.5) mix(T_POOR, T_GOOD, q * 2)
      else mix(T_GOOD, T_LUSH, Math.min(1, (q - 0.5) * 2))
      // Grazed turf goes yellow-brown, and greens again as it regrows.
      if (q > 0) mix(T_GRAZED, [tint[0], tint[1], tint[2]], 0.12 + 0.88 * g)
      for (let dy = 0; dy < TEXELS; dy++) {
        for (let dx = 0; dx < TEXELS; dx++) {
          const t = (r0 + dy) * tw + c0 + dx
          const n = this.texelNoise[t]
          const o = t * 4
          this.grassData[o] = Math.min(255, tint[0] * n * 127.5)
          this.grassData[o + 1] = Math.min(255, tint[1] * n * 127.5)
          this.grassData[o + 2] = Math.min(255, tint[2] * n * 127.5)
          this.grassData[o + 3] = q > 0 ? Math.round(g * 255) : 255
        }
      }
    }
    if (changed && this.grassTexture) this.grassTexture.needsUpdate = true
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
  aim(view: CameraView, portrait: boolean, zoom = 1, pitch = 0.98, yaw = 0): void {
    const W = this.valley?.width ?? 120
    const L = this.valley?.length ?? 200
    // v4: far enough back to see where the shepherd is going, the meadows and the forest edges; the figures are
    // drawn larger (scale.ts) so they still read on a phone. The player can pinch or scroll.
    const distance = (portrait ? 46 : 48) * zoom
    const tx = view.x - W / 2
    const tz = view.y - L / 2
    // yaw 0 looks up the valley (play); the salaš sheet turns round to face the buildings (yaw π).
    this.camera.position.set(tx - Math.sin(yaw) * Math.sin(pitch) * distance, Math.cos(pitch) * distance, tz + Math.cos(yaw) * Math.sin(pitch) * distance)
    this.camera.lookAt(tx, 0, tz)
    this.lookAt.set(tx, 0, tz)
    this.viewDistance = distance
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

  /** A sheep's fleece grew a step: it pops bigger and a '+wool' sparkle rises over it. */
  woolUp(sheep: number): void {
    if (sheep < MAX_SHEEP) this.woolPop[sheep] = 0
    this.pendingWool.push(sheep)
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

  /**
   * painted: the per-frame state of the painted art: its light, the cards' facing (they turn with the camera's
   * yaw and lean a little towards it), the bridges' stretch for the camera's elevation, the see-through focus
   * (shepherd and flock) and the hills band, kept a fixed distance ahead of the camera with its eye line on the
   * horizon.
   */
  private updatePaint(state: DayState, paintLight: Color, haze: Color, time: number): void {
    const W = state.valley.width
    const L = state.valley.length
    const pu = this.pu
    pu.light.value.copy(paintLight)
    pu.time.value = time
    const e = this.camera.matrixWorld.elements
    const right = pu.camRight.value.set(e[0], 0, e[2]).normalize()
    const forward = this.tmpForward.set(-e[8], 0, -e[10]).normalize()
    const down = Math.max(0.15, Math.asin(Math.min(1, Math.max(-1, e[9]))))
    pu.camUp.value.set(0, 1, 0).lerp(this.tmpUp.set(e[4], e[5], e[6]), 0.55).normalize()
    pu.lieAxis.value.copy(forward).multiplyScalar(Math.cos(down) / Math.sin(down))
    pu.focus.value.set(state.shepherd.x - W / 2, state.shepherd.y - L / 2, state.flock.x - W / 2, state.flock.y - L / 2)
    pu.flockRadius.value = state.flock.out > 0 ? Math.min(14, state.flock.spread) : -40
    // The hills band: 560 m ahead, the painting's eye line (62 % down it) on the horizon, wide enough for the view.
    const D = 560
    const EYE = 0.6
    const halfV = (this.camera.fov * Math.PI) / 360
    const above = Math.max(0.03, halfV - down) + 0.05
    const halfW = Math.tan(halfV) * this.camera.aspect * D * 1.15
    let height = (D * Math.tan(above)) / EYE
    const aspect = 2172 / 724
    if (height * aspect < halfW * 2) height = (halfW * 2) / aspect
    const cam = this.camera.position
    this.hills.scale.set(height * aspect, height, 1)
    this.hills.position.set(cam.x + forward.x * D - right.x * cam.x * 0.12, cam.y + (EYE - 0.5) * height, cam.z + forward.z * D - right.z * cam.x * 0.12)
    this.hills.rotation.set(0, Math.atan2(-forward.x, -forward.z), 0)
    const hm = this.hills.material as ShaderMaterial
    ;(hm.uniforms.haze.value as Color).copy(haze)
  }

  render(state: DayState, now: number, reduceMotion: boolean): FrameInfo {
    this.renderer.info.reset()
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
    // painted: a soft blue-green haze in the distance, the hills band's own haze at its foot.
    this.fog.color.copy(light.haze)
    // v1 fog: the valley's haze closes in (the HUD greys the screen round the shepherd on top of it).
    if (state.fog > 0) this.fog.color.lerp(tmpB.set('#dfe5e8'), state.fog)
    const reach = Math.max(0, this.viewDistance - 40)
    this.fog.near = 60 + reach - 30 * state.fog
    this.fog.far = 400 + reach * 1.5 - 300 * state.fog
    this.updatePaint(state, light.paint, light.haze, reduceMotion ? 0 : now)
    const glow = (this.sunGlow.material as ShaderMaterial).uniforms
    ;(glow.colour.value as Color).copy(light.sun).multiplyScalar(0.3 * (1 - Math.min(1, Math.max(0, (f - DUSK_AT) / 0.08))))
    glow.aspect.value = this.camera.aspect
    this.hemi.color.copy(light.hemiSky)
    this.hemi.groundColor.copy(light.hemiGround)
    this.hemi.intensity = light.hemiPower
    this.sun.color.copy(light.sun)
    this.sun.intensity = light.sunPower
    // The sun crosses from the east (left) in the morning to the west in the evening, low at both ends.
    // Look pass: the sun stands ahead and to the left of the view (top left on screen), low, so shadows fall long
    // towards the camera; it drifts right and lower through the day.
    const arc = Math.PI * (0.08 + f * 0.84)
    const sunX = -170 + f * 80
    const sunY = 80 + Math.sin(arc) * 70
    // painted: the figures' key light comes from the left and a little from behind the camera (a painter's cheat:
    // the glow in the sky stays top left, but the flock is lit on the side we see, as in the reference).
    this.sun.position.set(this.lookAt.x + sunX, sunY + 40, this.lookAt.z + 70)
    this.sun.target.position.copy(this.lookAt)
    this.sun.target.updateMatrixWorld()
    // The glow in the sky sits further ahead than the light itself, so it shows in the top left of the view.
    this.skyMaterial.uniforms.sunDir.value.set(sunX, 60, -220).normalize()
    ;(this.skyMaterial.uniforms.glow.value as Color).copy(light.sun).multiplyScalar(f > DUSK_AT ? 0.4 : 1)
    const evening = Math.min(1, Math.max(0, (f - GOLDEN_AT) / (DUSK_AT - GOLDEN_AT)))
    this.penLight.intensity = evening * 60
    this.penGlow.visible = evening > 0
    ;(this.penGlow.material as SpriteMaterial).opacity = evening * (0.75 + 0.2 * Math.sin(now * 3))
    this.windowGlow.visible = evening > 0
    ;(this.windowGlow.material as SpriteMaterial).opacity = evening * 0.8
    // The enemy rim pulses a little so a wolf reads at a glance even in the warm evening light.
    for (const rim of this.wolfRims) rim.rimStrength.value = 1.0 + (reduceMotion ? 0 : 0.25 * Math.sin(now * 6))

    if (this.frameNo % 3 === 0) this.paintGrass(false)

    // Chimney smoke: soft puffs rising and fading, drifting with the evening breeze.
    for (const s of this.smoke) {
      s.age += dt / 6
      if (s.age >= 1) s.age -= 1
      s.sprite.position.set(this.smokeFrom.x + s.age * 3, this.smokeFrom.y + s.age * 7, this.smokeFrom.z - s.age * 1.5)
      s.sprite.scale.setScalar(0.9 + s.age * 3)
      ;(s.sprite.material as SpriteMaterial).opacity = Math.sin(s.age * Math.PI) * 0.55
    }

    for (const s of this.farSmoke) {
      s.age += dt / 7
      if (s.age >= 1) s.age -= 1
      s.sprite.position.set(this.farSmokeFrom.x + s.age * 4, this.farSmokeFrom.y + s.age * 11, this.farSmokeFrom.z - s.age * 2)
      s.sprite.scale.setScalar(1.4 + s.age * 5)
      ;(s.sprite.material as SpriteMaterial).opacity = Math.sin(s.age * Math.PI) * 0.7
    }
    // The home pin bobs over the gate, its ring breathes (the salaš has no pen: neither shows).
    this.homePin.visible = !this.noPen
    this.homeRing.visible = !this.noPen
    this.homePin.position.y = 5.2 + (reduceMotion ? 0 : Math.sin(now * 2.2) * 0.25)
    this.homeRing.scale.setScalar(2.6 + (reduceMotion ? 0 : Math.sin(now * 2.2) * 0.2))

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
      // The fleece grows in visible steps (quarters of a full coat), each with a little pop; the alpine
      // meadow's extra wool adds a little more.
      const shown = Math.floor(s.wool * 4 + 1e-6) / 4
      this.woolPop[s.id] += dt
      const pop = reduceMotion ? 0 : this.woolPop[s.id] < 0.45 ? Math.sin((this.woolPop[s.id] / 0.45) * Math.PI) * 0.18 : 0
      const size = (0.66 + Math.min(1, shown) * 0.5 + Math.max(0, shown - 1) * 0.35) * SHEEP_SCALE * (1 + pop) * (s.kind === 'ram' ? 1.2 : 1)
      const bob = reduceMotion ? 0 : Math.abs(Math.sin(ph)) * Math.min(0.12, speed * 0.04)
      // painted: a lower, rounder body on shorter legs (the reference's sheep are all fleece).
      const hip = 0.34 * SHEEP_SCALE
      const bodyY = hip + 0.32 * size + bob
      const x = s.x - W / 2
      const z = s.y - L / 2
      const turn = -s.heading
      q.setFromAxisAngle(up, turn)
      // A slight roll with the stride makes the walk read as a waddle.
      tilt.setFromAxisAngle(new Vector3(1, 0, 0), reduceMotion ? 0 : Math.sin(ph) * Math.min(0.08, speed * 0.03))
      m.compose(pos.set(x, bodyY, z), q.clone().multiply(tilt), scl.set(size * 1.12, size * 0.9, size))
      this.fleece.setMatrixAt(n, m)
      this.fleece.setColorAt(n, tint.copy(SHORN).lerp(s.village ? VILLAGE : FULL, Math.min(1, shown)))
      if (s.kind === 'ram') {
        this.ramRibbon.visible = s.state !== 'bolting'
        this.ramRibbon.position.set(x + Math.cos(s.heading) * 0.42 * size, bodyY + 0.12 * size, z + Math.sin(s.heading) * 0.42 * size)
        this.ramRibbon.rotation.set(0, -s.heading + Math.PI / 2, 0)
      }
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
      // painted: a bigger black head, so the face reads from behind and above as in the reference.
      const headScale = SHEEP_SCALE * 1.3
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
      m.compose(pos.set(x + 0.3 * size, 0.03, z + 0.25 * size), q, scl.set(2.0 * size, 1, 1.45 * size))
      this.shadows.setMatrixAt(shadows++, m)
      n++
    }
    // v1 lambs: small, quick, with a pulsing gold ring while they are lost.
    state.lambs.forEach((lamb, i) => {
      const ring = this.lambRings[i]
      if (ring) {
        ring.visible = lamb.state === 'lost' && state.started
        ring.position.set(lamb.x - W / 2, 0.07, lamb.y - L / 2)
        ring.scale.setScalar(1.6 + (reduceMotion ? 0 : 0.35 * Math.sin(now * 6)))
      }
      if (lamb.state === 'home' && n >= MAX_SHEEP + MAX_LAMBS) return
      const size = 0.62 * SHEEP_SCALE
      const v = Math.hypot(lamb.vx, lamb.vy)
      const shake = lamb.state === 'lost' && !reduceMotion ? Math.sin(now * 18 + i) * 0.06 : 0
      const lx = lamb.x - W / 2
      const lz = lamb.y - L / 2
      const hop = reduceMotion ? 0 : Math.abs(Math.sin(now * 10 + i)) * Math.min(0.25, v * 0.05)
      const bodyY = 0.42 * SHEEP_SCALE * 0.7 + 0.3 * size + hop
      q.setFromAxisAngle(up, -lamb.heading + shake)
      m.compose(pos.set(lx, bodyY, lz), q, scl.set(size, size * 0.95, size))
      this.fleece.setMatrixAt(n, m)
      this.fleece.setColorAt(n, LAMB)
      const cos = Math.cos(lamb.heading)
      const sin = Math.sin(lamb.heading)
      const hx = 0.5 * size + 0.05
      m.compose(pos.set(lx + cos * hx, bodyY + 0.18 * size, lz + sin * hx), q, scl.set(SHEEP_SCALE * 0.75, SHEEP_SCALE * 0.75, SHEEP_SCALE * 0.75))
      this.heads.setMatrixAt(n, m)
      for (let k = 0; k < 4; k++) {
        const lxk = (k < 2 ? 0.3 : -0.3) * size
        const lzk = k % 2 === 0 ? 0.18 * size : -0.18 * size
        const legTop = bodyY - 0.25 * size
        m.compose(pos.set(lx + cos * lxk - sin * lzk, legTop, lz + sin * lxk + cos * lzk), q, scl.set(SHEEP_SCALE * 0.7, legTop, SHEEP_SCALE * 0.7))
        this.legs.setMatrixAt(legs++, m)
      }
      n++
    })
    if (!state.sheep.some((s) => s.kind === 'ram' && s.state !== 'gone')) this.ramRibbon.visible = false
    // Herb bunches disappear as they are picked.
    if (this.props) this.props.herbs.forEach((h, i) => (h.visible = !state.herbsPicked[i]))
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
    this.halo.position.set(sh.x - W / 2, 0.05, sh.y - L / 2)
    this.halo.scale.setScalar(0.85 * SHEPHERD_SCALE)
    // Petr: see-through sheep round him looked wrong; they stay solid (z = 0 switches the screen-door off).
    this.seeThrough.value.set(sh.x - W / 2, sh.y - L / 2, 0)
    // He turns into a new direction over a few frames rather than snapping round.
    let turnBy = sh.heading - this.shownHeading
    while (turnBy > Math.PI) turnBy -= Math.PI * 2
    while (turnBy < -Math.PI) turnBy += Math.PI * 2
    this.shownHeading += turnBy * (reduceMotion || sh.swing > 0 ? 1 : Math.min(1, dt * 12))
    this.shepherd.root.rotation.y = -this.shownHeading
    this.shepherd.pose(walk, dt, swingProgress, dt > 0 ? dHeading / dt : 0, now, reduceMotion)
    m.compose(pos.set(sh.x - W / 2 + 0.25 * SHEPHERD_SCALE, 0.03, sh.y - L / 2 + 0.2 * SHEPHERD_SCALE), q.identity(), scl.set(0.95 * SHEPHERD_SCALE, 1, 0.7 * SHEPHERD_SCALE))
    this.shadows.setMatrixAt(shadows++, m)
    this.lanternGlow.visible = evening > 0
    this.lanternGlow.position.set(sh.x - W / 2 + Math.sin(sh.heading) * 0.6, 0.9 * SHEPHERD_SCALE, sh.y - L / 2 - Math.cos(sh.heading) * 0.6)
    ;(this.lanternGlow.material as SpriteMaterial).opacity = evening * 0.5
    this.lanternGlow.scale.setScalar(1.4 + evening * 1.2)

    // Selection ring, the destination (a ghost figure standing where he will stop) and the path to it.
    const pulse = reduceMotion ? 1 : 1 + 0.08 * Math.sin(now * 6)
    this.selectRing.visible = this.selected
    this.selectRing.position.set(sh.x - W / 2, 0.06, sh.y - L / 2)
    this.selectRing.scale.setScalar(1.05 * SHEPHERD_SCALE * pulse)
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
      this.destRing.scale.setScalar(1.1 * SHEPHERD_SCALE + (reduceMotion ? 0 : 0.25 * ((now * 1.5) % 1)))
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
      // look2: sits when it stops, lies down when idle a while (Petr's reference).
      const mode: CanineMode = this.dogStill[i] > 3 ? 'lie' : this.dogStill[i] > 0.6 ? 'sit' : 'move'
      rig.root.position.set(dog.x - W / 2, 0, dog.y - L / 2)
      rig.root.rotation.y = -dog.heading
      rig.pose(mode, v, dt, now, reduceMotion)
      rig.root.updateMatrixWorld()
      m.compose(pos.set(dog.x - W / 2, 0.03, dog.y - L / 2), q.identity(), scl.set(1.4 * DOG_SCALE, 1, 1.0 * DOG_SCALE))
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
      ring.scale.setScalar(0.95 * WOLF_SCALE * beat)
      glow.position.set(wolf.x - W / 2, 0.05, wolf.y - L / 2)
      glow.scale.setScalar(2.2 * WOLF_SCALE * beat)
      ;(ring.material as MeshBasicMaterial).opacity = wolf.state === 'fleeing' ? 0.3 : 0.85
      // In the forest the eyes are all you see; out on the pasture they glow on the head as dusk falls.
      eyes.visible = warn || (wolf.state === 'stalking' && evening > 0 && Math.sin(wolf.heading) > -0.5)
      const pulseEyes = warn ? 1 + 0.35 * Math.sin(now * 10) : 1
      if (warn) eyes.position.set(wolf.x - W / 2 + Math.cos(wolf.heading) * 1.4, 1.3, wolf.y - L / 2 + Math.sin(wolf.heading) * 1.4)
      else eyes.position.copy(rig.headWorld(0.3))
      eyes.scale.set((warn ? 2.1 : 0.75) * pulseEyes, (warn ? 1.05 : 0.38) * pulseEyes, 1)
      ;(eyes.material as SpriteMaterial).opacity = warn ? 0.95 : evening * 0.75
      m.compose(pos.set(wolf.x - W / 2, 0.03, wolf.y - L / 2), q.identity(), scl.set(1.3 * WOLF_SCALE, 1, 0.75 * WOLF_SCALE))
      this.shadows.setMatrixAt(shadows++, m)
    }
    this.shadows.count = shadows
    this.shadows.instanceMatrix.needsUpdate = true

    // The wolf the shepherd was sent after carries a target ring.
    const chased = sh.chase >= 0 ? state.wolves[sh.chase] : undefined
    this.chaseRing.visible = !!chased
    if (chased) {
      this.chaseRing.position.set(chased.x - W / 2, 0.08, chased.y - L / 2)
      this.chaseRing.scale.setScalar(1.25 * WOLF_SCALE + (reduceMotion ? 0 : 0.3 * Math.sin(now * 10)))
      this.chaseRing.rotation.y = reduceMotion ? 0 : now * 1.5
    }
    // The pursuit line: red dashes from the shepherd to that wolf, marching towards it.
    let dashes = 0
    if (chased) {
      const dx = chased.x - sh.x
      const dy = chased.y - sh.y
      const len = Math.hypot(dx, dy)
      const from = 1.2
      const to = len - 1.3 * WOLF_SCALE
      if (to > from) {
        q.setFromAxisAngle(up, -Math.atan2(dy, dx))
        const period = DASH + DASH_GAP
        const offset = reduceMotion ? 0 : (now * 3) % period
        for (let d = from + offset + DASH / 2; d < to - DASH / 2 && dashes < CHASE_DASHES; d += period) {
          m.compose(pos.set(sh.x + (dx * d) / len - W / 2, 0.07, sh.y + (dy * d) / len - L / 2), q, scl.set(1, 1, 1))
          this.chaseDashes.setMatrixAt(dashes++, m)
        }
      }
    }
    this.chaseDashes.count = dashes
    this.chaseDashes.instanceMatrix.needsUpdate = true

    // Crook impacts: a burst star, a dust puff, little stars over the stunned wolf.
    for (let k = this.pendingBonks.length - 1; k >= 0; k--) {
      const b = this.pendingBonks[k]
      if (now < b.at) continue
      this.pendingBonks.splice(k, 1)
      const rig = this.wolves[b.wolf]
      if (!rig) continue
      const head = rig.headWorld()
      this.spawnFx(this.star, '#ffffff', head.clone().add(new Vector3(0, 0.5, 0)), 0.3, 0.8, 1.6, 0.6)
      this.spawnFx(this.dot, '#efe6d2', head.clone().setY(0.4), 0.7, 1.5, 2.5, 0.6)
      this.spawnFx(this.star, '#ffe07a', head.clone().add(new Vector3(0, 0.7, 0)), 0.6, 0.5, 0.2, 1.1)
    }
    // '+wool' sparkles over sheep whose fleece just grew.
    for (const id of this.pendingWool.splice(0)) {
      const s = state.sheep[id]
      if (!s || s.state === 'gone') continue
      const at = new Vector3(s.x - W / 2, 2.2 * SHEEP_SCALE, s.y - L / 2)
      this.spawnFx(this.plusWool, '#ffffff', at, 0.9, 1.3, 0.5, 2.2)
      if (!reduceMotion) this.spawnFx(this.star, '#fff3b0', at.clone().add(new Vector3(0, -0.4, 0)), 0.4, 0.6, 1.4, 0.8)
    }
    for (const id of this.pendingMilk.splice(0)) {
      const s = state.sheep[id]
      if (!s || s.state === 'gone') continue
      this.spawnFx(this.dot, '#e8f4ff', new Vector3(s.x - W / 2, 1.8 * SHEEP_SCALE, s.y - L / 2), 0.8, 0.7, 0.4, 1.6)
    }
    for (const id of this.pendingCabbage.splice(0)) {
      const s = state.sheep[id]
      if (!s) continue
      const at = new Vector3(s.x - W / 2, 2.4 * SHEEP_SCALE, s.y - L / 2)
      this.spawnFx(this.dot, '#ff4a32', at, 0.7, 1.2, 1.4, 0.8)
      this.spawnFx(this.star, '#f2b62c', at.clone().add(new Vector3(0, 0.4, 0)), 0.9, 0.9, 0.2, -1.4)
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
    // Pass 1: the world (layer 0). Pass 2: the shepherd's ochre silhouette wherever the world hides him (a
    // sheep, a tree). Pass 3: the shepherd himself. Petr: "pastýř, když jde mezi ovcemi, skoro není vidět".
    this.camera.layers.set(0)
    this.renderer.render(this.scene, this.camera)
    this.renderer.autoClear = false
    // look2: the shadow map is drawn once a frame (each render() call would redraw it: three passes were three
    // shadow maps, about a third of the draw calls).
    const shadowAuto = this.renderer.shadowMap.autoUpdate
    this.renderer.shadowMap.autoUpdate = false
    this.camera.layers.set(1)
    this.scene.overrideMaterial = this.xray
    this.renderer.render(this.scene, this.camera)
    this.scene.overrideMaterial = null
    this.renderer.render(this.scene, this.camera)
    this.camera.layers.set(2)
    this.renderer.render(this.scene, this.camera)
    this.renderer.shadowMap.autoUpdate = shadowAuto
    this.renderer.autoClear = true
    this.camera.layers.set(0)
    this.drawMs = performance.now() - drawStart
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }
  }
}

/** True when the browser can draw the valley at all. */
export function webglAvailable(): boolean {
  const c = document.createElement('canvas')
  return !!(c.getContext('webgl2') || c.getContext('webgl'))
}
