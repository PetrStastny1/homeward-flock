import { BoxGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, SphereGeometry, type BufferGeometry } from 'three'
import { paintedGeometry } from './painted.ts'

/**
 * Low-poly figures, each one merged geometry with vertex colours (one draw call). Sizes in metres; the
 * figure stands on y = 0 and faces +x, which the scene turns to the body's heading.
 */

export const PALETTE = {
  fleece: '#f4efe2',
  fleeceShade: '#e2dccb',
  sheepFace: '#3b332d',
  legs: '#4a3f37',
  bell: '#e0a93a',
  coat: '#7a5532',
  shirt: '#efe6d2',
  skin: '#e2b48d',
  hat: '#2a2522',
  hatBand: '#b8402e',
  staff: '#8a6a45',
  dogDark: '#26221f',
  dogLight: '#f1ece2',
  wolf: '#7d8494',
  wolfDark: '#565c6b',
  wood: '#9a6a3d',
  woodDark: '#6e4a2a',
  roof: '#5b4636',
  stone: '#a9a59c',
  spruce: '#2f6b4a',
  spruceLight: '#3f805a',
  trunk: '#5a3e2a',
} as const

/** The fleece: a soft low-poly ball, scaled per sheep by its wool. */
export function fleeceGeometry(): BufferGeometry {
  return paintedGeometry([{ geometry: new IcosahedronGeometry(1, 1), colour: PALETTE.fleece }])
}

export function sheepHeadGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: new SphereGeometry(1, 7, 5), colour: PALETTE.sheepFace, scale: [0.42, 0.32, 0.27] },
    // Ears.
    { geometry: new BoxGeometry(0.08, 0.05, 0.22), colour: PALETTE.sheepFace, at: [-0.05, 0.12, 0.26], rotate: [0.5, 0, 0] },
    { geometry: new BoxGeometry(0.08, 0.05, 0.22), colour: PALETTE.sheepFace, at: [-0.05, 0.12, -0.26], rotate: [-0.5, 0, 0] },
    // A tuft of wool on top.
    { geometry: new IcosahedronGeometry(0.17, 0), colour: PALETTE.fleeceShade, at: [-0.12, 0.22, 0] },
  ])
}

export function legGeometry(): BufferGeometry {
  // Pivot at the hip: the leg hangs down from y = 0.
  return paintedGeometry([{ geometry: new CylinderGeometry(0.11, 0.08, 1, 5), colour: PALETTE.legs, at: [0, -0.5, 0] }])
}

export function bellGeometry(): BufferGeometry {
  return paintedGeometry([{ geometry: new ConeGeometry(0.13, 0.2, 7), colour: PALETTE.bell }])
}

export function shepherdGeometry(): BufferGeometry {
  return paintedGeometry([
    // Legs and boots.
    { geometry: new CylinderGeometry(0.13, 0.12, 0.8, 6), colour: '#4b3b2c', at: [0, 0.4, 0.16] },
    { geometry: new CylinderGeometry(0.13, 0.12, 0.8, 6), colour: '#4b3b2c', at: [0, 0.4, -0.16] },
    // Sheepskin coat (kožich) over a linen shirt.
    { geometry: new CylinderGeometry(0.34, 0.46, 0.95, 8), colour: PALETTE.coat, at: [0, 1.2, 0] },
    { geometry: new CylinderGeometry(0.22, 0.3, 0.22, 8), colour: PALETTE.shirt, at: [0, 1.72, 0] },
    { geometry: new SphereGeometry(0.23, 8, 6), colour: PALETTE.skin, at: [0, 1.98, 0] },
    // Broad black hat with a red band (valašský klobouk).
    { geometry: new CylinderGeometry(0.42, 0.42, 0.05, 12), colour: PALETTE.hat, at: [0, 2.14, 0] },
    { geometry: new CylinderGeometry(0.2, 0.23, 0.2, 10), colour: PALETTE.hat, at: [0, 2.25, 0] },
    { geometry: new CylinderGeometry(0.235, 0.235, 0.06, 10), colour: PALETTE.hatBand, at: [0, 2.19, 0] },
    // Arm and the long shepherd's staff (valaška) held forward.
    { geometry: new CylinderGeometry(0.09, 0.09, 0.7, 5), colour: PALETTE.coat, at: [0.18, 1.35, 0.4], rotate: [0, 0, -0.6] },
    { geometry: new CylinderGeometry(0.04, 0.04, 2.5, 5), colour: PALETTE.staff, at: [0.45, 1.15, 0.48] },
    { geometry: new BoxGeometry(0.22, 0.08, 0.05), colour: '#cfcfcf', at: [0.52, 2.4, 0.48] },
  ])
}

export function dogGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: new BoxGeometry(0.9, 0.36, 0.34), colour: PALETTE.dogDark, at: [0, 0.6, 0] },
    { geometry: new BoxGeometry(0.4, 0.3, 0.3), colour: PALETTE.dogLight, at: [0.32, 0.56, 0] },
    { geometry: new BoxGeometry(0.34, 0.3, 0.28), colour: PALETTE.dogDark, at: [0.6, 0.86, 0] },
    { geometry: new BoxGeometry(0.2, 0.14, 0.16), colour: PALETTE.dogLight, at: [0.8, 0.8, 0] },
    { geometry: new ConeGeometry(0.07, 0.16, 4), colour: PALETTE.dogDark, at: [0.55, 1.07, 0.09] },
    { geometry: new ConeGeometry(0.07, 0.16, 4), colour: PALETTE.dogDark, at: [0.55, 1.07, -0.09] },
    { geometry: new BoxGeometry(0.1, 0.44, 0.1), colour: PALETTE.dogDark, at: [0.3, 0.22, 0.11] },
    { geometry: new BoxGeometry(0.1, 0.44, 0.1), colour: PALETTE.dogLight, at: [0.3, 0.22, -0.11] },
    { geometry: new BoxGeometry(0.1, 0.44, 0.1), colour: PALETTE.dogDark, at: [-0.32, 0.22, 0.11] },
    { geometry: new BoxGeometry(0.1, 0.44, 0.1), colour: PALETTE.dogLight, at: [-0.32, 0.22, -0.11] },
    { geometry: new BoxGeometry(0.42, 0.09, 0.09), colour: PALETTE.dogLight, at: [-0.6, 0.72, 0], rotate: [0, 0, 0.5] },
  ])
}

/** Stylised wolf: a grey silhouette, no teeth. The eyes are separate glowing sprites. */
export function wolfGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: new BoxGeometry(1.25, 0.46, 0.42), colour: PALETTE.wolf, at: [0, 0.78, 0] },
    { geometry: new BoxGeometry(0.5, 0.52, 0.46), colour: PALETTE.wolfDark, at: [0.42, 0.86, 0] },
    { geometry: new BoxGeometry(0.4, 0.34, 0.32), colour: PALETTE.wolf, at: [0.8, 1.06, 0] },
    { geometry: new ConeGeometry(0.13, 0.4, 4), colour: PALETTE.wolfDark, at: [1.07, 1.0, 0], rotate: [0, 0, -Math.PI / 2] },
    { geometry: new ConeGeometry(0.09, 0.24, 4), colour: PALETTE.wolfDark, at: [0.72, 1.32, 0.1] },
    { geometry: new ConeGeometry(0.09, 0.24, 4), colour: PALETTE.wolfDark, at: [0.72, 1.32, -0.1] },
    { geometry: new BoxGeometry(0.12, 0.6, 0.12), colour: PALETTE.wolfDark, at: [0.42, 0.3, 0.14] },
    { geometry: new BoxGeometry(0.12, 0.6, 0.12), colour: PALETTE.wolfDark, at: [0.42, 0.3, -0.14] },
    { geometry: new BoxGeometry(0.12, 0.6, 0.12), colour: PALETTE.wolfDark, at: [-0.45, 0.3, 0.14] },
    { geometry: new BoxGeometry(0.12, 0.6, 0.12), colour: PALETTE.wolfDark, at: [-0.45, 0.3, -0.14] },
    { geometry: new ConeGeometry(0.12, 0.7, 5), colour: PALETTE.wolf, at: [-0.85, 0.7, 0], rotate: [0, 0, 1.9] },
  ])
}

export function spruceGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: new CylinderGeometry(0.18, 0.25, 1.4, 5), colour: PALETTE.trunk, at: [0, 0.7, 0] },
    { geometry: new ConeGeometry(1.9, 3.4, 7), colour: PALETTE.spruce, at: [0, 2.6, 0] },
    { geometry: new ConeGeometry(1.45, 2.8, 7), colour: PALETTE.spruceLight, at: [0, 4.1, 0] },
    { geometry: new ConeGeometry(0.95, 2.1, 7), colour: PALETTE.spruce, at: [0, 5.4, 0] },
  ])
}

export function rockGeometry(): BufferGeometry {
  return paintedGeometry([{ geometry: new DodecahedronGeometry(1, 0), colour: PALETTE.stone, scale: [1, 0.62, 1] }])
}

/** Three blades of a tuft, as flat-shaded cones. Tinted per instance. */
export function tuftGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: new ConeGeometry(0.22, 0.75, 4), colour: '#ffffff', at: [0, 0.37, 0] },
    { geometry: new ConeGeometry(0.18, 0.55, 4), colour: '#ffffff', at: [0.25, 0.27, 0.12], rotate: [0.2, 0, -0.25] },
    { geometry: new ConeGeometry(0.18, 0.6, 4), colour: '#ffffff', at: [-0.2, 0.3, -0.15], rotate: [-0.25, 0, 0.2] },
  ])
}

/** The salaš: a log hut with a steep shingle roof and a cheese-smoking chimney. */
export function hutGeometry(): BufferGeometry {
  const roof = new CylinderGeometry(0.01, 1, 1, 4, 1)
  return paintedGeometry([
    { geometry: new BoxGeometry(8, 3, 6), colour: PALETTE.wood, at: [0, 1.5, 0] },
    { geometry: new BoxGeometry(8.2, 0.25, 6.2), colour: PALETTE.woodDark, at: [0, 0.9, 0] },
    { geometry: new BoxGeometry(8.2, 0.25, 6.2), colour: PALETTE.woodDark, at: [0, 2.0, 0] },
    { geometry: roof, colour: PALETTE.roof, at: [0, 4.4, 0], scale: [6.6, 2.9, 5.4], rotate: [0, Math.PI / 4, 0] },
    { geometry: new BoxGeometry(1.4, 2.1, 0.2), colour: PALETTE.woodDark, at: [0, 1.05, -3.05] },
    { geometry: new BoxGeometry(0.7, 1.8, 0.7), colour: PALETTE.stone, at: [2.4, 5, 0.8] },
  ])
}
