import { BufferGeometry, Color, Euler, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Low-poly models built from primitives, each part painted with a vertex colour and merged into one geometry:
 * a whole figure or prop is then one draw call with one Lambert material.
 */
export interface PaintedPart {
  geometry: BufferGeometry
  colour: string
  at?: readonly [number, number, number]
  rotate?: readonly [number, number, number]
  scale?: readonly [number, number, number]
}

export function paintedGeometry(parts: readonly PaintedPart[]): BufferGeometry {
  const pieces = parts.map((part) => {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry
    if (g !== part.geometry) part.geometry.dispose()
    g.deleteAttribute('uv')
    g.applyMatrix4(
      new Matrix4().compose(
        new Vector3(...(part.at ?? [0, 0, 0])),
        new Quaternion().setFromEuler(new Euler(...(part.rotate ?? [0, 0, 0]))),
        new Vector3(...(part.scale ?? [1, 1, 1])),
      ),
    )
    const c = new Color(part.colour)
    const count = g.getAttribute('position').count
    const data = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3)
    g.setAttribute('color', new Float32BufferAttribute(data, 3))
    return g
  })
  const merged = mergeGeometries(pieces)
  for (const piece of pieces) piece.dispose()
  if (!merged) throw new Error('Painted parts do not merge')
  return merged
}
