import {
  AdditiveBlending,
  BackSide,
  PCFSoftShadowMap,
  BufferGeometry,
  CircleGeometry,
  GreaterDepth,
  TorusGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  Group,
  Float32BufferAttribute,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedBufferAttribute,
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
import { BRIDGE_WIDTH, BRIDGES, DUSK_AT, FOREST_MARGIN, GOLDEN_AT, PEN, STREAM_HALF, TILE, VALLEY_LENGTH, VALLEY_WIDTH } from '../logic/config.ts'
import { dayFraction, type DayState } from '../logic/day.ts'
import { seeded } from '../logic/rng.ts'
import { KIND, streamAt, type Valley } from '../logic/valley.ts'
import type { Buildings, BuildingId, CosmeticId } from '../logic/salas.ts'
import { buildLevelProps, buildSalas, salasSpot, type LevelProps } from './salas3d.ts'
import {
  bellGeometry,
  bridgeGeometry,
  bushGeometry,
  fleeceGeometry,
  flowerClumpGeometry,
  hutGeometry,
  legGeometry,
  mountainGeometry,
  postGeometry,
  railGeometry,
  rockGeometry,
  sheepHeadGeometry,
  spruceFarGeometry,
  spruceGeometry,
  tuftGeometry,
} from './models.ts'
export { loadCharacterModels } from './characters.ts'
import { CharacterFactory, type CanineFigure, type CharacterModels, type ShepherdFigure } from './characters.ts'
import { ShepherdRig, dogRig, rimMaterial, wolfRig, type CanineMode, type RimMaterial } from './rigs.ts'
import { DOG_SCALE, SHEEP_SCALE, SHEPHERD_SCALE, WOLF_SCALE } from './scale.ts'
import { artTexture, bigCrownGeometry, bigTrunkGeometry, CARD, flowerAtlas, flowerCardGeometry, flowerCardMaterial, homePinTexture, loadBoulder, touristMarkTexture, woolFleece } from './look2.ts'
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
/** Half the side of the shadow map's box round the view, metres. */
const SHADOW_HALF = 42
/** look2: the two big field rocks nearest the way up to the stream carry the tourist mark (captures find them too). */
export function markedRocks(rocks: readonly { x: number; y: number; r: number }[]): number[] {
  const at = (i: number) => Math.hypot(rocks[i].x - MARK_TRAIL.x, rocks[i].y - MARK_TRAIL.y)
  return [...rocks.keys()].filter((i) => rocks[i].r > 1.2).sort((a, b) => at(a) - at(b)).slice(0, 2)
}
const MARK_TRAIL = { x: 100, y: 80 }
/** look2: the far cabin in a clearing at the head of the valley (valley metres, beyond the forest margin). */
const FAR_CABIN = { x: 104, y: -6 }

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

/**
 * The day's light, keyed by day fraction: fresh morning, gold, then a bright blue dusk (never a dark screen).
 * Dusk sun stays amber then turns a neutral moonlight: no magenta in the light, so white wool never goes pink.
 */
const LIGHT: readonly Light[] = [
  // Look pass: warm from the start (Petr's reference is a golden late afternoon), golden by mid-day.
  { at: 0, skyTop: '#7fb9e8', sky: '#f6e2c0', sun: '#ffd9a0', sunPower: 3.0, hemiSky: '#ffeccc', hemiGround: '#86a04e', hemiPower: 1.1 },
  // look2: a warmer, lower golden light (the reference's late afternoon): an amber sun, a cream sky light.
  { at: 0.3, skyTop: '#78b4e6', sky: '#f8ddb0', sun: '#ffcf86', sunPower: 3.3, hemiSky: '#ffe6bf', hemiGround: '#8a9c4c', hemiPower: 1.05 },
  { at: GOLDEN_AT, skyTop: '#86b2e0', sky: '#fdd39a', sun: '#ffbf6a', sunPower: 3.3, hemiSky: '#ffdfb4', hemiGround: '#8e9a4e', hemiPower: 1.0 },
  { at: DUSK_AT, skyTop: '#8a9ad6', sky: '#f6c7a8', sun: '#ffe6c6', sunPower: 1.9, hemiSky: '#e8e8ee', hemiGround: '#7c8a78', hemiPower: 1.2 },
  { at: 0.86, skyTop: '#5f6fb8', sky: '#c3b2dc', sun: '#dcdcec', sunPower: 1.4, hemiSky: '#d6dbf4', hemiGround: '#6f7f8c', hemiPower: 1.15 },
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
/** Grazed-down turf: darker, browner and short, so a grazed patch reads at a glance; it greens again as it regrows. */
const GRAZED = srgb('#9a9152')
const POOR = srgb('#86b954')
const GOOD = srgb('#6eac44')
const LUSH = srgb('#4e9a38')
const FOREST_FLOOR = srgb('#5d8449')
const DIRT = srgb('#d6c293')
const FLOWER_HEX = ['#fff6c8', '#ffd34d', '#c9a2ef', '#ffffff', '#ff9fb0']
const FLOWERS = FLOWER_HEX.map(srgb)
/** Tuft tints in three's linear space. */
const TUFT_GOOD = new Color('#7cb85a')
const TUFT_LUSH = new Color('#5aa548')
const SHORN = new Color('#dcd7cd')
const FULL = new Color('#ffffff')
/** v1: a village sheep's fleece is a little grey (lent sheep, half-price wool). */
const VILLAGE = new Color('#d9d6de')
const LAMB = new Color('#fffaf0')
const CLOVER = srgb('#6fb87a')
const CLOVER_FLOWER = srgb('#ffffff')
const HERB_FLOWER = srgb('#a86bd6')
const ALPINE_FLOWER = srgb('#ffd34d')
const CABBAGE_SOIL = srgb('#8a6a46')
const HAT_TINT: Partial<Record<CosmeticId, string>> = { hatBlack: '#3a3634', hatStraw: '#e6c46e', hatGreen: '#3f7a2d' }
const SHIRT_TINT: Partial<Record<CosmeticId, string>> = { cloakBlue: '#3c6fb0', cloakOchre: '#d08a2a' }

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
diffuseColor.rgb *= 0.7 + 0.32 * broad + 0.1 * fine;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.04, 0.74), smoothstep(0.55, 0.82, broad) * 0.7);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.9, 0.82), smoothstep(0.42, 0.2, broad) * 0.6);`,
      )
  }
  return material
}

/** A flat ribbon on the ground along a line, `half` metres to each side (for the stream). */
function ribbon(line: readonly Vector3[], half: number): BufferGeometry {
  const positions: number[] = []
  const index: number[] = []
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)]
    const b = line[Math.min(line.length - 1, i + 1)]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len = Math.hypot(dx, dz) || 1
    const nx = -dz / len
    const nz = dx / len
    positions.push(p.x + nx * half, 0, p.z + nz * half, p.x - nx * half, 0, p.z - nz * half)
    if (i > 0) {
      const k = i * 2
      index.push(k - 2, k, k - 1, k - 1, k, k + 1)
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  // Wound for an upward face whichever way the line runs.
  if (g.getAttribute('normal').getY(0) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
    g.setIndex(index)
    g.computeVertexNormals()
  }
  return g
}

/** Moving water: the mottled ground trick with a drifting ripple and a bright glint, one uniform for time. */
function waterMaterial(time: { value: number }): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ color: '#5aa7d6', emissive: '#1d4f73', emissiveIntensity: 0.35, transparent: true, opacity: 0.8 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float time;
varying vec2 vGround;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float ripple = wNoise(vGround * vec2(0.5, 1.3) + vec2(time * 0.8, 0.0)) * 0.6 + wNoise(vGround * 1.7 - vec2(time * 1.3, 0.0)) * 0.4;
diffuseColor.rgb *= 0.86 + 0.24 * ripple;
diffuseColor.rgb += vec3(0.5) * smoothstep(0.78, 0.92, ripple);`,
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
  private readonly waterTime = { value: 0 }
  private readonly waterMaterial = waterMaterial(this.waterTime)
  /** look2: the textured boulder (loaded), the meshes waiting for it, the bark, the home pin, the far cabin. */
  private boulder: BufferGeometry | null = null
  private readonly boulderMeshes: InstancedMesh[] = []
  // The sun stands ahead of the camera, so the stones show their shade side: a little warm self-light keeps them grey, not black.
  private readonly rockNormal = artTexture('boulder-n.webp', false)
  private readonly barkNormal = artTexture('bark-n.webp', false)
  private readonly boulderMap = artTexture('boulder.webp')
  private readonly rockMaterial = new MeshLambertMaterial({ map: this.boulderMap, normalMap: this.rockNormal, normalScale: new Vector2(0.7, 0.7), emissive: '#6a6458', emissiveMap: this.boulderMap })
  private readonly barkMaterial = new MeshLambertMaterial({ map: artTexture('bark.webp'), normalMap: this.barkNormal, color: '#d8c8b8' })
  private readonly crownGeometry = bigCrownGeometry()
  private readonly crownLod = bigCrownGeometry(true)
  private readonly trunkGeometry = bigTrunkGeometry()
  private readonly markMaterial = new MeshLambertMaterial({ map: touristMarkTexture(), polygonOffset: true, polygonOffsetFactor: -2 })
  private readonly marks: { rock: { x: number; y: number; r: number }; turn: number; mesh: Mesh }[] = []
  private readonly homePin: Sprite
  private readonly homeRing: Mesh
  private readonly farSmoke: { sprite: Sprite; age: number }[] = []
  private readonly farSmokeFrom = new Vector3()
  /** look2: the fleece texture, off on the lowest quality rung (three lookups a pixel). */
  private readonly woolOn = { value: 1 }
  /** look2: the painted flower cards share one atlas and one material (the breeze uses the water's clock). */
  private readonly flowerMaterial = flowerCardMaterial(flowerAtlas(), this.waterTime)
  private readonly mountainMaterial = new MeshBasicMaterial({ vertexColors: true, fog: false })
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
  /** Look pass: the wildflower meshes and their full counts, thinned by the vegetation quality step. */
  private readonly wildflowers: { mesh: InstancedMesh; full: number }[] = []
  private vegetation = 1
  /** Milliseconds the last renderer.render() call held the main thread (with software GL that includes rasterising). */
  drawMs = 0

  constructor(canvas: HTMLCanvasElement, keepFrames: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: (devicePixelRatio || 1) < 1.5, powerPreference: 'high-performance', preserveDrawingBuffer: keepFrames })
    // Draw calls and triangles summed over every pass of a frame (shadow map, world, shepherd), reset per frame.
    this.renderer.info.autoReset = false
    this.scene.fog = this.fog
    this.scene.add(this.hemi, this.sun, this.sun.target, this.valleyGroup, this.penLight)
    // Look pass: soft long shadows from the low golden sun (a shadow map round the view; quality step 2 drops it).
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFSoftShadowMap
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.05
    this.sun.shadow.radius = 3
    const sc = this.sun.shadow.camera
    sc.left = -SHADOW_HALF
    sc.right = SHADOW_HALF
    sc.top = SHADOW_HALF
    sc.bottom = -SHADOW_HALF
    sc.near = 10
    sc.far = 420
    sc.layers.enable(1)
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
    this.sky.renderOrder = -1
    this.scene.add(this.sky)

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
    this.fleece = new InstancedMesh(fleeceGeometry(), fleeceMaterial, MAX_SHEEP + MAX_LAMBS)
    this.heads = new InstancedMesh(sheepHeadGeometry(), this.sheepMaterial, MAX_SHEEP + MAX_LAMBS)
    this.legs = new InstancedMesh(legGeometry(), this.sheepMaterial, (MAX_SHEEP + MAX_LAMBS) * 4)
    this.bellMaterial = new MeshLambertMaterial({ color: '#ffffff', vertexColors: true })
    this.bell = new InstancedMesh(bellGeometry(), this.bellMaterial, 1)
    for (let i = 0; i < MAX_SHEEP + MAX_LAMBS; i++) this.fleece.setColorAt(i, FULL)
    const shadowMaterial = new MeshBasicMaterial({ map: this.dot, color: '#24401c', transparent: true, opacity: 0.34, depthWrite: false })
    this.shadows = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMaterial, MAX_SHEEP + MAX_LAMBS + 2 + MAX_DOGS + MAX_WOLVES)
    this.shadows.renderOrder = 1
    for (const m of [this.fleece, this.heads, this.legs]) m.castShadow = true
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
    for (const light of [this.hemi, this.sun, this.penLight]) light.layers.enable(1)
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
      const ring = new Mesh(new RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ff3b26', transparent: true, opacity: 0.55, depthWrite: false }))
      const glow = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: this.dot, color: '#ff3020', transparent: true, opacity: 0.16, depthWrite: false }))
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
    this.buildBackdrop()
    loadBoulder().then(
      (g) => {
        this.boulder = g
        for (const mesh of this.boulderMeshes) this.useBoulder(mesh)
        this.placeMarks()
      },
      () => undefined,
    )
  }

  /** Swaps a rock mesh to the textured boulder once it is in. */
  private useBoulder(mesh: InstancedMesh): void {
    if (!this.boulder) return
    if (mesh.geometry !== this.boulder) mesh.geometry.dispose()
    mesh.geometry = this.boulder
    mesh.material = this.rockMaterial
  }

  /** A rock mesh: the boulder when loaded, the painted low-poly stone until then. */
  private rockMesh(count: number): InstancedMesh {
    const mesh = new InstancedMesh(this.boulder ?? rockGeometry(), this.boulder ? this.rockMaterial : this.toon, Math.max(1, count))
    this.boulderMeshes.push(mesh)
    mesh.name = 'rocks'
    return mesh
  }

  /** The tourist marks: painted on the rock's face towards the pen, found by a ray at the boulder. */
  private placeMarks(): void {
    if (!this.boulder || !this.valley) return
    const W = this.valley.width
    const L = this.valley.length
    const probe = new Mesh(this.boulder)
    for (const mark of this.marks) {
      const { rock, turn, mesh } = mark
      probe.position.set(rock.x - W / 2, -0.12 * rock.r, rock.y - L / 2)
      probe.rotation.set(0, turn, 0)
      probe.scale.set(rock.r, rock.r * 1.1, rock.r)
      probe.updateMatrixWorld()
      this.raycaster.set(new Vector3(rock.x - W / 2 - 0.2 * rock.r, 0.55 * rock.r, rock.y - L / 2 + rock.r * 3), new Vector3(0, 0, -1))
      const hit = this.raycaster.intersectObject(probe)[0]
      mesh.visible = !!hit
      if (!hit?.face) continue
      const normal = hit.face.normal.clone().transformDirection(probe.matrixWorld)
      mesh.position.copy(hit.point).addScaledVector(normal, 0.03)
      mesh.lookAt(hit.point.clone().add(normal))
    }
  }

  /** look2: big broadleaf trees (crown and barked trunk, two instanced draw calls for all of them). */
  private plantBigTrees(at: readonly Matrix4[], parent: Object3D, shadows: boolean, lod = false): void {
    if (!at.length) return
    if (lod) {
      // The forest edge: one cheap mesh, crown and painted trunk together, no shadow.
      const mesh = new InstancedMesh(this.crownLod, this.toon, at.length)
      mesh.name = 'bigtree-lod'
      at.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.computeBoundingSphere()
      parent.add(mesh)
      return
    }
    const crown = new InstancedMesh(this.crownGeometry, this.toon, at.length)
    const trunk = new InstancedMesh(this.trunkGeometry, this.barkMaterial, at.length)
    crown.name = 'bigtree-crown'
    trunk.name = 'bigtree-trunk'
    const colour = new Color()
    let k = at.length * 7
    at.forEach((m, i) => {
      crown.setMatrixAt(i, m)
      trunk.setMatrixAt(i, m)
      k = (k * 16807) % 2147483647
      const v = (k / 2147483647) * 0.18
      crown.setColorAt(i, colour.setRGB(0.9 + v, 0.92 + v * 0.6, 0.85 + v))
    })
    for (const mesh of [crown, trunk]) {
      mesh.computeBoundingSphere()
      mesh.castShadow = shadows
      mesh.receiveShadow = false
      parent.add(mesh)
    }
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
   * Static scenery: the dense forest wall round the valley (full trees in the front rows, a cheap LOD behind),
   * rolling hills and a ring of snow-capped mountains on the horizon, the stream with its bridges, the salaš.
   * Built once; the camera never sees bare ground or an empty edge.
   */
  private buildBackdrop(): void {
    const W = VALLEY_WIDTH
    const L = VALLEY_LENGTH
    // Everything outside the valley is forest floor or hills.
    const ground = new Mesh(new PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), mottledGround(new MeshLambertMaterial({ color: '#6a9a50' })))
    ground.position.y = -0.05
    ground.receiveShadow = true
    ground.name = 'ground'
    this.scene.add(ground)
    const rand = seeded(42)
    const m = new Matrix4()
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const colour = new Color()

    // Rolling hills just beyond the forest, fading into the haze.
    const hills = new InstancedMesh(new IcosahedronGeometry(1, 2), new MeshLambertMaterial({ color: '#ffffff' }), 64)
    for (let i = 0; i < 64; i++) {
      const side = i % 4
      const along = rand()
      const out = 55 + rand() * 120
      const x = side === 0 ? -out : side === 1 ? W + out : (along - 0.2) * W * 1.4 - W * 0.1
      const y = side === 2 ? -out : side === 3 ? L + out * 0.8 : (along - 0.15) * L * 1.3
      const r = 35 + rand() * 50
      m.compose(new Vector3(x - W / 2, -r * 0.55, y - L / 2), q.setFromAxisAngle(up, rand() * 6), new Vector3(r, r * (0.7 + rand() * 0.45), r))
      hills.setMatrixAt(i, m)
      hills.setColorAt(i, colour.set(rand() < 0.5 ? '#3f7a45' : '#4f8a4a').lerp(tmpA.set('#7fa6c4'), Math.min(1, out / 170)))
    }
    hills.name = 'hills'
    this.scene.add(hills)

    // Mountains on the horizon, unfogged but tinted towards the sky each frame (aerial perspective).
    const ranges: { at: Vector3; h: number; r: number }[] = []
    for (let i = 0; i < 22; i++) {
      const a = -Math.PI * 1.15 + (i / 22) * Math.PI * 1.3 + (rand() - 0.5) * 0.12
      const d = 380 + rand() * 120
      // look2: lower, so the sky shows above the far forest as in the reference.
      ranges.push({ at: new Vector3(Math.cos(a) * d, -8, Math.sin(a) * d - 40), h: 75 + rand() * 85, r: 80 + rand() * 70 })
    }
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * 0.15 + (i / 8) * Math.PI * 0.7
      const d = 380 + rand() * 80
      ranges.push({ at: new Vector3(Math.cos(a) * d, -8, Math.sin(a) * d), h: 60 + rand() * 45, r: 90 + rand() * 50 })
    }
    const peaks = new InstancedMesh(mountainGeometry(3), this.mountainMaterial, ranges.length)
    ranges.forEach((r, i) => {
      peaks.setMatrixAt(i, m.compose(r.at.clone().setY(r.at.y + r.h / 2), q.setFromAxisAngle(up, rand() * 6), new Vector3(r.r, r.h, r.r)))
    })
    peaks.renderOrder = -1
    peaks.name = 'peaks'
    this.scene.add(peaks)

    // The forest wall: every tree outside the valley, front rows full detail, back rows the cheap LOD. One
    // instanced mesh per 50 m stretch of each side and detail, so stretches out of view are culled.
    const near = new Map<string, Vector3[]>()
    const far = new Map<string, Vector3[]>()
    const add = (map: Map<string, Vector3[]>, key: string, p: Vector3) => {
      const list = map.get(key)
      if (list) list.push(p)
      else map.set(key, [p])
    }
    const beeches: Vector3[] = []
    const hutX = PEN.x1 + 8
    for (let i = 0; i < 6800; i++) {
      // The first 5200 fill the whole belt; the rest thicken the front rows the camera sees most.
      const front = i >= 5200
      const x = front ? (rand() < 0.5 ? FOREST_MARGIN - 1 - rand() * 14 : W - FOREST_MARGIN + 1 + rand() * 14) : -70 + rand() * (W + 140)
      const y = front ? -14 + rand() * (L + 26) : -70 + rand() * (L + 130)
      const inside = x > FOREST_MARGIN - 1 && x < W - FOREST_MARGIN + 1 && y > FOREST_MARGIN - 1 && y < L + 3
      if (inside) continue
      // Room by the salaš and the gate, so the pen is not walled in.
      if (y > PEN.y0 - 6 && x > PEN.x0 - 10 && x < hutX + 12 && y < L + 12) continue
      // look2: a clearing at the head of the valley for the far cabin (seen ahead from the pasture).
      if (y < FOREST_MARGIN && y > FAR_CABIN.y - 22 && Math.abs(x - FAR_CABIN.x) < 24 - Math.max(0, FAR_CABIN.y - 6 - y) * 0.5) continue
      const edge = Math.max(FOREST_MARGIN - x, x - (W - FOREST_MARGIN), FOREST_MARGIN - y, y - L)
      const side = x < FOREST_MARGIN - 1 ? 0 : x > W - FOREST_MARGIN + 1 ? 1 : y < FOREST_MARGIN ? 2 : 3
      const p = new Vector3(x - W / 2, 0, y - L / 2)
      const key = `${side}:${Math.floor((side < 2 ? y : x) / 50)}`
      if (edge < 11) {
        if (edge < 8 && rand() < 0.35) beeches.push(p)
        else add(near, key, p)
      } else add(far, key, p)
    }
    const plant = (geometry: ReturnType<typeof spruceGeometry>, at: Vector3[], min: number, spread: number) => {
      if (!at.length) return
      const mesh = new InstancedMesh(geometry, this.toon, at.length)
      mesh.name = geometry === spruceFar ? 'forest-far' : 'forest-near'
      at.forEach((p, i) => {
        const s = min + rand() * spread
        m.compose(p, q.setFromAxisAngle(up, rand() * 6), new Vector3(s, s * (0.9 + rand() * 0.35), s))
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, colour.setRGB(0.84 + rand() * 0.2, 0.88 + rand() * 0.15, 0.86 + rand() * 0.2))
      })
      mesh.computeBoundingSphere()
      this.scene.add(mesh)
    }
    const spruce = spruceGeometry()
    const spruceFar = spruceFarGeometry()
    for (const list of near.values()) plant(spruce, list, 0.95, 0.8)
    for (const list of far.values()) plant(spruceFar, list, 1.0, 0.9)
    // look2: the forest edge's broadleaves are the big reference tree.
    this.plantBigTrees(
      beeches.map((p) => {
        const sc = 0.5 + rand() * 0.35
        return new Matrix4().compose(p, q.setFromAxisAngle(up, rand() * 6), new Vector3(sc, sc * (0.9 + rand() * 0.2), sc))
      }),
      this.scene,
      false,
      true,
    )

    // The stream: a pebbly bed and the water above it, a ribbon along the meander; two plank bridges.
    const line: Vector3[] = []
    for (let x = -60; x <= W + 60; x += 2) line.push(new Vector3(x - W / 2, 0, streamAt(x) - L / 2))
    // look2: a pebbly bed (Poly Haven's aerial rocks, mapped by world position) under clearer water.
    const bedGeometry = ribbon(line, STREAM_HALF + 0.9)
    const bp = bedGeometry.getAttribute('position')
    const bedUv = new Float32Array(bp.count * 2)
    for (let i = 0; i < bp.count; i++) bedUv.set([bp.getX(i) / 4, bp.getZ(i) / 4], i * 2)
    bedGeometry.setAttribute('uv', new Float32BufferAttribute(bedUv, 2))
    const bed = new Mesh(bedGeometry, new MeshLambertMaterial({ map: artTexture('pebbles.webp'), color: '#e8dcc4' }))
    bed.position.y = 0.025
    const water = new Mesh(ribbon(line, STREAM_HALF), this.waterMaterial)
    water.position.y = 0.06
    bed.renderOrder = 1
    water.renderOrder = 1
    bed.name = water.name = 'stream'
    this.scene.add(bed, water)
    for (const x of BRIDGES) {
      const bridge = new Mesh(bridgeGeometry(), this.toon)
      bridge.name = 'bridge'
      const slope = Math.atan2(streamAt(x + 1) - streamAt(x - 1), 2)
      bridge.position.set(x - W / 2, 0, streamAt(x) - L / 2)
      bridge.rotation.y = Math.PI / 2 - slope
      bridge.scale.set(1, 1, BRIDGE_WIDTH / 2.2)
      this.scene.add(bridge)
    }

    // look2: the far cabin at the head of the valley, its smoke, broadleaves beside it, rocks along the stream.
    const cabin = new Mesh(hutGeometry(), this.toon)
    cabin.name = 'cabin'
    cabin.position.set(FAR_CABIN.x - W / 2, 0, FAR_CABIN.y - L / 2)
    cabin.rotation.y = Math.PI + 0.25
    cabin.scale.setScalar(1.35)
    cabin.castShadow = true
    this.scene.add(cabin)
    cabin.updateMatrixWorld()
    this.farSmokeFrom.set(2.4, 6.4, 1.1).applyMatrix4(cabin.matrixWorld)
    const beside: Matrix4[] = []
    for (const [dx, dy, sc] of [
      [-17, -4, 0.8],
      [15, -7, 0.7],
      [-26, 2, 0.6],
      [24, 1, 0.65],
    ] as const) beside.push(new Matrix4().compose(new Vector3(FAR_CABIN.x + dx - W / 2, 0, FAR_CABIN.y + dy - L / 2), q.setFromAxisAngle(up, dx), new Vector3(sc, sc, sc)))
    this.plantBigTrees(beside, this.scene, true)
    const stones = this.rockMesh(90)
    let nStones = 0
    for (let i = 0; i < 400 && nStones < 90; i++) {
      const x = FOREST_MARGIN + rand() * (W - 2 * FOREST_MARGIN)
      if (BRIDGES.some((b) => Math.abs(b - x) < BRIDGE_WIDTH)) continue
      const side = rand() < 0.5 ? -1 : 1
      const y = streamAt(x) + side * (STREAM_HALF + 0.2 + rand() * 1.1)
      const sc = 0.22 + rand() * rand() * 0.6
      stones.setMatrixAt(nStones++, m.compose(new Vector3(x - W / 2, -0.15 * sc, y - L / 2), q.setFromAxisAngle(up, rand() * 6), new Vector3(sc, sc * (0.7 + rand() * 0.5), sc)))
    }
    stones.count = nStones
    stones.computeBoundingSphere()
    stones.receiveShadow = true
    this.scene.add(stones)

    // The salaš beside the pen, with chimney smoke, a lit window at dusk and a lantern post at the gate.
    const hut = new Mesh(hutGeometry(), this.toon)
    hut.name = 'cabin'
    hut.position.set(hutX - W / 2, 0, (PEN.y0 + PEN.y1) / 2 - L / 2)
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
    const gateMid = (PEN.x0 + PEN.x1) / 2 - W / 2
    this.homePin.position.set(gateMid, 5.2, PEN.y0 - L / 2 - 1)
    this.homeRing.position.set(gateMid, 0.08, PEN.y0 - L / 2 - 2.5)
    this.scene.add(post, lamp)
  }

  /** Builds what changes per day: grass texture and tufts, rocks, fences. */
  private prepare(valley: Valley): void {
    if (valley === this.valley) return
    this.valley = valley
    // Shared look2 resources (the boulder, the big tree, their materials, the flower atlas) stay.
    const shared = new Set<unknown>([this.toon, this.rockMaterial, this.barkMaterial, this.flowerMaterial, this.markMaterial, this.boulder, this.crownGeometry, this.trunkGeometry])
    for (const child of this.valleyGroup.children) {
      if (!(child instanceof Mesh)) {
        // The level props share their materials; only their geometry is theirs.
        child.traverse((o) => (o instanceof Mesh ? o.geometry.dispose() : undefined))
        continue
      }
      if (!shared.has(child.geometry)) child.geometry.dispose()
      for (const material of [child.material].flat()) if (!shared.has(material)) material.dispose()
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
    meadow.receiveShadow = true
    meadow.name = 'meadow'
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
      const kind = valley.kind[tile]
      const flower = kind !== KIND.cabbage && q > 0.7 && rand() < (q > 1 || kind === KIND.clover || kind === KIND.herbs ? 0.55 : 0.25)
      if (flower) {
        this.tuftSlot[k] = -(nBlooms + 1)
        if (kind === KIND.clover) blooms.setColorAt(nBlooms++, colour.set('#ffffff').lerp(tmpB.set('#ffb3c8'), rand() * 0.4))
        else if (kind === KIND.herbs) blooms.setColorAt(nBlooms++, colour.set('#b98ae6'))
        else blooms.setColorAt(nBlooms++, colour.setRGB(0.92 + rand() * 0.08, 0.92 + rand() * 0.08, 0.92 + rand() * 0.08))
      } else {
        this.tuftSlot[k] = nTufts
        tufts.setColorAt(nTufts++, colour.copy(TUFT_GOOD).lerp(TUFT_LUSH, Math.min(1, q)).multiplyScalar(0.9 + rand() * 0.2))
      }
    })
    tufts.name = 'tufts'
    blooms.name = 'blooms'
    tufts.count = nTufts
    blooms.count = nBlooms
    this.tufts = tufts
    this.blooms = blooms
    this.placeTufts(true)
    this.valleyGroup.add(tufts, blooms)

    // look2: the field rocks are the textured boulder (about 2 m across at scale 1, so scale = radius).
    for (let i = this.boulderMeshes.length - 1; i >= 0; i--) if (!this.boulderMeshes[i].parent) this.boulderMeshes.splice(i, 1)
    this.marks.length = 0
    const rocks = this.rockMesh(valley.rocks.length)
    const m = new Matrix4()
    const q = new Quaternion()
    valley.rocks.forEach((rock, i) => {
      m.compose(new Vector3(rock.x - W / 2, -0.12 * rock.r, rock.y - L / 2), q.setFromAxisAngle(new Vector3(0, 1, 0), i * 1.7), new Vector3(rock.r, rock.r * (0.95 + (i % 3) * 0.15), rock.r))
      rocks.setMatrixAt(i, m)
    })
    // The red-white tourist mark on the two rocks nearest the trail up to the stream and the far cabin.
    const marked = markedRocks(valley.rocks)
    for (const i of marked) {
      const rock = valley.rocks[i]
      const mesh = new Mesh(new PlaneGeometry(0.55, 0.42).scale(Math.min(1.6, rock.r * 0.5), Math.min(1.6, rock.r * 0.5), 1), this.markMaterial)
      mesh.visible = false
      this.marks.push({ rock: { ...rock, r: rock.r }, turn: i * 1.7, mesh })
      this.valleyGroup.add(mesh)
    }
    rocks.count = valley.rocks.length
    rocks.castShadow = true
    rocks.receiveShadow = true
    this.valleyGroup.add(rocks)
    this.placeMarks()

    // Woodland groves round the core (the logic keeps bodies off their trunks), with bushes at their feet.
    const groveRand = seeded(valley.trees.length * 13 + 1)
    const groveSpruce: Matrix4[] = []
    const groveBeech: Matrix4[] = []
    const groveBush: Matrix4[] = []
    for (const t of valley.trees) {
      const s = 0.75 + groveRand() * 0.45
      const mm = new Matrix4().compose(new Vector3(t.x - W / 2, 0, t.y - L / 2), q.setFromAxisAngle(new Vector3(0, 1, 0), groveRand() * 6), new Vector3(s, s * (0.9 + groveRand() * 0.3), s))
      ;(groveRand() < 0.45 ? groveBeech : groveSpruce).push(mm)
      if (groveRand() < 0.5) {
        const b = 0.6 + groveRand() * 0.6
        groveBush.push(new Matrix4().compose(new Vector3(t.x - W / 2 + (groveRand() - 0.5) * 4, 0, t.y - L / 2 + (groveRand() - 0.5) * 4), q.setFromAxisAngle(new Vector3(0, 1, 0), groveRand() * 6), new Vector3(b, b, b)))
      }
    }
    this.plantBigTrees(groveBeech.map((mm) => mm.clone().scale(new Vector3(0.62, 0.62, 0.62))), this.valleyGroup, true)
    for (const [geometry, list] of [
      [spruceGeometry(), groveSpruce],
      [bushGeometry(), groveBush],
    ] as const) {
      const mesh = new InstancedMesh(geometry, this.toon, Math.max(1, list.length))
      mesh.name = 'grove'
      list.forEach((mm, i) => {
        mesh.setMatrixAt(i, mm)
        mesh.setColorAt(i, colour.setRGB(0.88 + groveRand() * 0.18, 0.9 + groveRand() * 0.14, 0.86 + groveRand() * 0.18))
      })
      mesh.count = list.length
      mesh.computeBoundingSphere()
      mesh.castShadow = true
      this.valleyGroup.add(mesh)
    }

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
    postMesh.name = 'fence'
    railMesh.name = 'fence'
    this.valleyGroup.add(postMesh, railMesh)

    // Decoration on the plain pasture: grass clumps and single flowers that nobody grazes, for texture.
    const clumps: Matrix4[] = []
    const deco = seeded(valley.rocks.length * 31 + 5)
    for (let i = 0; i < 2800; i++) {
      const x = FOREST_MARGIN + deco() * (W - 2 * FOREST_MARGIN)
      const y = FOREST_MARGIN + deco() * (L - FOREST_MARGIN)
      const tile = Math.floor(y / TILE) * valley.cols + Math.floor(x / TILE)
      if (valley.quality[tile] > 0.3 || valley.quality[tile] === 0) continue
      if (x > PEN.x0 - 1 && x < PEN.x1 + 1 && y > PEN.y0 - 4) continue
      const s = 0.5 + deco() * 0.5
      const mm = new Matrix4().compose(new Vector3(x - W / 2, 0, y - L / 2), q.setFromAxisAngle(new Vector3(0, 1, 0), deco() * 6), new Vector3(s, s * (0.8 + deco() * 0.5), s))
      clumps.push(mm)
    }
    const clumpMesh = new InstancedMesh(tuftGeometry(), this.toon, Math.max(1, clumps.length))
    clumps.forEach((mm, i) => {
      clumpMesh.setMatrixAt(i, mm)
      clumpMesh.setColorAt(i, colour.copy(TUFT_GOOD).multiplyScalar(0.85 + deco() * 0.25))
    })
    clumpMesh.name = 'clumps'
    this.valleyGroup.add(clumpMesh)
    this.plantWildflowers(valley)
    // v1 level props: the cabbage field, herb bunches, the shortcut bridge.
    this.props = buildLevelProps(valley, this.toon)
    this.valleyGroup.add(this.props.group)
  }

  /**
   * Look pass: dense wildflowers in drifts (lupins, daisies, buttercups) over the pasture, thickest at the forest
   * edges, along the stream and round the rocks, never in the pen, the stream or the cabbage. Instances are in
   * random order, so the vegetation quality step thins them evenly by drawing fewer.
   */
  private plantWildflowers(valley: Valley): void {
    for (const w of this.wildflowers) this.valleyGroup.remove(w.mesh)
    this.wildflowers.length = 0
    const W = valley.width
    const L = valley.length
    const rand = seeded(valley.rocks.length * 7 + 11)
    // look2: every flower is a painted card (two crossed quads, 4 triangles) from one atlas, one draw call.
    const cards: { m: Matrix4; cell: number }[] = []
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const free = (x: number, y: number) => {
      if (x < FOREST_MARGIN - 2 || x > W - FOREST_MARGIN + 2 || y < FOREST_MARGIN - 4 || y > L) return false
      if (x > PEN.x0 - 2 && x < PEN.x1 + 2 && y > PEN.y0 - 3) return false
      if (Math.abs(y - streamAt(x)) < STREAM_HALF + 1.2) return false
      const c = valley.cabbage
      if (c && x > c.x0 - 1 && x < c.x1 + 1 && y > c.y0 - 1 && y < c.y1 + 1) return false
      return !valley.rocks.some((r) => Math.hypot(r.x - x, r.y - y) < r.r * 0.9)
    }
    const SIZE = [
      [0.95, 1.35],
      [1.05, 0.78],
      [0.95, 0.66],
      [0.95, 0.85],
    ] as const
    const place = (x: number, y: number, cell: number, s: number) => {
      const [w, h] = SIZE[cell]
      cards.push({ m: new Matrix4().compose(new Vector3(x - W / 2, 0, y - L / 2), q.setFromAxisAngle(up, rand() * 6), new Vector3(w * s, h * s * (0.85 + rand() * 0.3), w * s)), cell })
    }
    // Drift centres: along the forest edges, by the rocks and the stream, and some out on the meadows.
    const centres: { x: number; y: number; r: number }[] = []
    for (let i = 0; i < 150; i++) {
      const edge = rand()
      const x = edge < 0.5 ? (rand() < 0.5 ? FOREST_MARGIN + rand() * 10 : W - FOREST_MARGIN - rand() * 10) : FOREST_MARGIN + rand() * (W - 2 * FOREST_MARGIN)
      centres.push({ x, y: FOREST_MARGIN + rand() * (L - FOREST_MARGIN - 6), r: 3 + rand() * 6 })
    }
    for (const r of valley.rocks) if (rand() < 0.85) centres.push({ x: r.x + (rand() - 0.5) * 4, y: r.y + r.r + 1, r: 2.5 + rand() * 2.5 })
    for (let x = FOREST_MARGIN; x < W - FOREST_MARGIN; x += 7) centres.push({ x, y: streamAt(x) + (rand() < 0.5 ? -1 : 1) * (STREAM_HALF + 2.5), r: 2.8 })
    for (const c of centres) {
      const n = Math.round(c.r * c.r * 1.6)
      // One drift is mostly one kind (lupins in clumps, daisies in sheets), with a few others mixed in.
      const main = rand() < 0.4 ? CARD.lupin : rand() < 0.6 ? CARD.daisy : CARD.buttercup
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2
        const d = Math.sqrt(rand()) * c.r
        const x = c.x + Math.cos(a) * d
        const y = c.y + Math.sin(a) * d
        if (!free(x, y)) continue
        const pick = rand()
        place(x, y, pick < 0.62 ? main : pick < 0.78 ? CARD.grass : pick < 0.9 ? CARD.daisy : CARD.buttercup, 0.8 + rand() * 0.6)
      }
    }
    // A sprinkle everywhere else (the reference's meadow is never bare).
    for (let i = 0; i < 5200; i++) {
      const x = FOREST_MARGIN + rand() * (W - 2 * FOREST_MARGIN)
      const y = FOREST_MARGIN + rand() * (L - FOREST_MARGIN)
      if (!free(x, y)) continue
      const pick = rand()
      place(x, y, pick < 0.4 ? CARD.daisy : pick < 0.62 ? CARD.buttercup : pick < 0.92 ? CARD.grass : CARD.lupin, 0.65 + rand() * 0.45)
    }
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[cards[i], cards[j]] = [cards[j], cards[i]]
    }
    const geometry = flowerCardGeometry()
    const cell = new Float32Array(cards.length)
    cards.forEach((c, i) => (cell[i] = c.cell))
    geometry.setAttribute('cell', new InstancedBufferAttribute(cell, 1))
    const mesh = new InstancedMesh(geometry, this.flowerMaterial, Math.max(1, cards.length))
    mesh.name = 'flowers'
    const colour = new Color()
    cards.forEach((c, i) => {
      mesh.setMatrixAt(i, c.m)
      mesh.setColorAt(i, colour.setScalar(0.86 + rand() * 0.2))
    })
    mesh.computeBoundingSphere()
    this.wildflowers.push({ mesh, full: cards.length })
    this.valleyGroup.add(mesh)
    this.setVegetation(this.vegetation)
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
      const tris = ((geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0) / 3) * (object.isInstancedMesh ? (object.count ?? 1) : 1)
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

  shadowMapSize(size: number): void {
    this.sun.shadow.mapSize.set(size, size)
  }

  /** Look pass, adaptive quality: shadow maps on or off and the share of wildflowers drawn (0 … 1). */
  setQuality(shadows: boolean, vegetation: number): void {
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows
      this.sun.castShadow = shadows
      // Materials compiled with or without shadow code must recompile.
      this.scene.traverse((o) => {
        const m = (o as Mesh).material
        if (m) for (const one of Array.isArray(m) ? m : [m]) one.needsUpdate = true
      })
    }
    ;(this.shadows.material as MeshBasicMaterial).opacity = shadows ? 0.2 : 0.34
    this.setVegetation(vegetation)
  }

  private setVegetation(share: number): void {
    // look2: the lowest rung (no flowers) also drops the fleece texture and the normal maps, and the far smoke.
    const lite = share === 0
    if ((this.woolOn.value === 0) !== lite) {
      this.woolOn.value = lite ? 0 : 1
      this.rockMaterial.normalMap = lite ? null : this.rockNormal
      this.barkMaterial.normalMap = lite ? null : this.barkNormal
      this.rockMaterial.needsUpdate = this.barkMaterial.needsUpdate = true
      for (const s of this.farSmoke.slice(4)) s.sprite.visible = !lite
      // The far forest, hills and mountains are left out (the haze hides the cut): a GPU-less browser lands here.
      this.camera.far = lite ? 280 : 700
      this.camera.updateProjectionMatrix()
      this.sky.scale.setScalar(lite ? 0.5 : 1)
    }
    this.vegetation = share
    for (const w of this.wildflowers) w.mesh.count = Math.round(w.full * share)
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
      const kind = valley.kind[tile]
      if (q === 0) base = inPen ? DIRT : x < FOREST_MARGIN || x > valley.width - FOREST_MARGIN || y < FOREST_MARGIN ? FOREST_FLOOR : POOR
      else if (kind === KIND.clover) base = colour.copy(POOR).lerp(CLOVER, Math.min(1, q * 1.2))
      else if (kind === KIND.cabbage) base = CABBAGE_SOIL
      else base = colour.copy(POOR).lerp(q < 0.5 ? GOOD : LUSH, q < 0.5 ? q * 2 : Math.min(1, (q - 0.5) * 2))
      // v1: each meadow kind has its own blossom (white clover, purple herbs, gold alpine flowers).
      const bloomTint = kind === KIND.clover ? CLOVER_FLOWER : kind === KIND.herbs ? HERB_FLOWER : kind === KIND.alpine ? ALPINE_FLOWER : null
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
            const f = bloomTint && flower % 2 === 0 ? bloomTint : FLOWERS[flower]
            const k = bloomTint ? 0.55 : 0.25
            r += (f.r - r) * k
            gg += (f.g - gg) * k
            b += (f.b - b) * k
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
    this.waterTime.value = reduceMotion ? 0 : now
    this.mountainMaterial.color.set('#ffffff').lerp(light.skyTop, 0.42)
    this.skyMaterial.uniforms.top.value.copy(light.skyTop)
    this.skyMaterial.uniforms.horizon.value.copy(light.sky)
    this.sky.position.copy(this.camera.position)
    // look2: the haze leans to the sky's blue, so the far forest and hills recede as in the reference.
    this.fog.color.copy(light.sky).lerp(light.skyTop, 0.38)
    // v1 fog: the valley's haze closes in (the HUD greys the screen round the shepherd on top of it).
    if (state.fog > 0) this.fog.color.lerp(tmpB.set('#dfe5e8'), state.fog)
    const reach = Math.max(0, this.viewDistance - 40)
    this.fog.near = 95 + reach - 50 * state.fog
    this.fog.far = 340 + reach * 1.5 - 230 * state.fog
    // The lowest rung draws only to 280 m: the haze closes before that.
    if (this.woolOn.value === 0) {
      this.fog.near = Math.min(this.fog.near, 120)
      this.fog.far = Math.min(this.fog.far, 270)
    }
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
    this.sun.position.set(this.lookAt.x + sunX, sunY, this.lookAt.z - 50)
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

    for (const s of this.farSmoke) {
      s.age += dt / 7
      if (s.age >= 1) s.age -= 1
      s.sprite.position.set(this.farSmokeFrom.x + s.age * 4, this.farSmokeFrom.y + s.age * 11, this.farSmokeFrom.z - s.age * 2)
      s.sprite.scale.setScalar(1.4 + s.age * 5)
      ;(s.sprite.material as SpriteMaterial).opacity = Math.sin(s.age * Math.PI) * 0.7
    }
    // The home pin bobs over the gate, its ring breathes.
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
    this.halo.scale.setScalar(1.25 * SHEPHERD_SCALE)
    this.seeThrough.value.set(sh.x - W / 2, sh.y - L / 2, 1)
    // He turns into a new direction over a few frames rather than snapping round.
    let turnBy = sh.heading - this.shownHeading
    while (turnBy > Math.PI) turnBy -= Math.PI * 2
    while (turnBy < -Math.PI) turnBy += Math.PI * 2
    this.shownHeading += turnBy * (reduceMotion || sh.swing > 0 ? 1 : Math.min(1, dt * 12))
    this.shepherd.root.rotation.y = -this.shownHeading
    this.shepherd.pose(walk, dt, swingProgress, dt > 0 ? dHeading / dt : 0, now, reduceMotion)
    m.compose(pos.set(sh.x - W / 2, 0.03, sh.y - L / 2), q.identity(), scl.set(1.6 * SHEPHERD_SCALE, 1, 1.6 * SHEPHERD_SCALE))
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
      ;(ring.material as MeshBasicMaterial).opacity = wolf.state === 'fleeing' ? 0.25 : 0.55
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
