import { AnimationMixer, Box3, Color, Group, Mesh, MeshBasicMaterial, MeshToonMaterial, Object3D, Quaternion, Vector3, type AnimationAction, type AnimationClip, type Material, type MeshStandardMaterial } from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { crookGeometry, hatGeometry, vestGeometry } from './models.ts'
import { rimMaterial, type CanineMode } from './rigs.ts'

/**
 * Animated characters from CC0 glTF models (Quaternius, see THIRD_PARTY_NOTICES.md): the wolf, the sheepdog and
 * the shepherd, played with an AnimationMixer (idle, walk, run and the action clips). They are recoloured into
 * the game's palette and drawn with the same toon material and rim as everything else. The procedural rigs in
 * rigs.ts stay as the fallback when the models cannot load.
 */

/** What the pasture needs from a shepherd figure; both ShepherdRig and ModelShepherd provide it. */
export interface ShepherdFigure {
  readonly root: Group
  pose(speed: number, dt: number, swing: number, turnRate: number, t: number, reduceMotion: boolean): void
}

/** What the pasture needs from a dog or a wolf; both CanineRig and ModelCanine provide it. */
export interface CanineFigure {
  readonly root: Group
  bark: number
  pose(mode: CanineMode, speed: number, dt: number, t: number, reduceMotion: boolean): void
  /** World position of the head (a little in front of it for `forward` > 0), for effects. */
  headWorld(forward?: number): Vector3
}

export interface CharacterModels {
  wolf: GLTF
  dog: GLTF
  shepherd: GLTF
}

export async function loadCharacterModels(base: string): Promise<CharacterModels> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const [wolf, dog, shepherd] = await Promise.all(['wolf', 'dog', 'shepherd'].map((name) => loader.loadAsync(`${base}models/${name}.glb`)))
  return { wolf, dog, shepherd }
}

type Recolour = Record<string, { colour: string; glow?: boolean }>

/** Swaps the model's PBR materials for toon ones in the game's palette (shared by every copy of the model). */
function toonMaterials(gltf: GLTF, recolour: Recolour, rim: string, strength: number, power: number): Map<string, Material> {
  const out = new Map<string, Material>()
  gltf.scene.traverse((o) => {
    if (!(o instanceof Mesh)) return
    for (const m of [o.material].flat() as MeshStandardMaterial[]) {
      if (out.has(m.name)) continue
      const want = recolour[m.name]
      if (want?.glow) {
        out.set(m.name, new MeshBasicMaterial({ color: want.colour }))
        continue
      }
      const toon = rimMaterial(rim, strength, { power, vertexColors: false })
      toon.color.copy(want ? new Color(want.colour) : m.color)
      out.set(m.name, toon)
    }
  })
  return out
}

/** A copy of the model with its own skeleton, the toon materials, and a wrapper that faces +x like the rigs. */
function instance(gltf: GLTF, materials: Map<string, Material> | Material, size: number, measure: 'length' | 'height', forward: Vector3): { root: Group; model: Object3D; mixer: AnimationMixer } {
  const model = cloneSkinned(gltf.scene)
  model.traverse((o) => {
    if (!(o instanceof Mesh)) return
    o.frustumCulled = false
    o.material = Array.isArray(o.material) ? o.material.map((m) => pick(materials, m)) : pick(materials, o.material)
  })
  // Measure in the idle pose with the skinned vertices themselves (the bind-pose bounds of these files are not
  // reliable once quantized).
  const mixer = new AnimationMixer(model)
  const idle = gltf.animations.find((a) => a.name === 'idle')
  if (idle) {
    mixer.clipAction(idle).play()
    mixer.update(0)
  }
  model.updateMatrixWorld(true)
  const box = new Box3().setFromObject(model, true)
  const extent = box.getSize(new Vector3())
  const now = measure === 'height' ? extent.y : Math.max(extent.x, extent.z)
  const holder = new Group()
  holder.add(model)
  holder.scale.setScalar(size / now)
  // Turn the model's own forward onto +x.
  holder.rotation.y = Math.atan2(forward.z, forward.x)
  model.position.y = -box.min.y
  const root = new Group()
  root.add(holder)
  return { root, model, mixer }
}

function pick(materials: Map<string, Material> | Material, m: Material): Material {
  return materials instanceof Map ? (materials.get(m.name) ?? m) : materials
}

/** Cross-fading between looping clips, with a speed-matched play rate. */
class Animator {
  private readonly actions = new Map<string, AnimationAction>()
  private current: AnimationAction | null = null
  private readonly mixer: AnimationMixer

  constructor(mixer: AnimationMixer, clips: AnimationClip[]) {
    this.mixer = mixer
    for (const clip of clips) this.actions.set(clip.name, mixer.clipAction(clip))
  }

  has(name: string): boolean {
    return this.actions.has(name)
  }

  play(name: string, rate = 1, fade = 0.22): void {
    const next = this.actions.get(name)
    if (!next) return
    next.timeScale = rate
    if (next === this.current) return
    next.reset().play()
    if (this.current) next.crossFadeFrom(this.current, fade, false)
    this.current = next
  }

  /** Holds a clip at a given fraction (0 … 1), for an action the logic times (the crook swing). */
  scrub(name: string, fraction: number): void {
    const action = this.actions.get(name)
    if (!action) return
    if (this.current !== action) {
      this.current?.stop()
      action.reset().play()
      this.current = action
    }
    action.timeScale = 0
    action.time = fraction * action.getClip().duration
  }

  update(dt: number): void {
    this.mixer.update(dt)
  }
}

/** The head's forward direction in model space, from the head and tail bones (the animals' rest pose). */
function animalForward(gltf: GLTF): Vector3 {
  gltf.scene.updateMatrixWorld(true)
  const head = gltf.scene.getObjectByName('Head')?.getWorldPosition(new Vector3())
  const tail = gltf.scene.getObjectByName('Tail1')?.getWorldPosition(new Vector3())
  if (!head || !tail) return new Vector3(0, 0, 1)
  return head.sub(tail).setY(0).normalize()
}

/** look2 lying pose (the sphinx pose of a resting collie): radians round the dog's right, the drop in model units (tuned by eye). */
const LIE = { body: -0.05, upper: -1.5, lower: 0.3, back: -1.2, backLower: 2.4, neck: 0.3, drop: 1.3 }

export interface CanineSpec {
  /** Nose-to-tail length, metres, before the pasture's figure scale. */
  length: number
  /** Ground speed (m/s, after scale) at which the walk and run clips look right at rate 1. */
  walkSpeed: number
  runSpeed: number
  runFrom: number
}

export class ModelCanine implements CanineFigure {
  readonly root: Group
  bark = 0
  private readonly animator: Animator
  private readonly head: Object3D | null
  private readonly spec: CanineSpec
  /** look2: lying down (0 … 1, eased): the sit clip with the chest lowered and the forelegs stretched out. */
  private lie = 0
  private readonly model: Object3D
  private readonly baseY: number
  private readonly lieBones: { body?: Object3D; upper: Object3D[]; lower: Object3D[]; back: Object3D[]; backLower: Object3D[]; neck?: Object3D }
  /** The clip's own rotations of the bones the lying pose turns (a clip that leaves a bone alone would let the turn pile up). */
  private lieRest: { bone: Object3D; q: Quaternion }[] = []

  constructor(gltf: GLTF, materials: Map<string, Material>, spec: CanineSpec) {
    const { root, model, mixer } = instance(gltf, materials, spec.length, 'length', animalForward(gltf))
    this.root = root
    this.spec = spec
    this.head = model.getObjectByName('Head') ?? null
    this.animator = new Animator(mixer, gltf.animations)
    this.animator.play('idle')
    this.model = model
    this.baseY = model.position.y
    const bone = (name: string) => model.getObjectByName(name) ?? undefined
    this.lieBones = {
      body: bone('Body'),
      upper: ['FrontUpperLegL', 'FrontUpperLegR'].map(bone).filter((b): b is Object3D => !!b),
      lower: ['FrontLowerLegL', 'FrontLowerLegR'].map(bone).filter((b): b is Object3D => !!b),
      back: ['BackLegL', 'BackLegR'].map(bone).filter((b): b is Object3D => !!b),
      backLower: ['BackUpperLegL', 'BackUpperLegR'].map(bone).filter((b): b is Object3D => !!b),
      neck: bone('Neck1'),
    }
  }

  /** Turns a bone by `angle` round a world axis (applied after the clip each frame, so it never accumulates). */
  private static turn(bone: Object3D, axis: Vector3, angle: number): void {
    const parent = bone.parent!.getWorldQuaternion(new Quaternion())
    const delta = new Quaternion().setFromAxisAngle(axis, angle)
    bone.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent))
    bone.updateMatrixWorld(true)
  }

  private applyLie(k: number): void {
    const { body, upper, lower, back, backLower, neck } = this.lieBones
    this.root.updateMatrixWorld(true)
    // The dog's own right (its forward is +x of the root).
    const right = new Vector3(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(new Quaternion()))
    if (body) ModelCanine.turn(body, right, LIE.body * k)
    for (const b of upper) ModelCanine.turn(b, right, LIE.upper * k)
    for (const b of lower) ModelCanine.turn(b, right, LIE.lower * k)
    for (const b of back) ModelCanine.turn(b, right, LIE.back * k)
    for (const b of backLower) ModelCanine.turn(b, right, LIE.backLower * k)
    if (neck) ModelCanine.turn(neck, right, LIE.neck * k)
    this.model.position.y = this.baseY - LIE.drop * k
  }

  pose(mode: CanineMode, speed: number, dt: number, _t: number, reduceMotion: boolean): void {
    const { walkSpeed, runSpeed, runFrom } = this.spec
    const scale = this.root.scale.x
    this.bark = Math.max(0, this.bark - dt)
    switch (mode) {
      case 'watch':
        this.animator.play('idle')
        break
      case 'sit':
      case 'lie':
        this.animator.play(this.animator.has('sit') ? 'sit' : 'idle')
        break
      case 'stunned':
        this.animator.play(this.animator.has('hit') ? 'hit' : 'idle', 1.3, 0.08)
        break
      case 'flee':
        this.animator.play('run', Math.max(0.8, speed / (runSpeed * scale)))
        break
      default:
        if (speed < 0.4) this.animator.play(this.bark > 0 && this.animator.has('bark') ? 'bark' : 'idle')
        else if (speed < runFrom) this.animator.play('walk', Math.min(2.2, Math.max(0.6, speed / (walkSpeed * scale))))
        else this.animator.play('run', Math.min(1.8, Math.max(0.7, speed / (runSpeed * scale))))
    }
    for (const r of this.lieRest) r.bone.quaternion.copy(r.q)
    this.animator.update(reduceMotion ? dt * 0.5 : dt)
    const { body, upper, lower, back, backLower, neck } = this.lieBones
    this.lieRest = [body, neck, ...upper, ...lower, ...back, ...backLower].filter((b): b is Object3D => !!b).map((bone) => ({ bone, q: bone.quaternion.clone() }))
    this.lie += ((mode === 'lie' ? 1 : 0) - this.lie) * Math.min(1, dt * 3)
    if (this.lie > 0.01) this.applyLie(this.lie)
    else this.model.position.y = this.baseY
  }

  headWorld(forward = 0.25): Vector3 {
    const p = this.head ? this.head.getWorldPosition(new Vector3()) : this.root.getWorldPosition(new Vector3()).setY(1)
    const yaw = -this.root.rotation.y
    return p.add(new Vector3(Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(forward * this.root.scale.x))
  }
}

export class ModelShepherd implements ShepherdFigure {
  readonly root: Group
  private readonly animator: Animator
  private readonly headBone: Object3D | null

  constructor(gltf: GLTF, materials: Map<string, Material> | Material, props: { hat: Material; crook: Material; vest?: Material }) {
    const { root, model, mixer } = instance(gltf, materials, 1.75, 'height', new Vector3(0, 0, 1))
    this.root = root
    this.animator = new Animator(mixer, gltf.animations)
    // Pose him in the idle clip, then hang the props on the bones where they belong in that pose.
    this.animator.play('idle')
    this.animator.update(0)
    root.updateMatrixWorld(true)
    const head = model.getObjectByName('Head')
    const palm = model.getObjectByName('PalmR')
    const box = new Box3().setFromObject(model, true)
    const height = box.max.y - box.min.y
    const unit = height / 1.75
    if (head) {
      const hat = new Mesh(hatGeometry(), props.hat)
      const top = head.getWorldPosition(new Vector3())
      hat.position.set(top.x, box.max.y - 0.13 * unit, top.z)
      hat.scale.setScalar(unit)
      root.add(hat)
      head.attach(hat)
    }
    const torso = model.getObjectByName('Torso')
    if (torso && props.vest) {
      const vest = new Mesh(vestGeometry(), props.vest)
      const at = torso.getWorldPosition(new Vector3())
      vest.position.set(at.x, box.min.y + 1.16 * unit, at.z)
      vest.scale.setScalar(unit)
      root.add(vest)
      torso.attach(vest)
    }
    this.headBone = head ?? null
    // painted: the reference's shepherd is a chunky little figure: a touch broader and shorter, a bigger head
    // (set each frame in pose(), after the clip).
    const holder = root.children[0]
    holder.scale.multiply(new Vector3(1.14, 0.95, 1.14))
    if (palm) {
      const crook = new Mesh(crookGeometry(), props.crook)
      const grip = palm.getWorldPosition(new Vector3())
      crook.position.copy(grip)
      crook.scale.setScalar(unit)
      // The hook faces forward (+x after the wrapper's turn).
      crook.rotation.y = 0
      root.add(crook)
      palm.attach(crook)
    }
  }

  pose(speed: number, dt: number, swing: number, _turnRate: number, _t: number, reduceMotion: boolean): void {
    if (swing > 0) this.animator.scrub('swing', Math.min(0.99, swing))
    else if (speed < 0.35) this.animator.play('idle')
    else if (speed < 5.2) this.animator.play('walk', Math.min(1.8, Math.max(0.6, speed / (1.7 * this.root.scale.x))))
    else this.animator.play('run', Math.min(1.6, Math.max(0.8, speed / (4.6 * this.root.scale.x))))
    this.animator.update(reduceMotion ? dt * 0.5 : dt)
    this.headBone?.scale.setScalar(1.04)
  }
}

const VEST_RED = '#c23a2a'

/** Builds the shared materials once and makes figures from the loaded models. */
export class CharacterFactory {
  private readonly wolfMaterials: Map<string, Material>
  private readonly dogMaterials: Map<string, Material>
  private readonly shepherdMaterials: Map<string, Material>
  private readonly hat: Material
  private readonly crook: Material
  private readonly vest: Material
  private readonly models: CharacterModels

  constructor(models: CharacterModels, wolfRim: { colour: string; strength: number; power: number }) {
    this.models = models
    // Darker grey coat, pale belly and muzzle, glowing amber eyes; thin red rim marks the enemy.
    this.wolfMaterials = toonMaterials(models.wolf, { Main: { colour: '#4a4f5c' }, Main_Light: { colour: '#cfc8ba' }, Nose: { colour: '#1a1718' }, Eyes_Black: { colour: '#ffcf3a', glow: true } }, wolfRim.colour, wolfRim.strength, wolfRim.power)
    // A black-and-white sheepdog: different coat, curled tail carried high, smaller, warm rim.
    this.dogMaterials = toonMaterials(models.dog, { Main: { colour: '#22201f' }, Main_Light: { colour: '#f6f1e7' } }, '#fff1d6', 0.3, 2.4)
    // Valašský shepherd: linen shirt, brown trousers, warm skin.
    this.shepherdMaterials = toonMaterials(models.shepherd, { Shirt: { colour: '#f4efe3' }, Pants: { colour: '#6a4528' }, Skin: { colour: '#e2ad86' }, Hair: { colour: '#5a3b25' }, Eyes: { colour: '#2a1f1a' } }, '#fff1d6', 0.28, 2.4)
    this.hat = rimMaterial('#fff1d6', 0.2)
    this.crook = rimMaterial('#fff1d6', 0.2)
    this.vest = rimMaterial('#fff1d6', 0.2, { doubleSided: true })
    ;(this.vest as MeshToonMaterial).color.set(VEST_RED)
  }

  /**
   * v1 looks: the hat's colour (null: the black valašský hat with its red band) and the shirt's (null: the folk
   * red that makes him stand out from the cream flock).
   */
  tint(hat: string | null, shirt: string | null): void {
    const h = this.hat as MeshToonMaterial
    h.vertexColors = !hat
    h.color.set(hat ?? '#ffffff')
    h.needsUpdate = true
    // The looks recolour the vest; the shirt stays white linen.
    ;(this.vest as MeshToonMaterial).color.set(shirt ?? VEST_RED)
  }

  /** The wolf material whose rim strength the pasture pulses. */
  wolfRimMaterials(): Material[] {
    return [...this.wolfMaterials.values()]
  }

  wolf(): ModelCanine {
    return new ModelCanine(this.models.wolf, this.wolfMaterials, { length: 1.75, walkSpeed: 1.5, runSpeed: 5.5, runFrom: 7 })
  }

  dog(): ModelCanine {
    return new ModelCanine(this.models.dog, this.dogMaterials, { length: 1.1, walkSpeed: 1.4, runSpeed: 5, runFrom: 4.5 })
  }

  shepherd(): ModelShepherd {
    return new ModelShepherd(this.models.shepherd, this.shepherdMaterials, { hat: this.hat, crook: this.crook, vest: this.vest })
  }

  /** The translucent ghost that previews where he will stand. */
  ghost(material: Material): ModelShepherd {
    return new ModelShepherd(this.models.shepherd, material, { hat: material, crook: material, vest: material })
  }
}
