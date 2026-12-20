// Simplifies Poly Haven's boulder_01 (CC0, 66 k triangles) to a game rock of about 600 triangles with its UVs,
// centred, standing on y = 0 and about 2 m across, and writes it as a tiny binary the pasture loads:
// public/art/boulder.bin = u32 vertex count, u32 index count, then float32 [x y z nx ny nz u v] per vertex,
// then u16 indices. Usage: node tools/boulder.ts   (ART_PH like tools/assets.py)
import { readFileSync, writeFileSync } from 'node:fs'
import { MeshoptSimplifier } from 'meshoptimizer'

const dir = `${process.env.ART_PH ?? '/home/claude/assets-polyhaven'}/models/boulder_01`
const gltf = JSON.parse(readFileSync(`${dir}/boulder_01_2k.gltf`, 'utf8'))
const bin = readFileSync(`${dir}/boulder_01.bin`)
const view = (accessor: number) => {
  const a = gltf.accessors[accessor]
  const v = gltf.bufferViews[a.bufferView]
  const start = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type as 'SCALAR'] * a.count
  const buffer = bin.buffer.slice(start, start + size * 4)
  return a.componentType === 5125 ? new Uint32Array(buffer) : new Float32Array(buffer)
}
const prim = gltf.meshes[0].primitives[0]
const pos = view(prim.attributes.POSITION) as Float32Array
const nor = view(prim.attributes.NORMAL) as Float32Array
const uv = view(prim.attributes.TEXCOORD_0) as Float32Array
const index = view(prim.indices) as Uint32Array

await MeshoptSimplifier.ready
const count = pos.length / 3
const attrs = new Float32Array(count * 5)
for (let i = 0; i < count; i++) attrs.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5)
const [simple] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attrs, 5, [0.5, 0.5, 0.5, 1, 1], null, 1800, 0.2, ['Permissive'])
// Keep only the vertices still in use, in first-use order.
const remap = new Map<number, number>()
const used: number[] = []
const out = new Uint16Array(simple.length)
simple.forEach((v, i) => {
  if (!remap.has(v)) {
    remap.set(v, used.length)
    used.push(v)
  }
  out[i] = remap.get(v)!
})
// Centre on x/z, stand on y = 0, scale to about 2 m across.
let minX = Infinity, maxX = -Infinity, minY = Infinity, minZ = Infinity, maxZ = -Infinity
for (const v of used) {
  minX = Math.min(minX, pos[v * 3])
  maxX = Math.max(maxX, pos[v * 3])
  minY = Math.min(minY, pos[v * 3 + 1])
  minZ = Math.min(minZ, pos[v * 3 + 2])
  maxZ = Math.max(maxZ, pos[v * 3 + 2])
}
const k = 2 / Math.max(maxX - minX, maxZ - minZ)
const cx = (minX + maxX) / 2
const cz = (minZ + maxZ) / 2
const vertices = new Float32Array(used.length * 8)
used.forEach((v, i) => vertices.set([(pos[v * 3] - cx) * k, (pos[v * 3 + 1] - minY) * k, (pos[v * 3 + 2] - cz) * k, nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2], uv[v * 2], uv[v * 2 + 1]], i * 8))
const header = new Uint32Array([used.length, out.length])
const file = Buffer.concat([Buffer.from(header.buffer), Buffer.from(vertices.buffer), Buffer.from(out.buffer)])
writeFileSync(new URL('../public/art/boulder.bin', import.meta.url), file)
console.log(`boulder: ${count} → ${used.length} vertices, ${index.length / 3} → ${out.length / 3} triangles, ${(file.length / 1024).toFixed(1)} kB`)
