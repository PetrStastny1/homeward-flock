import { Color, DataTexture, Vector3, DoubleSide, Group, LinearFilter, Mesh, MeshToonMaterial, RedFormat, type BufferGeometry, type Material, type Object3D } from 'three'
import { collieParts, shepherdParts, wolfEyeGeometry, wolfParts, type CanineParts } from './models.ts'

/**
 * Animated figures built as small hierarchies of painted parts (no skinning: a part per limb is cheap and
 * reads well at phone size). Every rig only *shows* the day state: walk cycles come from speed, poses from
 * what the logic says the body is doing.
 */

let gradient: DataTexture | null = null

/**
 * painted: a soft painterly ramp (linear between five steps, a long gentle shoulder) instead of hard toon bands,
 * so the figures sit in the painted art; the cool shade comes from the sky light, the warm key from the sun.
 */
function toonGradient(): DataTexture {
  if (gradient) return gradient
  gradient = new DataTexture(new Uint8Array([118, 150, 190, 228, 250, 255]), 6, 1, RedFormat)
  gradient.minFilter = LinearFilter
  gradient.magFilter = LinearFilter
  gradient.generateMipmaps = false
  gradient.needsUpdate = true
  return gradient
}

export interface RimMaterial extends MeshToonMaterial {
  rim: { value: Color }
  rimStrength: { value: number }
}

/**
 * Toon material with a view-dependent rim. The soft warm rim lifts friendly figures off the grass; a strong
 * red one marks the wolves as the enemy at a glance, at no extra draw call.
 */
export function rimMaterial(rim: string, strength: number, options: { transparent?: boolean; opacity?: number; doubleSided?: boolean; power?: number; vertexColors?: boolean } = {}): RimMaterial {
  const material = new MeshToonMaterial({ vertexColors: options.vertexColors ?? true, gradientMap: toonGradient(), transparent: options.transparent ?? false, opacity: options.opacity ?? 1 }) as RimMaterial
  if (options.doubleSided) material.side = DoubleSide
  material.rim = { value: new Color(rim) }
  material.rimStrength = { value: strength }
  // A higher power keeps the rim to a thin edge (the wolves: body first, red second).
  const power = (options.power ?? 2.4).toFixed(2)
  material.customProgramCacheKey = () => `rim-${power}`
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rimColour = material.rim
    shader.uniforms.rimStrength = material.rimStrength
    shader.fragmentShader = `uniform vec3 rimColour;\nuniform float rimStrength;\n${shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `outgoingLight += rimColour * rimStrength * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), ${power});\n#include <opaque_fragment>`,
    )}`
  }
  if (options.transparent) material.depthWrite = false
  return material
}

function mesh(geometry: BufferGeometry, material: Material, parent: Object3D, x = 0, y = 0, z = 0): Mesh {
  const m = new Mesh(geometry, material)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}

function pivot(parent: Object3D, x = 0, y = 0, z = 0): Group {
  const g = new Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

const smoothstep = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

// ---------------------------------------------------------------- shepherd

let shepherdGeometry: ReturnType<typeof shepherdParts> | null = null

export class ShepherdRig {
  readonly root = new Group()
  private readonly body = new Group()
  private readonly torso: Group
  private readonly head: Group
  private readonly cloak: Mesh
  private readonly hips: Group[] = []
  private readonly knees: Group[] = []
  private readonly shoulders: Group[] = []
  private readonly elbows: Group[] = []
  private readonly crook: Group
  private phase = 0
  private turn = 0

  constructor(material: Material, cloakMaterial: Material) {
    const g = (shepherdGeometry ??= shepherdParts())
    this.root.add(this.body)
    const pelvis = pivot(this.body, 0, 0.98, 0)
    mesh(g.pelvis, material, pelvis)
    this.torso = pivot(pelvis, 0, 0.06, 0)
    mesh(g.torso, material, this.torso)
    this.cloak = mesh(g.cloak, cloakMaterial, this.torso, -0.02, 0.6, 0)
    this.head = pivot(this.torso, 0.01, 0.62, 0)
    mesh(g.head, material, this.head)
    for (const side of [1, -1]) {
      const hip = pivot(pelvis, 0, -0.05, side * 0.12)
      mesh(g.thigh, material, hip)
      const knee = pivot(hip, 0, -0.46, 0)
      mesh(g.shin, material, knee)
      this.hips.push(hip)
      this.knees.push(knee)
      const shoulder = pivot(this.torso, 0, 0.52, side * 0.27)
      mesh(g.upperArm, material, shoulder)
      const elbow = pivot(shoulder, 0, -0.3, 0)
      mesh(g.forearm, material, elbow)
      this.shoulders.push(shoulder)
      this.elbows.push(elbow)
    }
    // The crook in the right hand (side −1 is the right when facing +x).
    this.crook = pivot(this.elbows[1], 0.02, -0.3, 0)
    mesh(g.crook, material, this.crook)
  }

  /**
   * speed: m/s along the ground; swing: 0 … 1 progress of a crook swing (0 = none); turnRate: rad/s of
   * heading change (leans into turns); t: seconds for idle motion.
   */
  pose(speed: number, dt: number, swing: number, turnRate: number, t: number, reduceMotion: boolean): void {
    const walk = Math.min(1, speed / 5)
    this.phase += dt * (1.6 + speed * 1.45)
    const p = this.phase
    const m = reduceMotion ? 0.3 : 1
    const stride = 0.75 * walk * m
    this.turn += (Math.max(-1, Math.min(1, turnRate * 0.12)) - this.turn) * Math.min(1, dt * 8)
    // Body bob twice per cycle, a little lean forward when walking and into turns.
    this.body.position.y = Math.abs(Math.sin(p)) * 0.07 * walk * m
    this.body.rotation.z = -0.1 * walk
    this.body.rotation.x = this.turn * 0.25
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1
      const leg = Math.sin(p + (i ? Math.PI : 0))
      this.hips[i].rotation.z = leg * stride
      // Knee bends on the forward swing.
      this.knees[i].rotation.z = -Math.max(0, -Math.cos(p + (i ? Math.PI : 0))) * 0.9 * walk * m - 0.05
      const arm = -leg * 0.55 * walk * m
      this.shoulders[i].rotation.z = arm + (i === 1 ? 0.25 : 0)
      this.shoulders[i].rotation.x = s * 0.12
      this.elbows[i].rotation.z = i === 1 ? 0.9 : 0.25 + walk * 0.35
    }
    // Hold the crook upright while walking, planted a little ahead.
    this.crook.rotation.z = -(this.shoulders[1].rotation.z + this.elbows[1].rotation.z) - 0.12 - Math.sin(p) * 0.08 * walk
    // Idle: breathing, an occasional look round.
    const idle = 1 - walk
    this.torso.rotation.z = Math.sin(t * 1.6) * 0.02 * idle
    this.head.rotation.y = Math.sin(t * 0.5) * 0.35 * idle * m
    this.head.rotation.z = -0.05 * walk
    this.cloak.rotation.z = -(0.03 + walk * 0.12 + Math.sin(p * 2) * 0.03 * walk * m)
    this.cloak.rotation.x = -this.turn * 0.3

    if (swing > 0) {
      // Raise the crook up and back (0 … 0.32), chop it down in front (0.32 … 0.5), recover (0.62 … 1).
      const up = smoothstep(0, 0.3, swing)
      const down = smoothstep(0.3, 0.46, swing)
      const w = 1 - smoothstep(0.62, 1, swing)
      const mix = (a: number, b: number) => a + (b - a) * w
      this.shoulders[1].rotation.z = mix(this.shoulders[1].rotation.z, 3.4 * up - 2.2 * down)
      this.shoulders[0].rotation.z = mix(this.shoulders[0].rotation.z, 2.9 * up - 1.9 * down)
      this.shoulders[0].rotation.x = mix(this.shoulders[0].rotation.x, -0.35)
      this.shoulders[1].rotation.x = mix(this.shoulders[1].rotation.x, 0.15)
      this.elbows[1].rotation.z = mix(this.elbows[1].rotation.z, 0.2)
      this.elbows[0].rotation.z = mix(this.elbows[0].rotation.z, 0.3)
      this.crook.rotation.z = mix(this.crook.rotation.z, this.crook.rotation.z + (Math.PI - this.crook.rotation.z) * up)
      this.body.rotation.z = mix(this.body.rotation.z, 0.12 * up - 0.38 * down)
      this.hips[0].rotation.z = mix(this.hips[0].rotation.z, 0.4 * down)
      this.hips[1].rotation.z = mix(this.hips[1].rotation.z, -0.3 * down)
      this.knees[1].rotation.z = mix(this.knees[1].rotation.z, -0.4 * down)
    }
  }

  /** World position of the crook's hook, for the impact puff. */
  hookWorld(target: { x: number; y: number; z: number }): void {
    const v = this.crook.localToWorld(this.crook.position.clone().set(0.1, 1.05, 0))
    target.x = v.x
    target.y = v.y
    target.z = v.z
  }
}

// ---------------------------------------------------------------- dog and wolf

let rigCount = 0

/** look2: 'lie' = the collie lies down when idle a while (Petr's reference). */
export type CanineMode = 'move' | 'sit' | 'lie' | 'stalk' | 'flee' | 'stunned' | 'watch'

export class CanineRig {
  readonly root = new Group()
  private readonly body: Group
  private readonly head: Group
  private readonly tail: Group
  private readonly legs: Group[] = []
  private readonly height: number
  private readonly look: CanineLook
  private phase = (rigCount++ * 2.3) % 6.28
  private sitAmount = 0
  bark = 0

  constructor(parts: CanineParts, material: Material, size: { height: number; front: number; back: number; width: number }, look: CanineLook) {
    this.height = size.height
    this.look = look
    this.body = pivot(this.root, 0, size.height, 0)
    mesh(parts.body, material, this.body)
    this.head = pivot(this.body, size.front + 0.12, 0.12, 0)
    mesh(parts.head, material, this.head)
    if (look.eyes) mesh(look.eyes.geometry, look.eyes.material, this.head)
    this.tail = pivot(this.body, -size.back - 0.12, 0.06, 0)
    mesh(parts.tail, material, this.tail)
    for (const [x, geometry] of [
      [size.front, parts.frontLeg],
      [-size.back, parts.backLeg],
    ] as const) {
      for (const side of [1, -1]) {
        const leg = pivot(this.body, x, -0.05, side * size.width)
        mesh(geometry, material, leg)
        this.legs.push(leg)
      }
    }
  }

  pose(mode: CanineMode, speed: number, dt: number, t: number, reduceMotion: boolean): void {
    const m = reduceMotion ? 0.3 : 1
    const run = Math.min(1, speed / 8)
    this.phase += dt * (3 + speed * 1.25)
    const p = this.phase
    const sit = mode === 'sit' || mode === 'lie' ? 1 : 0
    this.sitAmount += (sit - this.sitAmount) * Math.min(1, dt * 6)
    const s = this.sitAmount
    this.bark = Math.max(0, this.bark - dt)
    const gallop = speed > this.look.gallopAt
    // Legs: a trot (diagonal pairs) when slow, a bounding gallop when fast.
    const amp = (0.35 + run * 0.6) * Math.min(1, speed / 1.5) * m
    const lf = Math.sin(p)
    const lb = gallop ? Math.sin(p + Math.PI * 0.8) : Math.sin(p + Math.PI)
    const swing = [lf, gallop ? Math.sin(p + 0.35) : -lf, lb, gallop ? Math.sin(p + Math.PI * 0.8 + 0.35) : -lb]
    for (let i = 0; i < 4; i++) this.legs[i].rotation.z = swing[i] * amp * (1 - s)
    this.body.rotation.z = (gallop ? Math.sin(p) * 0.12 * m : 0) + s * 0.55
    // A trot bobs twice per stride; the wolf's long, springy trot shows more of it.
    const trot = Math.min(1, speed / 2)
    this.body.position.y = this.height + (gallop ? Math.abs(Math.sin(p)) * 0.08 : Math.abs(Math.sin(p * 2)) * this.look.trotBob * trot) * m - s * 0.16
    this.body.position.x = -s * 0.08
    // Sitting: hind legs fold forward under the body, forelegs stay upright.
    this.legs[2].rotation.z += s * 0.95
    this.legs[3].rotation.z += s * 0.95
    this.legs[0].rotation.z -= s * 0.55
    this.legs[1].rotation.z -= s * 0.55
    this.root.position.y = 0

    let headPitch = -0.05 - s * 0.45
    let headYaw = 0
    let tailLift = 0.15
    let tailWag = 0
    switch (mode) {
      case 'sit':
      case 'lie':
      case 'watch':
        headYaw = Math.sin(t * 0.7 + this.phase * 0.01) * 0.45 * m
        tailWag = Math.sin(t * 9) * 0.5 * m
        break
      case 'move':
        tailLift = 0.25 + run * 0.15
        tailWag = Math.sin(p * 2) * 0.25 * m
        break
      case 'stalk':
        // Head low and forward, tail level: menacing, not gory.
        headPitch = 0.35
        tailLift = 0
        this.body.position.y -= 0.06
        break
      case 'flee':
        // Ears back, tail tucked between the legs, head low.
        headPitch = 0.25
        tailLift = -0.95
        break
      case 'stunned':
        headPitch = -0.25 + Math.sin(t * 30) * 0.08
        headYaw = Math.sin(t * 22) * 0.25
        tailLift = -0.6
        this.body.position.y -= 0.1
        break
    }
    if (this.bark > 0) {
      // A bark: head snaps up and forward.
      const b = Math.sin((this.bark / 0.35) * Math.PI)
      headPitch -= b * 0.45
      this.body.position.y += b * 0.03
    }
    this.head.rotation.z = -headPitch
    this.head.rotation.y = headYaw
    this.tail.rotation.z = -(tailLift + this.look.tailCarry)
    this.tail.rotation.y = tailWag
  }

  /** World position of the head, a little towards the muzzle for `forward` > 0, for effects. */
  headWorld(forward = 0.25): Vector3 {
    return this.head.localToWorld(new Vector3(0.05 + forward * 0.6, 0.1, 0))
  }
}

/** What sets one canine apart from another beyond its parts. */
export interface CanineLook {
  /** Added to the tail's lift (rad): a collie carries it high, a wolf lets it hang. */
  tailCarry: number
  /** Speed (m/s) from which it gallops instead of trotting. */
  gallopAt: number
  /** Height of the trot's bob, metres before the rig's scale. */
  trotBob: number
  eyes?: { geometry: BufferGeometry; material: Material }
}

let collie: CanineParts | null = null
let wolf: CanineParts | null = null

export function dogRig(material: Material): CanineRig {
  return new CanineRig((collie ??= collieParts()), material, { height: 0.5, front: 0.28, back: 0.26, width: 0.09 }, { tailCarry: 0.45, gallopAt: 4.4, trotBob: 0.02 })
}

let wolfEyes: BufferGeometry | null = null

export function wolfRig(material: Material, eyeMaterial: Material): CanineRig {
  return new CanineRig((wolf ??= wolfParts()), material, { height: 0.72, front: 0.4, back: 0.38, width: 0.1 }, { tailCarry: -0.55, gallopAt: 7.5, trotBob: 0.05, eyes: { geometry: (wolfEyes ??= wolfEyeGeometry()), material: eyeMaterial } })
}
