import { BoxGeometry, ConeGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Object3D, Quaternion, SphereGeometry, Vector3, type Material } from 'three'
import { BRIDGE_WIDTH, BRIDGES, HOME_MEADOW_RADIUS, PEN, VALLEY_LENGTH, VALLEY_WIDTH } from '../logic/config.ts'
import type { Buildings } from '../logic/salas.ts'
import { streamAt, type Valley } from '../logic/valley.ts'
import { bridgeGeometry, postGeometry, railGeometry } from './models.ts'

/**
 * v1 salaš buildings in the valley (they stand by the pen and grow with their tier), and the level props: the
 * neighbour's cabbage field with its fence and scarecrow, the herb bunches, the shortcut bridge. Built from a
 * few primitives in the game's warm wood palette; each building is one small group.
 */

const W = VALLEY_WIDTH
const L = VALLEY_LENGTH
const at = (x: number, y: number, h = 0) => new Vector3(x - W / 2, h, y - L / 2)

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

/** A gabled roof over a w × d footprint at height y. */
function roof(parent: Object3D, w: number, d: number, y: number, colour: string, x = 0, z = 0): Mesh {
  const r = new Mesh(new ConeGeometry(Math.hypot(w, d) / 2 + 0.3, 1.8, 4, 1), mat(colour))
  r.rotation.y = Math.PI / 4
  r.scale.set(w / Math.hypot(w, d) * 1.5, 1, d / Math.hypot(w, d) * 1.5)
  r.position.set(x, y + 0.9, z)
  parent.add(r)
  return r
}

function hut(parent: Object3D, w: number, d: number, h: number, wall: string, top: string): void {
  box(parent, w, h, d, wall, 0, 0, 0)
  roof(parent, w, d, h, top)
  // A dark door on the front (towards +z, the camera side).
  box(parent, 1, 1.6, 0.1, '#4a2f1f', 0, 0, d / 2 + 0.02)
}

/** A folk ribbon flag on a pole: tier 2 and 3 buildings fly one. */
function flag(parent: Object3D, x: number, z: number, h: number, colour = '#c8442f'): void {
  box(parent, 0.14, h, 0.14, '#5e3b1c', x, 0, z)
  const f = box(parent, 1.2, 0.6, 0.05, colour, x + 0.65, h - 0.8, z)
  f.rotation.y = 0.2
}

/** Where each building stands: round the pen, the hut is at PEN.x1 + 8. */
const SPOTS = {
  shed: { x: PEN.x0 - 9, y: PEN.y0 + 7 },
  dairy: { x: PEN.x1 + 20, y: PEN.y0 + 3 },
  kennel: { x: PEN.x0 - 3, y: PEN.y0 - 5 },
  pens: { x: PEN.x0 - 13, y: PEN.y1 + 1 },
} as const

export function buildSalas(b: Buildings): Group {
  const group = new Group()
  group.name = 'salas'
  // Shearing shed: an open wool shed with bales; bigger with every tier.
  if (b.shed > 0) {
    const g = new Group()
    g.position.copy(at(SPOTS.shed.x, SPOTS.shed.y))
    g.scale.setScalar(0.85 + b.shed * 0.18)
    hut(g, 5, 4, 2.6, '#c88b4f', '#6e4a2a')
    for (let k = 0; k < 1 + b.shed * 2; k++) {
      const bale = new Mesh(new SphereGeometry(0.55, 10, 8), mat('#fbf7ee'))
      bale.position.set(-2.6 + (k % 3) * 1.1, 0.5 + Math.floor(k / 3) * 0.8, 2.7)
      g.add(bale)
    }
    if (b.shed >= 2) flag(g, 2.8, -1.5, 4.6)
    if (b.shed >= 3) {
      const annex = new Group()
      annex.position.set(-4.2, 0, 0)
      hut(annex, 3, 3.6, 2, '#b07a44', '#5e3b1c')
      g.add(annex)
    }
    group.add(g)
  }
  // Dairy: a white-washed hut with cheese wheels drying on a rack; a second hut and a flag with the tiers.
  if (b.dairy > 0) {
    const g = new Group()
    g.position.copy(at(SPOTS.dairy.x, SPOTS.dairy.y))
    g.scale.setScalar(0.85 + b.dairy * 0.15)
    hut(g, 4.6, 4, 2.6, '#f1e8d4', '#6e4a2a')
    for (let k = 0; k < 2 + b.dairy * 2; k++) {
      const wheel = new Mesh(new CylinderGeometry(0.45, 0.45, 0.3, 14), mat('#f6c94a'))
      wheel.position.set(-1.8 + (k % 4) * 1.2, 0.2 + Math.floor(k / 4) * 0.35, 2.8)
      g.add(wheel)
    }
    if (b.dairy >= 2) flag(g, -2.8, -1.4, 4.4, '#f2b62c')
    if (b.dairy >= 3) {
      const annex = new Group()
      annex.position.set(4.4, 0, 0.4)
      hut(annex, 3.2, 3.2, 2.2, '#f1e8d4', '#5e3b1c')
      g.add(annex)
    }
    group.add(g)
  }
  // Dog kennel by the gate: one dog house per dog.
  if (b.kennel > 0) {
    const g = new Group()
    g.position.copy(at(SPOTS.kennel.x, SPOTS.kennel.y))
    const houses = b.kennel >= 3 ? 3 : 2
    for (let k = 0; k < houses; k++) {
      const h = new Group()
      h.position.set(-k * 2.4, 0, 0)
      box(h, 1.6, 1.1, 1.6, '#9a6a3d', 0, 0, 0)
      roof(h, 1.7, 1.7, 1.1, '#c8442f')
      box(h, 0.6, 0.7, 0.05, '#2a1f18', 0, 0, 0.82)
      g.add(h)
    }
    if (b.kennel >= 2) flag(g, 1.4, 0, 3)
    group.add(g)
  }
  // Pens: extra paddocks behind the pen, one per tier, with a few lambs' straw bales.
  for (let k = 0; k < b.pens; k++) {
    const g = new Group()
    const x0 = SPOTS.pens.x - k * 10
    g.position.copy(at(x0, SPOTS.pens.y))
    const w = 9
    const d = 6
    const posts = new InstancedMesh(postGeometry(), mat('#9a6a3d') as Material, 12)
    const m = new Matrix4()
    let i = 0
    for (let s = 0; s <= 3; s++) {
      for (const [px, pz] of [[-w / 2 + (s * w) / 3, -d / 2], [-w / 2 + (s * w) / 3, d / 2]] as const) if (i < 12) posts.setMatrixAt(i++, m.makeTranslation(px, 0.6, pz))
    }
    for (const pz of [-d / 2 + 2, d / 2 - 2]) for (const px of [-w / 2, w / 2]) if (i < 12) posts.setMatrixAt(i++, m.makeTranslation(px, 0.6, pz))
    posts.count = i
    g.add(posts)
    const rails = new InstancedMesh(railGeometry(), mat('#b07a44') as Material, 8)
    const q = new Quaternion()
    let r = 0
    for (const h of [0.5, 1]) {
      rails.setMatrixAt(r++, m.compose(new Vector3(0, h, -d / 2), q.identity(), new Vector3(w, 1, 1)))
      rails.setMatrixAt(r++, m.compose(new Vector3(0, h, d / 2), q.identity(), new Vector3(w, 1, 1)))
      rails.setMatrixAt(r++, m.compose(new Vector3(-w / 2, h, 0), q.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2), new Vector3(d, 1, 1)))
      rails.setMatrixAt(r++, m.compose(new Vector3(w / 2, h, 0), q.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2), new Vector3(d, 1, 1)))
    }
    rails.count = r
    g.add(rails)
    box(g, 1.4, 0.7, 0.9, '#e8c56a', -2, 0, 1)
    box(g, 1.4, 0.7, 0.9, '#e8c56a', 2.2, 0, -1)
    group.add(g)
  }
  // Fences: tier 2 and 3 ring the home meadow with a low fence (wolves keep out of it); tier 3 reaches farther.
  if (b.fences >= 2) {
    const radius = b.fences >= 3 ? HOME_MEADOW_RADIUS * 1.5 : HOME_MEADOW_RADIUS
    const gx = (PEN.x0 + PEN.x1) / 2
    const n = Math.round(radius * 1.6)
    const posts = new InstancedMesh(postGeometry(), mat('#8a5a33') as Material, n + 1)
    const m = new Matrix4()
    let k = 0
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (i / n) * Math.PI
      // Gaps where the flock walks through (straight up from the gate, and towards both sides).
      if (Math.abs(Math.sin(a * 3)) < 0.18) continue
      const x = gx + Math.cos(a) * radius
      const y = PEN.y0 + Math.sin(a) * radius * 0.75
      if (y > PEN.y0 + 2) continue
      posts.setMatrixAt(k++, m.compose(at(x, y, 0.45), new Quaternion(), new Vector3(1, 0.75, 1)))
    }
    posts.count = k
    group.add(posts)
  }
  return group
}

/** The salaš spot for a building, for the purchase sparkle. */
export function salasSpot(id: keyof Buildings): Vector3 {
  if (id === 'bridge') return at(102, streamAt(102), 1)
  if (id === 'fences') return at((PEN.x0 + PEN.x1) / 2, PEN.y0 - HOME_MEADOW_RADIUS * 0.7, 1)
  const s = SPOTS[id]
  return at(s.x, s.y, 3)
}

export interface LevelProps {
  group: Group
  /** Herb bunches, one per valley.herbs entry (hidden once picked). */
  herbs: Object3D[]
}

/** The cabbage field, the herb bunches and any bridge the backdrop does not draw (the shortcut). */
export function buildLevelProps(valley: Valley, toon: Material): LevelProps {
  const group = new Group()
  const c = valley.cabbage
  if (c) {
    // Rows of cabbage heads, a low wattle fence round the field and a scarecrow in a red shirt.
    const heads: Matrix4[] = []
    for (let y = c.y0 + 1.2; y < c.y1 - 0.6; y += 1.7) for (let x = c.x0 + 1; x < c.x1 - 0.6; x += 1.5) heads.push(new Matrix4().compose(at(x + ((y * 7) % 0.6), y, 0.35), new Quaternion(), new Vector3(1, 0.8, 1)))
    const cabbage = new InstancedMesh(new SphereGeometry(0.55, 10, 8), mat('#7fc25a'), heads.length)
    heads.forEach((m, i) => cabbage.setMatrixAt(i, m))
    const leaves = new InstancedMesh(new SphereGeometry(0.75, 8, 5, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.4), mat('#4f9a3c'), heads.length)
    heads.forEach((m, i) => leaves.setMatrixAt(i, m))
    group.add(cabbage, leaves)
    const edges: [number, number, number, number][] = [
      [c.x0, c.y0, c.x1, c.y0],
      [c.x0, c.y1, c.x1, c.y1],
      [c.x0, c.y0, c.x0, c.y1],
      [c.x1, c.y0, c.x1, c.y1],
    ]
    const posts: Matrix4[] = []
    const rails: Matrix4[] = []
    const q = new Quaternion()
    for (const [x0, y0, x1, y1] of edges) {
      const len = Math.hypot(x1 - x0, y1 - y0)
      const n = Math.max(1, Math.round(len / 2.5))
      for (let i = 0; i <= n; i++) posts.push(new Matrix4().compose(at(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, 0.35), q.identity(), new Vector3(0.8, 0.6, 0.8)))
      rails.push(new Matrix4().compose(at((x0 + x1) / 2, (y0 + y1) / 2, 0.45), q.setFromAxisAngle(new Vector3(0, 1, 0), -Math.atan2(y1 - y0, x1 - x0)), new Vector3(len, 1, 1)))
    }
    const postMesh = new InstancedMesh(postGeometry(), mat('#7a5634'), posts.length)
    posts.forEach((m, i) => postMesh.setMatrixAt(i, m))
    const railMesh = new InstancedMesh(railGeometry(), mat('#9a7448'), rails.length)
    rails.forEach((m, i) => railMesh.setMatrixAt(i, m))
    group.add(postMesh, railMesh)
    const crow = new Group()
    crow.position.copy(at((c.x0 + c.x1) / 2 + 3, (c.y0 + c.y1) / 2))
    box(crow, 0.18, 3.2, 0.18, '#5e3b1c', 0, 0, 0)
    box(crow, 2.6, 0.16, 0.16, '#5e3b1c', 0, 2.3, 0)
    box(crow, 1.1, 1.1, 0.5, '#c8442f', 0, 1.6, 0)
    const head = new Mesh(new SphereGeometry(0.38, 10, 8), mat('#e8c56a'))
    head.position.set(0, 3.0, 0)
    const brim = new Mesh(new CylinderGeometry(0.75, 0.75, 0.08, 14), mat('#c9a14a'))
    brim.position.set(0, 3.3, 0)
    crow.add(head, brim)
    group.add(crow)
  }
  // Herb bunches: purple-flowered tufts, easy to tell from the meadow's own flowers.
  const herbs: Object3D[] = valley.herbs.map((h) => {
    const g = new Group()
    g.position.copy(at(h.x, h.y))
    const stalk = new Mesh(new ConeGeometry(0.45, 1.0, 6), mat('#4f9a3c'))
    stalk.position.y = 0.5
    g.add(stalk)
    for (let k = 0; k < 4; k++) {
      const bloom = new Mesh(new SphereGeometry(0.26, 8, 6), mat(k % 2 ? '#b07ad9' : '#9a5fd0'))
      bloom.position.set(Math.cos(k * 1.6) * 0.35, 1.0 + (k % 2) * 0.2, Math.sin(k * 1.6) * 0.35)
      g.add(bloom)
    }
    g.scale.setScalar(1.6)
    group.add(g)
    return g
  })
  // Bridges the backdrop does not draw (the shortcut bridge from the salaš).
  for (const b of valley.bridges) {
    if (BRIDGES.some((x) => Math.abs(x - b.x) < 1)) continue
    const bridge = new Mesh(bridgeGeometry(), toon)
    const slope = Math.atan2(streamAt(b.x + 1) - streamAt(b.x - 1), 2)
    bridge.position.copy(at(b.x, streamAt(b.x)))
    bridge.rotation.y = Math.PI / 2 - slope
    bridge.scale.set(1, 1, BRIDGE_WIDTH / 2.2)
    group.add(bridge)
  }
  return { group, herbs }
}
