import {
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three'
import { VALLEY_LENGTH, VALLEY_WIDTH } from '../logic/config.ts'
import { DAIRY_HUT, PADDOCK, PADDOCK_2, SHEAR_SPOT, STALL, TOWER_REACH, TOWER_SPOTS, WHEEL_HUT, guide, offerVisible, ready, type IdleEvent, type IdleState, type ItemKind } from '../logic/idle.ts'
import { SHEPHERD_SCALE } from './scale.ts'

/**
 * The salaš props (arcade idle, Dec 2026): the open spinning hut and the dairy, the stall with its awning, the
 * pads, the goods (fleece bales, red yarn balls, milk cans, cheese wheels) carried on the shepherd's back and
 * piled at the pads, flying between them, the coins on the counter, the rings to buy things, the villagers, the
 * helper and the guide arrow. Low-poly Lambert in the salaš palette, like salas3d.ts; added to the pasture's scene.
 */

const W = VALLEY_WIDTH
const L = VALLEY_LENGTH
const v3 = (x: number, y: number, h = 0) => new Vector3(x - W / 2, h, y - L / 2)

const mats = new Map<string, MeshLambertMaterial>()
function mat(colour: string): MeshLambertMaterial {
  let m = mats.get(colour)
  if (!m) {
    m = new MeshLambertMaterial({ color: colour })
    mats.set(colour, m)
  }
  return m
}

function box(parent: Object3D, w: number, h: number, d: number, colour: string, x: number, y: number, z: number): Mesh {
  const m = new Mesh(new BoxGeometry(w, h, d), mat(colour))
  m.position.set(x, y + h / 2, z)
  parent.add(m)
  return m
}

/** Item looks: size (m), lift of its centre, and the geometry. */
const ITEM: Record<ItemKind, { geo: BufferGeometry; colour: string; h: number }> = {
  // A tied fleece bale, wider than tall, so a stack reads as a stack, not a pole.
  wool: { geo: new BoxGeometry(1.15, 0.5, 0.85), colour: '#fbf6ea', h: 0.52 },
  yarn: { geo: new SphereGeometry(0.36, 12, 9), colour: '#c9482f', h: 0.62 },
  milk: { geo: new CylinderGeometry(0.3, 0.34, 0.7, 12), colour: '#eef2f4', h: 0.72 },
  cheese: { geo: new CylinderGeometry(0.52, 0.52, 0.32, 16), colour: '#f2c246', h: 0.34 },
}
const KINDS: ItemKind[] = ['wool', 'yarn', 'milk', 'cheese']
const MAX_ITEMS = 160

interface Flight {
  kind: ItemKind
  from: Vector3
  to: Vector3
  t: number
}

const SHIRTS = ['#3c6fb0', '#c8442f', '#3f7a2d', '#d08a2a', '#7b4ea0', '#2f8f8a']
const HATS = ['#3a3634', '#e6c46e', '#6e4a2a', '#c8442f', '#2a2420', '#f1e8d4']

interface Figure {
  root: Group
  legs: Mesh[]
  phase: number
  last: Vector3
}

export class IdleProps {
  readonly group = new Group()
  private readonly items: Record<ItemKind, InstancedMesh>
  private readonly coins: InstancedMesh
  private readonly wheel: Group
  private readonly dairy: Group
  private readonly pads: Mesh[] = []
  private readonly rings = new Map<string, { base: Mesh; fill: Mesh }>()
  private readonly flights: Flight[] = []
  private readonly customers = new Map<number, Figure>()
  private helper: Figure | null = null
  private readonly arrow: Mesh
  private readonly fullMarks: InstancedMesh
  private wheelSpin = 0
  private stall: Group
  private readonly fenceGroup = new Group()
  private fenceKey = ''
  private readonly towers: Group[] = []
  private readonly flares: { mesh: Mesh; from: Vector3; to: Vector3; t: number }[] = []
  private readonly flareGeo = new SphereGeometry(0.35, 8, 6)
  private readonly flareMat = new MeshBasicMaterial({ color: '#ffb347' })

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    this.group.name = 'idle-props'
    this.items = {} as Record<ItemKind, InstancedMesh>
    for (const k of KINDS) {
      const mesh = new InstancedMesh(ITEM[k].geo, mat(ITEM[k].colour), MAX_ITEMS)
      mesh.count = 0
      mesh.frustumCulled = false
      this.items[k] = mesh
      this.group.add(mesh)
    }
    this.coins = new InstancedMesh(new CylinderGeometry(0.3, 0.3, 0.09, 14), mat('#f2b62c'), 60)
    this.coins.count = 0
    this.coins.frustumCulled = false
    this.group.add(this.coins)
    this.wheel = this.buildWheelHut()
    this.dairy = this.buildDairy()
    this.stall = this.buildStall()
    this.group.add(this.wheel, this.dairy, this.stall, this.fenceGroup)
    for (const at of TOWER_SPOTS) {
      const t = this.buildTower()
      t.position.copy(v3(at.x, at.y))
      t.visible = false
      this.towers.push(t)
      this.group.add(t)
    }
    // The guide arrow: an orange cone pointing down, bobbing over the next thing to do.
    this.arrow = new Mesh(new ConeGeometry(0.7, 1.6, 4), new MeshBasicMaterial({ color: '#f08a1c' }))
    this.arrow.rotation.x = Math.PI
    this.group.add(this.arrow)
    // A small white tuft that bobs over a sheep ready to shear (or milk).
    this.fullMarks = new InstancedMesh(new SphereGeometry(0.28, 8, 6), new MeshBasicMaterial({ color: '#ffffff' }), 48)
    this.fullMarks.count = 0
    this.fullMarks.frustumCulled = false
    this.group.add(this.fullMarks)
    scene.add(this.group)
  }

  dispose(): void {
    this.scene.remove(this.group)
  }

  private buildWheelHut(): Group {
    const g = new Group()
    const cx = (WHEEL_HUT.x0 + WHEEL_HUT.x1) / 2
    const cy = (WHEEL_HUT.y0 + WHEEL_HUT.y1) / 2
    g.position.copy(v3(cx, cy))
    // An open shed: four posts, a shingle roof, bales along the back, the big wheel facing the meadow.
    for (const [px, pz] of [[-3.2, -3.2], [3.2, -3.2], [-3.2, 3.2], [3.2, 3.2]]) box(g, 0.35, 3, 0.35, '#7a4f2c', px, 0, pz)
    const roof = new Mesh(new ConeGeometry(5.6, 2.2, 4), mat('#8a5a33'))
    roof.rotation.y = Math.PI / 4
    roof.position.set(0, 4.1, 0)
    g.add(roof)
    box(g, 7, 0.25, 7, '#b07a44', 0, 0, 0)
    for (let k = 0; k < 4; k++) {
      const bale = new Mesh(new SphereGeometry(0.7, 10, 8), mat('#fbf7ee'))
      bale.position.set(-2.5, 0.75, -2 + k * 1.3)
      g.add(bale)
    }
    const wheel = new Group()
    wheel.name = 'spin'
    const rim = new Mesh(new TorusGeometry(1.25, 0.1, 8, 28), mat('#6e4a2a'))
    wheel.add(rim)
    for (let k = 0; k < 6; k++) {
      const spoke = new Mesh(new BoxGeometry(0.08, 2.4, 0.08), mat('#8a5a33'))
      spoke.rotation.z = (k * Math.PI) / 6
      wheel.add(spoke)
    }
    wheel.position.set(1.2, 1.9, 0)
    wheel.rotation.y = Math.PI / 2
    g.add(wheel)
    box(g, 0.5, 1, 1.6, '#7a4f2c', 1.2, 0.25, 0)
    return g
  }

  private buildDairy(): Group {
    const g = new Group()
    const cx = (DAIRY_HUT.x0 + DAIRY_HUT.x1) / 2
    const cy = (DAIRY_HUT.y0 + DAIRY_HUT.y1) / 2
    g.position.copy(v3(cx, cy))
    box(g, 6.4, 2.8, 6.4, '#f1e8d4', 0, 0, 0)
    const roof = new Mesh(new ConeGeometry(5.4, 2.3, 4), mat('#6e4a2a'))
    roof.rotation.y = Math.PI / 4
    roof.position.set(0, 3.95, 0)
    g.add(roof)
    // The door and a rack of cheese wheels on the meadow side (west), a press beside them.
    box(g, 0.1, 1.8, 1.1, '#4a2f1f', -3.25, 0, 0)
    for (let k = 0; k < 6; k++) {
      const wheel = new Mesh(new CylinderGeometry(0.42, 0.42, 0.3, 14), mat('#f6c94a'))
      wheel.position.set(-3.6, 0.3 + Math.floor(k / 3) * 0.4, -2.6 + (k % 3) * 0.85)
      g.add(wheel)
    }
    box(g, 0.9, 1.4, 0.9, '#8a5a33', -3.7, 0, 2.4)
    g.visible = false
    return g
  }

  /** A wooden watchtower with a torch basket on top (it flares at a wolf in reach). */
  private buildTower(): Group {
    const g = new Group()
    for (const [px, pz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
      const leg = box(g, 0.28, 5.6, 0.28, '#7a4f2c', px, 0, pz)
      leg.rotation.z = px * 0.03
    }
    box(g, 2.6, 0.22, 2.6, '#9a6a3d', 0, 4.6, 0)
    for (const [w, d, x, z] of [[2.6, 0.12, 0, -1.25], [2.6, 0.12, 0, 1.25], [0.12, 2.6, -1.25, 0], [0.12, 2.6, 1.25, 0]] as const) box(g, w, 0.7, d, '#8a5a33', x, 4.8, z)
    const roof = new Mesh(new ConeGeometry(2.1, 1.6, 4), mat('#6e4a2a'))
    roof.rotation.y = Math.PI / 4
    roof.position.set(0, 6.9, 0)
    g.add(roof)
    const flame = new Mesh(new ConeGeometry(0.4, 0.9, 8), new MeshBasicMaterial({ color: '#ffb347' }))
    flame.position.set(0, 5.7, 0)
    flame.name = 'flame'
    g.add(flame)
    const reach = new Mesh(new RingGeometry(0.98, 1, 64).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.35, depthWrite: false }))
    reach.name = 'reach'
    reach.position.y = 0.05
    g.add(reach)
    return g
  }

  /** The paddock fence (posts and rails; taller and doubled with its tiers), one gap at the shearing spot. */
  private buildFence(state: IdleState): void {
    this.fenceGroup.clear()
    const pens = state.stations[1].built ? [PADDOCK, PADDOCK_2] : [PADDOCK]
    const r = { x0: pens[0].x0, y0: PADDOCK.y0, x1: pens[pens.length - 1].x1, y1: PADDOCK.y1 }
    const tier = state.fence
    const h = 1 + tier * 0.35
    const colour = tier >= 2 ? '#6e4a2a' : '#9a6a3d'
    const side = (ax: number, ay: number, bx: number, by: number) => {
      const len = Math.hypot(bx - ax, by - ay)
      const n = Math.max(1, Math.round(len / (tier >= 1 ? 1.6 : 2.4)))
      for (let i = 0; i <= n; i++) {
        const x = ax + ((bx - ax) * i) / n
        const y = ay + ((by - ay) * i) / n
        // The shearing gap on the south side.
        if (by === ay && ay === r.y1 && Math.abs(x - SHEAR_SPOT.x) < 1.5) continue
        const post = box(this.fenceGroup, 0.22, h + 0.2, 0.22, colour, 0, 0, 0)
        post.position.copy(v3(x, y, (h + 0.2) / 2))
      }
      const mid = v3((ax + bx) / 2, (ay + by) / 2)
      const ang = Math.atan2(bx - ax, by - ay)
      for (let k = 1; k <= 2 + Math.min(1, tier); k++) {
        const rail = box(this.fenceGroup, 0.1, 0.12, len, colour, 0, 0, 0)
        rail.position.set(mid.x, (h * k) / (3 + Math.min(1, tier)), mid.z)
        rail.rotation.y = ang
      }
    }
    side(r.x0, r.y0, r.x1, r.y0)
    side(r.x0, r.y0, r.x0, r.y1)
    side(r.x1, r.y0, r.x1, r.y1)
    side(r.x0, r.y1, SHEAR_SPOT.x - 1.6, r.y1)
    side(SHEAR_SPOT.x + 1.6, r.y1, r.x1, r.y1)
    // A little shearing bench in the gap.
    const bench = box(this.fenceGroup, 1.6, 0.5, 0.8, '#b07a44', 0, 0, 0)
    bench.position.copy(v3(SHEAR_SPOT.x + 2.4, r.y1 + 1.2, 0.25))
  }

  private buildStall(): Group {
    const g = new Group()
    g.position.copy(v3((STALL.x0 + STALL.x1) / 2, (STALL.y0 + STALL.y1) / 2 - 0.5))
    box(g, 4.8, 1.1, 2.4, '#9a6a3d', 0, 0, 0)
    box(g, 5, 0.12, 2.6, '#c8893f', 0, 1.1, 0)
    for (const px of [-2.3, 2.3]) for (const pz of [-1.1, 1.1]) box(g, 0.16, 3.2, 0.16, '#6e4a2a', px, 0, pz)
    // Folk-striped awning.
    for (let k = 0; k < 6; k++) {
      const stripe = box(g, 0.84, 0.12, 3.2, k % 2 ? '#fbf4e3' : '#c8442f', -2.1 + k * 0.84, 3.15, 0)
      stripe.rotation.x = -0.18
    }
    return g
  }

  /** A puff of goods from one spot to another (a pickup, a drop), half a second in the air. */
  private fly(kind: ItemKind, from: Vector3, to: Vector3): void {
    if (this.flights.length < 40) this.flights.push({ kind, from, to, t: 0 })
  }

  react(state: IdleState, events: IdleEvent[]): void {
    const sh = state.day.shepherd
    const back = () => v3(sh.x, sh.y, 0.95 * SHEPHERD_SCALE + state.carry.length * 0.7)
    for (const e of events) {
      if (e.type === 'shear' || e.type === 'milk') {
        const s = state.day.sheep[e.sheep]
        this.fly(e.type === 'shear' ? 'wool' : 'milk', v3(s.x, s.y, 1.2), back())
      } else if (e.type === 'drop') this.fly(e.kind, back(), v3(e.at.x, e.at.y, 0.5))
      else if (e.type === 'pick') this.fly(e.kind, v3(e.at.x, e.at.y, 0.5), back())
      else if (e.type === 'hit' && e.by === 'tower' && e.tower !== undefined) {
        const t = state.towers[e.tower]
        const w = state.day.wolves[e.wolf]
        if (t && w && this.flares.length < 12) {
          const mesh = new Mesh(this.flareGeo, this.flareMat)
          this.group.add(mesh)
          this.flares.push({ mesh, from: v3(t.at.x, t.at.y, 5.8), to: v3(w.x, w.y, 1), t: 0 })
        }
      }
    }
  }

  update(state: IdleState, now: number, dt: number, reduceMotion: boolean): void {
    const counts: Record<ItemKind, number> = { wool: 0, yarn: 0, milk: 0, cheese: 0 }
    const m = new Matrix4()
    const q = new Quaternion()
    const one = new Vector3(1, 1, 1)
    const put = (kind: ItemKind, p: Vector3, spin = 0) => {
      if (counts[kind] >= MAX_ITEMS) return
      q.setFromAxisAngle(new Vector3(0, 1, 0), spin)
      this.items[kind].setMatrixAt(counts[kind]++, m.compose(p, q, one))
    }
    const sh = state.day.shepherd
    // On his back: a column that sways a little as he walks.
    const speed = Math.hypot(sh.vx, sh.vy)
    // On his back, from the shoulders up (the figure is about 1.75 × SHEPHERD_SCALE tall).
    const bx = sh.x - Math.cos(sh.heading) * 0.32 * SHEPHERD_SCALE
    const by = sh.y - Math.sin(sh.heading) * 0.32 * SHEPHERD_SCALE
    let h = 0.95 * SHEPHERD_SCALE
    state.carry.forEach((kind, i) => {
      const sway = reduceMotion ? 0 : Math.sin(now * 7 + i * 0.5) * Math.min(0.12, speed * 0.02) * i * 0.4
      put(kind, v3(bx + sway * Math.sin(sh.heading), by - sway * Math.cos(sh.heading), h + ITEM[kind].h / 2), sh.heading)
      h += ITEM[kind].h
    })
    // Piles at the pads: three to a row.
    const pile = (kind: ItemKind, n: number, x: number, y: number) => {
      for (let i = 0; i < Math.min(n, 18); i++) {
        const layer = Math.floor(i / 6)
        const k = i % 6
        put(kind, v3(x - 0.9 + (k % 3) * 0.9, y - 0.45 + Math.floor(k / 3) * 0.9, 0.15 + layer * ITEM[kind].h + ITEM[kind].h / 2))
      }
    }
    for (const st of state.stations) {
      if (!st.built) continue
      pile(st.from, st.queue, st.input.x, st.input.y)
      pile(st.to, st.ready, st.output.x, st.output.y)
    }
    // The counter: the goods for sale.
    const stall = state.stall
    for (let i = 0; i < Math.min(12, stall.stock.yarn); i++) put('yarn', v3(98.2 + (i % 6) * 0.7, 246.9 + Math.floor(i / 6) * 0.7, 1.55))
    for (let i = 0; i < Math.min(8, stall.stock.cheese); i++) put('cheese', v3(98.4 + (i % 4) * 1, 248.3, 1.4 + Math.floor(i / 4) * 0.36))
    // The helper carries its load on its back too.
    if (state.helper) state.helper.carry.forEach((kind, i) => put(kind, v3(state.helper!.x, state.helper!.y, 2.4 + i * ITEM[kind].h), state.helper!.heading))
    // Goods in the air.
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]
      f.t += dt / 0.35
      if (f.t >= 1) {
        this.flights.splice(i, 1)
        continue
      }
      const p = f.from.clone().lerp(f.to, f.t)
      p.y += Math.sin(f.t * Math.PI) * 2.2
      put(f.kind, p, f.t * 6)
    }
    for (const k of KINDS) {
      this.items[k].count = counts[k]
      this.items[k].instanceMatrix.needsUpdate = true
    }
    // Coins on the counter: little stacks by the cash pad.
    const stacks = Math.min(60, Math.ceil(stall.coins / 4))
    for (let i = 0; i < stacks; i++) {
      const col = i % 6
      const layer = Math.floor(i / 6)
      this.coins.setMatrixAt(i, m.compose(v3(stall.cash.x - 0.6 + (col % 3) * 0.6, stall.cash.y - 0.3 + Math.floor(col / 3) * 0.6, 0.1 + layer * 0.1), q.identity(), one))
    }
    this.coins.count = stacks
    this.coins.instanceMatrix.needsUpdate = true

    // The wheel turns while it spins; the dairy stands once bought.
    const spinning = state.stations[0].queue > 0 && state.stations[0].ready < 12
    this.wheelSpin += spinning && !reduceMotion ? dt * 6 : 0
    const spin = this.wheel.getObjectByName('spin')
    if (spin) spin.rotation.x = this.wheelSpin
    this.dairy.visible = state.stations[1].built
    this.stall.scale.setScalar(1 + state.stall.level * 0.14)

    const key = `${state.fence}:${state.stations[1].built}`
    if (key !== this.fenceKey) {
      this.fenceKey = key
      this.buildFence(state)
    }
    TOWER_SPOTS.forEach((at, i) => {
      const t = state.towers.find((x) => x.at === at)
      const g = this.towers[i]
      g.visible = !!t
      if (!t) return
      g.scale.setScalar(t.level >= 2 ? 1.15 : 1)
      const flame = g.getObjectByName('flame')
      if (flame) flame.scale.setScalar(1 + (reduceMotion ? 0 : Math.sin(now * 13 + i) * 0.15) + (t.cooldown > 0.6 ? 0.5 : 0))
      const reach = g.getObjectByName('reach')
      if (reach) {
        const r = TOWER_REACH[t.level] / g.scale.x
        reach.scale.set(r, 1, r)
        reach.visible = state.wave.active
      }
    })
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i]
      f.t += dt / 0.3
      if (f.t >= 1) {
        this.group.remove(f.mesh)
        this.flares.splice(i, 1)
        continue
      }
      f.mesh.position.copy(f.from).lerp(f.to, f.t)
      f.mesh.position.y += Math.sin(f.t * Math.PI) * 1.5
    }
    this.updatePads(state, now, reduceMotion)
    this.updateRings(state, now, reduceMotion)
    this.updateFigures(state, dt)
    this.updateMarks(state, now, reduceMotion)
  }

  private pad(colour: string): Mesh {
    const p = new Mesh(new CircleGeometry(1.9, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.55, depthWrite: false }))
    const edge = new Mesh(new RingGeometry(1.75, 2, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#fbf4e3', transparent: true, opacity: 0.9, depthWrite: false }))
    edge.position.y = 0.01
    p.add(edge)
    this.group.add(p)
    this.pads.push(p)
    return p
  }

  private updatePads(state: IdleState, now: number, reduceMotion: boolean): void {
    if (!this.pads.length) {
      for (const st of state.stations) {
        this.pad(st.from === 'wool' ? '#e8dcc0' : '#a9cde8').userData.at = st.input
        this.pad(st.to === 'yarn' ? '#d8735f' : '#f2c246').userData.at = st.output
      }
      this.pad('#7fbf5f').userData.at = state.stall.drop
      this.pad('#f2b62c').userData.at = state.stall.cash
      this.pad('#f6f1e4').userData.at = SHEAR_SPOT
    }
    const sh = state.day.shepherd
    this.pads.forEach((p, i) => {
      const at = p.userData.at as { x: number; y: number }
      const station = state.stations[Math.floor(i / 2)]
      p.visible = i >= 4 || (station?.built ?? true)
      p.position.copy(v3(at.x, at.y, 0.06))
      const near = Math.hypot(sh.x - at.x, sh.y - at.y) < 2.6
      const pulse = reduceMotion ? 0 : Math.sin(now * 5) * 0.04
      p.scale.setScalar(near ? 1.12 : 1 + pulse)
    })
  }

  private updateRings(state: IdleState, now: number, reduceMotion: boolean): void {
    for (const o of state.offers) {
      let r = this.rings.get(o.id)
      if (!r) {
        const base = new Mesh(new RingGeometry(1.7, 2.2, 36).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#f2b62c', transparent: true, opacity: 0.95, depthWrite: false }))
        const inner = new Mesh(new CircleGeometry(1.7, 36).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#fbf4e3', transparent: true, opacity: 0.35, depthWrite: false }))
        base.add(inner)
        const fill = new Mesh(new CircleGeometry(1.7, 36).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#f2b62c', transparent: true, opacity: 0.8, depthWrite: false }))
        fill.position.y = 0.02
        base.add(fill)
        this.group.add(base)
        r = { base, fill }
        this.rings.set(o.id, r)
      }
      const visible = offerVisible(state, o)
      r.base.visible = visible
      if (!visible) continue
      const price = o.prices[o.level]
      const done = Math.min(1, o.paid / price)
      const afford = state.coins + o.paid >= price
      r.base.position.copy(v3(o.at.x, o.at.y, 0.07))
      r.fill.scale.setScalar(Math.max(0.001, done))
      const pulse = afford && !reduceMotion ? 1 + Math.sin(now * 6) * 0.05 : 1
      r.base.scale.setScalar(pulse)
      ;(r.base.material as MeshBasicMaterial).color.set(afford ? '#f2b62c' : '#c9bfa8')
    }
    // The guide arrow over the next thing to do.
    const target = guideTarget(state)
    this.arrow.visible = !!target
    if (target) this.arrow.position.copy(v3(target.x, target.y, 4.2 + (reduceMotion ? 0 : Math.sin(now * 4) * 0.4)))
    this.arrow.rotation.y = now * 1.5
  }

  private figure(shirt: string, hat: string): Figure {
    const root = new Group()
    const body = new Mesh(new CylinderGeometry(0.42, 0.55, 1.5, 10), mat(shirt))
    body.position.y = 1.55
    const head = new Mesh(new SphereGeometry(0.38, 12, 10), mat('#f0c9a0'))
    head.position.y = 2.65
    const brim = new Mesh(new CylinderGeometry(0.62, 0.62, 0.08, 14), mat(hat))
    brim.position.y = 2.95
    const crown = new Mesh(new CylinderGeometry(0.32, 0.36, 0.38, 12), mat(hat))
    crown.position.y = 3.15
    const legs: Mesh[] = []
    for (const lx of [-0.2, 0.2]) {
      const leg = new Mesh(new BoxGeometry(0.22, 0.85, 0.22), mat('#3a3026'))
      leg.geometry.translate(0, -0.42, 0)
      leg.position.set(lx, 0.85, 0)
      root.add(leg)
      legs.push(leg)
    }
    root.add(body, head, brim, crown)
    root.scale.setScalar(1.25)
    this.group.add(root)
    return { root, legs, phase: 0, last: new Vector3() }
  }

  private walk(f: Figure, x: number, y: number, heading: number, dt: number): void {
    const p = v3(x, y)
    const moved = p.distanceTo(f.last) / Math.max(dt, 1e-4)
    f.last.copy(p)
    f.root.position.copy(p)
    f.root.rotation.y = -heading + Math.PI / 2
    f.phase += dt * moved * 2.2
    const a = Math.min(0.6, moved * 0.2) * Math.sin(f.phase)
    f.legs[0].rotation.x = a
    f.legs[1].rotation.x = -a
  }

  private updateFigures(state: IdleState, dt: number): void {
    const seen = new Set<number>()
    for (const c of state.customers) {
      seen.add(c.id)
      let f = this.customers.get(c.id)
      if (!f) {
        f = this.figure(SHIRTS[c.look % SHIRTS.length], HATS[(c.look * 5) % HATS.length])
        this.customers.set(c.id, f)
      }
      this.walk(f, c.x, c.y, c.heading, dt)
    }
    for (const [id, f] of this.customers) {
      if (seen.has(id)) continue
      this.group.remove(f.root)
      this.customers.delete(id)
    }
    if (state.helper) {
      if (!this.helper) this.helper = this.figure('#fbf4e3', '#2a2420')
      this.walk(this.helper, state.helper.x, state.helper.y, state.helper.heading, dt)
    }
  }

  private updateMarks(state: IdleState, now: number, reduceMotion: boolean): void {
    const m = new Matrix4()
    const q = new Quaternion()
    let n = 0
    for (const s of state.day.sheep) {
      if (n >= 48 || !ready(state, s)) continue
      const bob = reduceMotion ? 0 : Math.sin(now * 5 + s.id) * 0.18
      m.compose(v3(s.x, s.y, 3.1 + bob), q, new Vector3(1, 1, 1))
      this.fullMarks.setMatrixAt(n++, m)
      this.fullMarks.setColorAt(n - 1, new Color(s.wool >= 1 ? '#ffffff' : '#9fd0f5'))
    }
    this.fullMarks.count = n
    this.fullMarks.instanceMatrix.needsUpdate = true
    if (this.fullMarks.instanceColor) this.fullMarks.instanceColor.needsUpdate = true
  }
}

function guideTarget(state: IdleState): { x: number; y: number } | null {
  return guide(state)
}
