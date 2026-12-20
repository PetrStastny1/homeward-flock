import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  UniformsLib,
  UniformsUtils,
  Vector3,
  Vector4,
  type Texture,
} from 'three'
import atlas from './atlas.json' with { type: 'json' }

/**
 * Painted 2.5D pasture (branch `painted`): the owner's painted sprites drawn as camera-facing cards, the painted
 * meadow tile on the ground with macro variation and the grazing tint, a painted stream and the Beskydy hills band
 * behind everything. The camera never turns in play, so every card faces it with a fixed yaw and the static cards
 * are sorted far-to-near once (one draw call, blended edges, no per-frame sorting).
 *
 * Art: public/art/paint/ (built by `npm run assets` from the owner's AI-generated pictures). A small first-load
 * set (`*-lo.webp`) is swapped for the full size once the pasture is up.
 */

export type Sprite = keyof typeof atlas.sprites

const loader = new TextureLoader()
const url = (path: string) => `${import.meta.env.BASE_URL}art/paint/${path}`

/** Loads the small texture first and the full-size one after `delayMs`, swapping the image in place. */
function lazyTexture(name: string, repeat: boolean, delayMs: number): Texture {
  const t = loader.load(url(`${name}-lo.webp`))
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping
  if (typeof window !== 'undefined')
    setTimeout(() => {
      loader.load(url(`${name}.webp`), (full) => {
        t.image = full.image
        t.needsUpdate = true
      })
    }, delayMs)
  return t
}

/** The three painted textures, shared by every pasture. */
export interface PaintTextures {
  atlas: Texture
  grass: Texture
  hills: Texture
}

let shared: PaintTextures | null = null
export function paintTextures(): PaintTextures {
  shared ??= { atlas: lazyTexture('atlas', false, 2500), grass: lazyTexture('grass', true, 1800), hills: lazyTexture('hills', false, 3200) }
  return shared
}

/** Uniforms every painted material reads, updated once a frame by the pasture. */
export interface PaintUniforms {
  /** The day's light on the painted art (multiplier, linear). */
  light: { value: Color }
  time: { value: number }
  /** The camera's right vector on the ground and the cards' up vector (leaned a little towards the camera). */
  camRight: { value: Vector3 }
  camUp: { value: Vector3 }
  /** Ground direction a lying card's top runs along, already stretched for the camera's elevation. */
  lieAxis: { value: Vector3 }
  /** Shepherd (xy, world x/z) and flock centre (zw): cards standing in front of them fade. */
  focus: { value: Vector4 }
  flockRadius: { value: number }
  /** Share of the flora drawn (adaptive quality: 0 … 1). */
  share: { value: number }
  /** Per-texel grass tint (rgb, ×2) and grass left (a); the box maps world x/z into it. */
  grass: { value: Texture | null }
  grassBox: { value: Vector4 }
  /** Static ground detail: r = trodden dirt, g = wet bank, b = forest shade. */
  detail: { value: Texture | null }
}

export function paintUniforms(): PaintUniforms {
  return {
    light: { value: new Color(1, 1, 1) },
    time: { value: 0 },
    camRight: { value: new Vector3(1, 0, 0) },
    camUp: { value: new Vector3(0, 1, 0) },
    lieAxis: { value: new Vector3(0, 0, -1) },
    focus: { value: new Vector4(0, 0, 0, 0) },
    flockRadius: { value: 6 },
    share: { value: 1 },
    grass: { value: null },
    grassBox: { value: new Vector4(0, 0, 1, 1) },
    detail: { value: null },
  }
}

const NOISE = `
float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), f.x), mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float pFbm(vec2 p) { return pNoise(p) * 0.55 + pNoise(p * 2.13 + 7.1) * 0.3 + pNoise(p * 4.7 - 3.3) * 0.15; }
`

// ---------------------------------------------------------------- cards

/** One card: a sprite standing (or lying) on the ground at x/z, `height` metres tall. */
export interface Card {
  sprite: Sprite
  x: number
  z: number
  height: number
  /** Share of the sprite's height that sits below the ground (the painted base hides in the turf). */
  sink?: number
  flip?: boolean
  /** Brightness multiplier per channel (variety, distance). */
  tint?: readonly [number, number, number]
  /** Sway at the top, metres (flowers, grass, birch). */
  sway?: number
  /** Shrinks with the grass left on its tile (flowers on the grazing meadows). */
  grazeable?: boolean
  /** Lies flat on the ground, stretched so the camera sees it upright (the bridges). */
  lie?: boolean
  /** Fades when it stands in front of the shepherd or the flock. */
  fade?: boolean
  /** 0 … 1: drawn only while the flora share is above it (adaptive quality thins the flora evenly); none: always. */
  rank?: number
}

const CARD_VERTEX = `
attribute vec3 offset;
attribute vec2 size;
attribute vec4 rect;
attribute vec4 extra; // x: sink, y: sway, z: grazeable, w: rank
attribute vec4 tintFlags; // rgb: tint, a: flags (1 lie, 2 fade)
uniform vec3 camRight;
uniform vec3 camUp;
uniform vec3 lieAxis;
uniform float time;
uniform float share;
uniform vec4 focus;
uniform float flockRadius;
uniform sampler2D grass;
uniform vec4 grassBox;
varying vec2 vUv;
varying vec3 vTint;
varying float vFade;
#include <fog_pars_vertex>
void main() {
  float s = 1.0;
  if (extra.z > 0.5) {
    float left = texture2D(grass, (offset.xz - grassBox.xy) * grassBox.zw).a;
    s = 0.2 + 0.8 * smoothstep(0.05, 0.75, left);
  }
  if (extra.w >= share) s = 0.0;
  float flags = tintFlags.a;
  float lie = mod(flags, 2.0);
  float fade = step(2.0, flags);
  vec2 p = position.xy;
  float h = size.y * s;
  float y = (p.y - extra.x) * h;
  float sway = extra.y * sin(time * 1.6 + offset.x * 0.37 + offset.z * 0.23) * p.y * p.y * s;
  vec3 up = lie > 0.5 ? lieAxis : camUp;
  vec3 world = offset + camRight * (p.x * size.x * s + sway) + up * y;
  if (lie > 0.5) world.y = offset.y;
  vUv = mix(rect.xy, rect.zw, vec2(p.x + 0.5, p.y));
  vTint = tintFlags.rgb;
  // Standing in front of the shepherd or the flock (towards the camera, over them on screen): see-through.
  vFade = 1.0;
  if (fade > 0.5) {
    float reach = size.y * 2.6;
    float a = 1.0 - step(0.0, offset.z - focus.y) * step(offset.z - focus.y, reach) * step(abs(offset.x - focus.x), size.x * 0.5 + 1.2);
    float b = 1.0 - step(0.0, offset.z - focus.w) * step(offset.z - focus.w, reach + flockRadius) * step(abs(offset.x - focus.z), size.x * 0.45 + flockRadius);
    vFade = mix(0.42, 1.0, min(a, b));
  }
  vec4 mvPosition = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  // A see-through card must not hide what stands behind it: it goes to the far end of the depth range (still
  // drawn in its sorted turn, but the flock and the shepherd's own pass draw over it).
  if (vFade < 0.99) gl_Position.z = gl_Position.w * 0.99999;
  #include <fog_vertex>
}
`

const CARD_FRAGMENT = `
uniform sampler2D map;
uniform vec3 light;
uniform float cutout;
varying vec2 vUv;
varying vec3 vTint;
varying float vFade;
#include <fog_pars_fragment>
void main() {
  vec4 c = texture2D(map, vUv);
  if (c.a < cutout) discard;
  // The sprites' lime foliage pulled towards the reference's olive, golden green (flowers keep their colour).
  float green = clamp((c.g - max(c.r, c.b)) * 5.0, 0.0, 1.0);
  c.g = mix(c.g, c.g * 0.66, green);
  c.b += 0.012 * green;
  gl_FragColor = vec4(c.rgb * vTint * light, c.a * vFade);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

/**
 * Builds one instanced card mesh. `blended`: soft painted edges, drawn after the opaque world far-to-near (the
 * cards are sorted by z here, which is the camera's depth order since it never turns). Otherwise cut out at half
 * alpha, drawn with the opaque world in any order (the small flora).
 */
export function cardMesh(cards: readonly Card[], map: Texture, uniforms: PaintUniforms, blended: boolean): Mesh {
  const list = blended ? [...cards].sort((a, b) => a.z - b.z || a.x - b.x) : cards
  const quad = new PlaneGeometry(1, 1, 1, 2).translate(0, 0.5, 0)
  const geometry = new InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.getAttribute('position'))
  const n = list.length
  const offset = new Float32Array(n * 3)
  const size = new Float32Array(n * 2)
  const rect = new Float32Array(n * 4)
  const extra = new Float32Array(n * 4)
  const tint = new Float32Array(n * 4)
  const S = atlas.size
  list.forEach((c, i) => {
    const [px, py, pw, ph] = atlas.sprites[c.sprite]
    const aspect = pw / ph
    offset.set([c.x, c.lie ? 0.07 : 0, c.z], i * 3)
    size.set([c.height * aspect, c.height], i * 2)
    // Atlas v runs bottom-up (flipY): the sprite's bottom row is the card's bottom.
    const u0 = (px + 0.5) / S
    const u1 = (px + pw - 0.5) / S
    const v0 = 1 - (py + ph - 0.5) / S
    const v1 = 1 - (py + 0.5) / S
    rect.set(c.flip ? [u1, v0, u0, v1] : [u0, v0, u1, v1], i * 4)
    extra.set([c.sink ?? 0.04, c.sway ?? 0, c.grazeable ? 1 : 0, c.rank ?? -1], i * 4)
    const t = c.tint ?? [1, 1, 1]
    tint.set([t[0], t[1], t[2], (c.lie ? 1 : 0) + (c.fade ? 2 : 0)], i * 4)
  })
  geometry.setAttribute('offset', new InstancedBufferAttribute(offset, 3))
  geometry.setAttribute('size', new InstancedBufferAttribute(size, 2))
  geometry.setAttribute('rect', new InstancedBufferAttribute(rect, 4))
  geometry.setAttribute('extra', new InstancedBufferAttribute(extra, 4))
  geometry.setAttribute('tintFlags', new InstancedBufferAttribute(tint, 4))
  geometry.instanceCount = n
  const material = new ShaderMaterial({
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ...uniforms, map: { value: map }, cutout: { value: blended ? 0.04 : 0.45 } },
    vertexShader: CARD_VERTEX,
    fragmentShader: CARD_FRAGMENT,
    fog: true,
    transparent: blended,
    depthWrite: true,
    side: DoubleSide,
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.name = blended ? 'cards' : 'flora'
  return mesh
}

// ---------------------------------------------------------------- ground

const GROUND_VERTEX = `
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`

const GROUND_FRAGMENT = `
uniform sampler2D paint;
uniform sampler2D grass;
uniform sampler2D detail;
uniform vec4 grassBox;
uniform vec3 light;
uniform float lite;
varying vec3 vWorld;
#include <fog_pars_fragment>
${NOISE}
void main() {
  vec2 w = vWorld.xz;
  // The painted tile at two scales and turns, blended by a soft noise mask: no repeat shows.
  vec3 a = texture2D(paint, w / 6.5).rgb;
  vec3 col = a;
  if (lite < 0.5) {
    vec2 r = vec2(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8);
    vec3 b = texture2D(paint, r / 8.9 + 0.37).rgb;
    col = mix(a, b, smoothstep(0.38, 0.62, pNoise(w * 0.07)));
  }
  // The owner's tile is a bright lime; Petr's reference meadow is an olive, golden green with deeper strokes.
  const vec3 gMean = vec3(0.15, 0.41, 0.0008);
  col = max(vec3(0.0), gMean + (col - gMean) * 2.2);
  col = col * vec3(1.22, 0.63, 1.0) + vec3(0.0, 0.0, 0.05) * col.g;
  // Macro light: warm sunlit swathes and deeper, cooler green hollows, as in a painted meadow.
  float m = pFbm(w * 0.03);
  float fine = pNoise(w * 0.45);
  col *= mix(vec3(0.66, 0.78, 0.6), vec3(1.16, 1.06, 0.74), smoothstep(0.25, 0.8, m));
  col *= 0.86 + 0.26 * fine;
  // Grass kind and grazing (rgb multiplier stored halved).
  vec2 gUv = (w - grassBox.xy) * grassBox.zw;
  vec4 g = texture2D(grass, gUv);
  col *= g.rgb * 2.0;
  // Grazed short: the blades flatten towards their mean (fewer strokes), so eaten turf reads as cropped.
  float lum = dot(col, vec3(0.3, 0.59, 0.11));
  col = mix(col, vec3(lum) * vec3(1.25, 1.05, 0.5), (1.0 - g.a) * 0.45);
  vec4 d = texture2D(detail, gUv);
  // Forest floor: shaded, mossy.
  col = mix(col, col * vec3(0.55, 0.66, 0.5), d.b);
  // Wet banks by the stream.
  col = mix(col, col * vec3(0.7, 0.78, 0.62), d.g);
  // Trodden dirt: warm ochre with darker ruts and a few pale stones.
  vec3 dirt = vec3(0.62, 0.45, 0.25) * (0.82 + 0.3 * pNoise(w * 1.3)) ;
  dirt = mix(dirt, vec3(0.78, 0.66, 0.48), smoothstep(0.82, 0.95, pNoise(w * 3.1)) * 0.7);
  col = mix(col, dirt, smoothstep(0.15, 0.85, d.r + (fine - 0.5) * 0.35) * step(0.02, d.r));
  gl_FragColor = vec4(col * light, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

export function groundMaterial(paint: Texture, uniforms: PaintUniforms, lite: { value: number }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), paint: { value: paint }, grass: uniforms.grass, detail: uniforms.detail, grassBox: uniforms.grassBox, light: uniforms.light, lite },
    vertexShader: GROUND_VERTEX,
    fragmentShader: GROUND_FRAGMENT,
    fog: true,
  })
}

/** A data texture of the valley's texels (linear data, not colour): grass tint and grass left, or the detail mask. */
export function dataTexture(data: Uint8Array, width: number, height: number): DataTexture {
  const t = new DataTexture(data, width, height, RGBAFormat)
  t.colorSpace = NoColorSpace
  t.magFilter = LinearFilter
  t.minFilter = LinearFilter
  t.flipY = false
  t.needsUpdate = true
  return t
}

// ---------------------------------------------------------------- stream

const WATER_FRAGMENT = `
uniform vec3 light;
uniform float time;
varying vec3 vWorld;
varying vec2 vAcross;
#include <fog_pars_fragment>
${NOISE}
void main() {
  float a = abs(vAcross.x);
  vec2 w = vWorld.xz;
  // Deep blue-green in the middle, bright turquoise shallows, a pale sandy rim.
  vec3 deep = vec3(0.16, 0.42, 0.62);
  vec3 shallow = vec3(0.42, 0.74, 0.82);
  vec3 col = mix(deep, shallow, smoothstep(0.15, 0.85, a));
  float flow = pNoise(vec2(w.x * 0.55 - time * 1.1, w.y * 1.6)) * 0.6 + pNoise(vec2(w.x * 1.7 - time * 1.9, w.y * 3.0)) * 0.4;
  col *= 0.88 + 0.22 * flow;
  // Painted white ripple strokes and glints of the low sun.
  float streak = smoothstep(0.7, 0.86, pNoise(vec2(w.x * 0.9 - time * 1.4, w.y * 5.0 + vAcross.x * 2.0)));
  col = mix(col, vec3(0.93, 0.97, 1.0), streak * 0.75 * (1.0 - smoothstep(0.75, 0.95, a)));
  col += vec3(1.0, 0.9, 0.65) * smoothstep(0.9, 0.97, pNoise(w * 2.3 + vec2(-time * 0.7, time * 0.3))) * 0.5;
  // Foam along the edge, then a soft wet rim that melts into the bank.
  col = mix(col, vec3(0.9, 0.95, 0.95), smoothstep(0.84, 0.93, a) * (0.5 + 0.5 * pNoise(w * 2.0 + time)));
  float alpha = 1.0 - smoothstep(0.93, 1.0, a);
  gl_FragColor = vec4(col * light, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

const WATER_VERTEX = `
attribute float across;
varying vec3 vWorld;
varying vec2 vAcross;
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vAcross = vec2(across, 0.0);
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`

/** The painted stream along its line: a strip `half` metres to each side. */
export function streamMesh(line: readonly Vector3[], half: number, uniforms: PaintUniforms): Mesh {
  const positions: number[] = []
  const across: number[] = []
  const index: number[] = []
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)]
    const b = line[Math.min(line.length - 1, i + 1)]
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const nx = -(b.z - a.z) / len
    const nz = (b.x - a.x) / len
    // The banks wobble a little, as a brush would leave them.
    const wob = 1 + 0.12 * Math.sin(p.x * 0.41) + 0.08 * Math.sin(p.x * 1.3 + 1)
    for (const k of [-1, -0.55, 0, 0.55, 1]) {
      positions.push(p.x + nx * half * wob * k, 0, p.z + nz * half * wob * k)
      across.push(k)
    }
    if (i > 0) {
      const o = i * 5
      for (let k = 0; k < 4; k++) index.push(o - 5 + k, o + k, o - 4 + k, o - 4 + k, o + k, o + 1 + k)
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('across', new Float32BufferAttribute(across, 1))
  g.setIndex(index)
  const material = new ShaderMaterial({
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), light: uniforms.light, time: uniforms.time },
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    fog: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  })
  const mesh = new Mesh(g, material)
  mesh.name = 'stream'
  mesh.position.y = 0.04
  mesh.renderOrder = 0
  return mesh
}

// ---------------------------------------------------------------- the hills band

const HILLS_FRAGMENT = `
uniform sampler2D map;
uniform vec3 light;
uniform vec3 haze;
uniform float hazeAmount;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(map, vUv).rgb;
  // Haze thickens towards the painting's foot, where it meets the valley's far forest.
  float k = smoothstep(0.62, 0.25, vUv.y) * hazeAmount;
  gl_FragColor = vec4(mix(c * light, haze, k), 1.0);
  #include <colorspace_fragment>
}
`

/**
 * The painted Beskydy band: drawn first, behind everything, like a sky. It keeps a fixed distance ahead of the
 * camera and slides only a little as the camera moves across the valley (far hills barely move).
 */
export function hillsMesh(map: Texture, uniforms: PaintUniforms): Mesh {
  const material = new ShaderMaterial({
    uniforms: { map: { value: map }, light: uniforms.light, haze: { value: new Color() }, hazeAmount: { value: 0.18 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: HILLS_FRAGMENT,
    depthWrite: false,
    depthTest: false,
    fog: false,
  })
  // The band runs a whole height further down than the painting, repeating its forested foot (the texture clamps
  // at the edge), so no strip of fogged far ground or sky shows between the painting and the valley's own forest.
  const geometry = new PlaneGeometry(1, 2).translate(0, -0.5, 0)
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setY(i, geometry.getAttribute('position').getY(i) + 0.5)
  const mesh = new Mesh(geometry, material)
  mesh.name = 'hills'
  mesh.renderOrder = -2
  mesh.frustumCulled = false
  return mesh
}

// ---------------------------------------------------------------- sun glow

/** The low sun's glow in the top-left corner of the frame, as in the reference: an additive screen-space quad. */
export function sunGlowMesh(): Mesh {
  const material = new ShaderMaterial({
    uniforms: { colour: { value: new Color('#ffcf8a') }, aspect: { value: 0.5 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform vec3 colour;
uniform float aspect;
varying vec2 vUv;
void main() {
  vec2 d = (vUv - vec2(-0.02, 1.02)) * vec2(aspect, 1.0);
  float r = length(d);
  float k = exp(-r * r * 14.0) * 0.8 + exp(-r * 4.5) * 0.2;
  gl_FragColor = vec4(colour * k, 1.0);
  #include <colorspace_fragment>
}`,
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    fog: false,
  })
  const mesh = new Mesh(new PlaneGeometry(2, 2), material)
  mesh.name = 'sun-glow'
  mesh.frustumCulled = false
  mesh.renderOrder = 20
  return mesh
}
