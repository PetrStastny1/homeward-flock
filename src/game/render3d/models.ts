import { BoxGeometry, BufferGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, SphereGeometry, TorusGeometry } from 'three'
import { paintedGeometry, type PaintedPart } from './painted.ts'

/**
 * Stylised figures, built from smooth primitives and painted with vertex colours (one geometry per moving
 * part, so one draw call each). Sizes in metres; figures stand on y = 0 and face +x, which the scene turns to
 * the body's heading. Proportions are chunky and soft (casual-3D look), colours warm, never neon.
 */

export const PALETTE = {
  fleece: '#fbf4e4',
  fleeceTop: '#fffbf0',
  fleeceShade: '#efe5cf',
  sheepFace: '#232020',
  sheepEarIn: '#e7a7a0',
  hoof: '#2f2826',
  eyeWhite: '#ffffff',
  pupil: '#161211',
  bell: '#e7b142',
  skin: '#e9b993',
  skinShade: '#d39d78',
  shirt: '#c8442f',
  vest: '#8a5a33',
  vestTrim: '#f3ead6',
  cloak: '#55613f',
  trousers: '#6b4a30',
  boots: '#3b2a20',
  belt: '#4a2f1f',
  brass: '#e2b04a',
  hat: '#26211f',
  hatBand: '#e07a2c',
  moustache: '#5a3b25',
  staff: '#93673d',
  collieBlack: '#1f1d22',
  collieWhite: '#f6f1e7',
  collieTan: '#b9783f',
  nose: '#141214',
  wolf: '#5f6672',
  wolfDark: '#363b46',
  wolfLight: '#d8d4ca',
  wolfEye: '#ffd23c',
  log: '#9c6a3e',
  logDark: '#74492a',
  shingle: '#6e5442',
  shingleDark: '#56402f',
  stone: '#a6a29a',
  stoneDark: '#8a867f',
  moss: '#8aa25c',
  spruce: '#2f6b4b',
  spruceLight: '#3e8259',
  beech: '#5f9a46',
  beechLight: '#78b153',
  trunk: '#6a4a33',
  windowGlow: '#ffd48a',
} as const

const sphere = (detail = 12) => new SphereGeometry(1, detail, Math.max(6, Math.round(detail * 0.75)))

// ---------------------------------------------------------------- sheep

/** The fleece: a cluster of soft wool puffs round an oval body. Unit size: about 1.5 m nose to tail. */
/**
 * Look pass: a fluffy cloud of wool. A round body core covered in ~40 puffs scattered over an ellipsoid (a fixed
 * pseudo-random spread, so every sheep shares one geometry), lighter on top, a touch shaded underneath.
 */
export function fleeceGeometry(): BufferGeometry {
  const parts: PaintedPart[] = [{ geometry: sphere(12), colour: PALETTE.fleeceShade, at: [0, 0.05, 0], scale: [0.72, 0.5, 0.52] }]
  let seed = 7
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const golden = Math.PI * (3 - Math.sqrt(5))
  const n = 44
  for (let i = 0; i < n; i++) {
    // Fibonacci points on the upper ~80 % of an ellipsoid (none under the belly where the legs go).
    const y = 1 - (i / (n - 1)) * 1.55
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const a = i * golden
    const px = Math.cos(a) * r * 0.74
    const pz = Math.sin(a) * r * 0.54
    const py = 0.06 + y * 0.42
    const size = 0.2 + rand() * 0.09 + (y > 0.2 ? 0.03 : 0)
    parts.push({ geometry: sphere(6), colour: y > 0.35 ? PALETTE.fleeceTop : y < -0.25 ? PALETTE.fleeceShade : PALETTE.fleece, at: [px, py, pz], scale: [size, size * 0.92, size] })
  }
  // The tail and a fluffy top-knot behind the head.
  parts.push({ geometry: sphere(6), colour: PALETTE.fleece, at: [-0.82, 0.16, 0], scale: [0.14, 0.14, 0.14] })
  parts.push({ geometry: sphere(7), colour: PALETTE.fleeceTop, at: [0.6, 0.38, 0], scale: [0.2, 0.18, 0.22] })
  return paintedGeometry(parts)
}

/** Head on a short neck; pivot at the neck, looking along +x. Dark face, wool cap, big bright eyes. */
export function sheepHeadGeometry(): BufferGeometry {
  const parts: PaintedPart[] = [
    { geometry: sphere(8), colour: PALETTE.sheepFace, at: [0.2, 0, 0], scale: [0.27, 0.2, 0.18], rotate: [0, 0, -0.35] },
    { geometry: sphere(6), colour: PALETTE.sheepFace, at: [0.38, -0.09, 0], scale: [0.13, 0.11, 0.12] },
    { geometry: sphere(5), colour: '#2a2220', at: [0.49, -0.08, 0], scale: [0.03, 0.03, 0.05] },
    // Wool cap.
    { geometry: sphere(6), colour: PALETTE.fleece, at: [0.08, 0.17, 0], scale: [0.16, 0.12, 0.15] },
    { geometry: sphere(5), colour: PALETTE.fleeceShade, at: [0.02, 0.13, 0.11], scale: [0.11, 0.1, 0.1] },
    { geometry: sphere(5), colour: PALETTE.fleeceShade, at: [0.02, 0.13, -0.11], scale: [0.11, 0.1, 0.1] },
    { geometry: sphere(5), colour: PALETTE.fleece, at: [0.18, 0.16, 0], scale: [0.09, 0.08, 0.09] },
  ]
  for (const side of [1, -1]) {
    // Droopy ears with a pink inside.
    parts.push({ geometry: sphere(5), colour: PALETTE.sheepFace, at: [0.06, 0.06, side * 0.24], scale: [0.07, 0.035, 0.16], rotate: [side * 0.5, 0, 0] })
    parts.push({ geometry: sphere(5), colour: PALETTE.sheepEarIn, at: [0.075, 0.075, side * 0.25], scale: [0.045, 0.02, 0.11], rotate: [side * 0.5, 0, 0] })
    // Eyes: white, a big pupil, a catch-light.
    parts.push({ geometry: sphere(5), colour: PALETTE.eyeWhite, at: [0.3, 0.06, side * 0.11], scale: [0.055, 0.06, 0.055] })
    parts.push({ geometry: sphere(5), colour: PALETTE.pupil, at: [0.335, 0.058, side * 0.125], scale: [0.033, 0.042, 0.033] })
    parts.push({ geometry: sphere(4), colour: PALETTE.eyeWhite, at: [0.36, 0.08, side * 0.125], scale: [0.012, 0.012, 0.012] })
  }
  return paintedGeometry(parts)
}

/** A leg hanging from the hip (y = 0) to the ground (y = -1); scaled to the hip height. */
export function legGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: new CylinderGeometry(0.075, 0.06, 0.88, 7), colour: PALETTE.sheepFace, at: [0, -0.44, 0] },
    { geometry: new CylinderGeometry(0.068, 0.075, 0.12, 7), colour: PALETTE.hoof, at: [0, -0.94, 0] },
  ])
}

export function bellGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: new ConeGeometry(0.12, 0.18, 10), colour: PALETTE.bell },
    { geometry: new TorusGeometry(0.1, 0.02, 5, 12), colour: PALETTE.hatBand, at: [0, 0.12, 0], rotate: [Math.PI / 2, 0, 0] },
  ])
}

// ---------------------------------------------------------------- shepherd (rig parts)

export interface ShepherdParts {
  pelvis: BufferGeometry
  torso: BufferGeometry
  cloak: BufferGeometry
  head: BufferGeometry
  thigh: BufferGeometry
  shin: BufferGeometry
  upperArm: BufferGeometry
  forearm: BufferGeometry
  crook: BufferGeometry
}

export function shepherdParts(): ShepherdParts {
  return {
    pelvis: paintedGeometry([
      { geometry: sphere(10), colour: PALETTE.trousers, at: [0, -0.02, 0], scale: [0.2, 0.14, 0.25] },
      { geometry: new CylinderGeometry(0.255, 0.255, 0.1, 14), colour: PALETTE.belt, at: [0, 0.08, 0] },
      { geometry: new BoxGeometry(0.06, 0.09, 0.12), colour: PALETTE.brass, at: [0.245, 0.08, 0] },
    ]),
    // From the waist (y = 0) up to the shoulders (y ≈ 0.58): linen shirt under a sheepskin vest.
    torso: paintedGeometry([
      { geometry: new CylinderGeometry(0.25, 0.24, 0.56, 14), colour: PALETTE.shirt, at: [0, 0.3, 0], scale: [0.85, 1, 1] },
      { geometry: sphere(12), colour: PALETTE.shirt, at: [0, 0.56, 0], scale: [0.22, 0.1, 0.29] },
      { geometry: new CylinderGeometry(0.255, 0.26, 0.5, 14, 1, true, Math.PI * 0.62, Math.PI * 1.76), colour: PALETTE.vest, at: [0, 0.3, 0], scale: [0.88, 1, 1.03] },
      { geometry: new TorusGeometry(0.235, 0.045, 6, 18), colour: PALETTE.vestTrim, at: [0, 0.06, 0], rotate: [Math.PI / 2, 0, 0], scale: [0.88, 1.04, 1] },
      // Fleece collar.
      { geometry: new TorusGeometry(0.15, 0.05, 6, 16), colour: PALETTE.vestTrim, at: [0, 0.6, 0], rotate: [Math.PI / 2, 0, 0] },
    ]),
    // Wool cloak from the shoulders down the back to the knees; drawn double-sided.
    cloak: paintedGeometry([
      { geometry: new CylinderGeometry(0.25, 0.4, 0.95, 18, 3, true, Math.PI * 0.85, Math.PI * 1.3), colour: PALETTE.cloak, at: [-0.02, -0.45, 0] },
      { geometry: new TorusGeometry(0.2, 0.055, 6, 16, Math.PI * 1.2), colour: PALETTE.cloak, at: [-0.02, 0.02, 0], rotate: [Math.PI / 2, 0, Math.PI * 0.4] },
    ]),
    // Neck pivot at y = 0. Broad black valašský hat with a red band.
    head: paintedGeometry([
      { geometry: new CylinderGeometry(0.07, 0.08, 0.1, 10), colour: PALETTE.skinShade, at: [0, 0.03, 0] },
      { geometry: sphere(14), colour: PALETTE.skin, at: [0.01, 0.2, 0], scale: [0.16, 0.18, 0.155] },
      { geometry: sphere(8), colour: PALETTE.skinShade, at: [0.165, 0.18, 0], scale: [0.04, 0.05, 0.04] },
      { geometry: sphere(8), colour: PALETTE.moustache, at: [0.145, 0.12, 0], scale: [0.04, 0.03, 0.11], rotate: [0, 0, 0.2] },
      { geometry: sphere(6), colour: PALETTE.pupil, at: [0.145, 0.24, 0.06], scale: [0.018, 0.024, 0.018] },
      { geometry: sphere(6), colour: PALETTE.pupil, at: [0.145, 0.24, -0.06], scale: [0.018, 0.024, 0.018] },
      { geometry: sphere(8), colour: PALETTE.skinShade, at: [0, 0.2, 0.15], scale: [0.035, 0.05, 0.03] },
      { geometry: sphere(8), colour: PALETTE.skinShade, at: [0, 0.2, -0.15], scale: [0.035, 0.05, 0.03] },
      // Hair at the back.
      { geometry: sphere(10), colour: PALETTE.moustache, at: [-0.05, 0.2, 0], scale: [0.13, 0.13, 0.15] },
      { geometry: new CylinderGeometry(0.36, 0.36, 0.035, 24), colour: PALETTE.hat, at: [0, 0.33, 0] },
      { geometry: new CylinderGeometry(0.165, 0.185, 0.17, 18), colour: PALETTE.hat, at: [0, 0.42, 0] },
      { geometry: new CylinderGeometry(0.188, 0.188, 0.05, 18), colour: PALETTE.hatBand, at: [0, 0.37, 0] },
      { geometry: sphere(8), colour: '#f0e2c0', at: [-0.06, 0.43, 0.17], scale: [0.03, 0.12, 0.02], rotate: [0.3, 0, -0.4] },
    ]),
    // Hip pivot at y = 0, knee at y = -0.46.
    thigh: paintedGeometry([{ geometry: new CapsuleGeometry(0.1, 0.34, 4, 10), colour: PALETTE.trousers, at: [0, -0.23, 0] }]),
    shin: paintedGeometry([
      { geometry: new CapsuleGeometry(0.085, 0.24, 4, 10), colour: PALETTE.trousers, at: [0, -0.16, 0] },
      { geometry: new CylinderGeometry(0.1, 0.1, 0.2, 12), colour: PALETTE.boots, at: [0, -0.36, 0] },
      { geometry: sphere(10), colour: PALETTE.boots, at: [0.07, -0.43, 0], scale: [0.16, 0.07, 0.1] },
    ]),
    // Shoulder pivot at y = 0, elbow at y = -0.3.
    upperArm: paintedGeometry([{ geometry: new CapsuleGeometry(0.075, 0.22, 4, 10), colour: PALETTE.shirt, at: [0, -0.15, 0] }]),
    forearm: paintedGeometry([
      { geometry: new CapsuleGeometry(0.065, 0.18, 4, 10), colour: PALETTE.shirt, at: [0, -0.12, 0] },
      { geometry: sphere(10), colour: PALETTE.skin, at: [0, -0.3, 0], scale: [0.075, 0.08, 0.07] },
    ]),
    // Held at the grip (y = 0): the staff runs down to the ground and up to the hook.
    crook: paintedGeometry([
      { geometry: new CylinderGeometry(0.03, 0.034, 1.95, 8), colour: PALETTE.staff, at: [0, 0.12, 0] },
    // Carved rings on the staff.
    { geometry: new TorusGeometry(0.036, 0.012, 5, 12), colour: '#6e4524', at: [0, 0.55, 0], rotate: [Math.PI / 2, 0, 0] },
    { geometry: new TorusGeometry(0.036, 0.012, 5, 12), colour: '#6e4524', at: [0, 0.68, 0], rotate: [Math.PI / 2, 0, 0] },
      { geometry: new TorusGeometry(0.11, 0.028, 6, 16, Math.PI * 1.25), colour: PALETTE.staff, at: [0.11, 1.09, 0], rotate: [0, 0, -0.1] },
    ]),
  }
}

// ---------------------------------------------------------------- dog and wolf (rig parts)

export interface CanineParts {
  body: BufferGeometry
  head: BufferGeometry
  tail: BufferGeometry
  frontLeg: BufferGeometry
  backLeg: BufferGeometry
}

/** Border collie: black saddle, white blaze, collar and socks, tan cheeks. Shoulder height about 0.55 m. */
export function collieParts(): CanineParts {
  const B = PALETTE.collieBlack
  const W = PALETTE.collieWhite
  return {
    // Body pivot at the middle of the back (y = 0).
    body: paintedGeometry([
      { geometry: sphere(12), colour: B, scale: [0.42, 0.19, 0.18] },
      { geometry: sphere(10), colour: W, at: [0.22, -0.06, 0], scale: [0.2, 0.15, 0.15] },
      { geometry: sphere(10), colour: W, at: [0.03, -0.1, 0], scale: [0.26, 0.09, 0.13] },
      // White ruff round the neck.
      { geometry: sphere(12), colour: W, at: [0.32, 0.04, 0], scale: [0.13, 0.19, 0.19] },
      { geometry: sphere(10), colour: B, at: [-0.28, 0.02, 0], scale: [0.18, 0.17, 0.17] },
    ]),
    // Neck pivot.
    head: paintedGeometry([
      { geometry: sphere(12), colour: B, at: [0.08, 0.08, 0], scale: [0.14, 0.13, 0.12] },
      { geometry: sphere(10), colour: W, at: [0.21, 0.04, 0], scale: [0.13, 0.065, 0.075] },
      { geometry: sphere(8), colour: W, at: [0.12, 0.15, 0], scale: [0.09, 0.03, 0.03] },
      { geometry: sphere(8), colour: PALETTE.nose, at: [0.33, 0.06, 0], scale: [0.03, 0.026, 0.032] },
      { geometry: sphere(8), colour: PALETTE.collieTan, at: [0.14, 0.04, 0.085], scale: [0.04, 0.035, 0.02] },
      { geometry: sphere(8), colour: PALETTE.collieTan, at: [0.14, 0.04, -0.085], scale: [0.04, 0.035, 0.02] },
      { geometry: sphere(6), colour: '#3a2414', at: [0.17, 0.11, 0.06], scale: [0.022, 0.024, 0.02] },
      { geometry: sphere(6), colour: '#3a2414', at: [0.17, 0.11, -0.06], scale: [0.022, 0.024, 0.02] },
      // Half-pricked ears, tips folding forward.
      { geometry: new ConeGeometry(0.055, 0.13, 8), colour: B, at: [0.02, 0.24, 0.07], rotate: [0.35, 0, -0.35] },
      { geometry: new ConeGeometry(0.055, 0.13, 8), colour: B, at: [0.02, 0.24, -0.07], rotate: [-0.35, 0, -0.35] },
    ]),
    // Tail root pivot; hangs back and down, feathered, white tip.
    tail: paintedGeometry([
      { geometry: sphere(10), colour: B, at: [-0.17, -0.05, 0], scale: [0.2, 0.06, 0.06], rotate: [0, 0, 0.35] },
      { geometry: sphere(8), colour: W, at: [-0.36, -0.13, 0], scale: [0.07, 0.05, 0.05] },
    ]),
    // Hip and shoulder pivots at y = 0, paw at y ≈ -0.42.
    frontLeg: paintedGeometry([
      { geometry: new CapsuleGeometry(0.05, 0.22, 4, 8), colour: W, at: [0, -0.15, 0] },
      { geometry: new CapsuleGeometry(0.04, 0.12, 4, 8), colour: W, at: [0, -0.34, 0] },
    ]),
    backLeg: paintedGeometry([
      { geometry: new CapsuleGeometry(0.065, 0.18, 4, 8), colour: B, at: [-0.02, -0.12, 0] },
      { geometry: new CapsuleGeometry(0.04, 0.14, 4, 8), colour: W, at: [0.01, -0.33, 0] },
    ]),
  }
}

/**
 * Grey wolf, built to read as a wolf at phone size: lean deep-chested body with a tucked waist, long legs, a
 * long tapering snout, tall upright pointed ears and a heavy bushy tail carried low. Dark grey back, pale
 * belly, throat and muzzle. The eyes are a separate glowing part (`wolfEyeGeometry`). No teeth, nothing gory.
 */
export function wolfParts(): CanineParts {
  const G = PALETTE.wolf
  const D = PALETTE.wolfDark
  const L = PALETTE.wolfLight
  return {
    // Body pivot at the middle of the back, nose along +x.
    body: paintedGeometry([
      // Deep chest, tucked waist, narrower hips.
      { geometry: sphere(12), colour: G, at: [0.24, -0.04, 0], scale: [0.3, 0.25, 0.17] },
      { geometry: sphere(12), colour: G, at: [-0.08, 0.0, 0], scale: [0.34, 0.15, 0.13] },
      { geometry: sphere(12), colour: G, at: [-0.36, 0.0, 0], scale: [0.2, 0.18, 0.15] },
      // Dark saddle along the back.
      { geometry: sphere(12), colour: D, at: [-0.02, 0.09, 0], scale: [0.5, 0.09, 0.12] },
      // Pale belly and chest.
      { geometry: sphere(10), colour: L, at: [0.22, -0.17, 0], scale: [0.22, 0.11, 0.13] },
      { geometry: sphere(10), colour: L, at: [-0.1, -0.1, 0], scale: [0.22, 0.06, 0.1] },
      // Neck ruff and a pale throat.
      { geometry: sphere(12), colour: G, at: [0.44, 0.07, 0], scale: [0.18, 0.21, 0.16] },
      { geometry: sphere(10), colour: D, at: [0.4, 0.17, 0], scale: [0.14, 0.08, 0.11] },
      { geometry: sphere(10), colour: L, at: [0.53, -0.05, 0], scale: [0.1, 0.14, 0.11] },
    ]),
    // Neck pivot. Flat skull, long tapering snout with a pale underside, tall upright ears.
    head: paintedGeometry([
      { geometry: sphere(12), colour: G, at: [0.05, 0.08, 0], scale: [0.15, 0.13, 0.13] },
      { geometry: sphere(10), colour: D, at: [0.03, 0.17, 0], scale: [0.12, 0.05, 0.1] },
      { geometry: new CylinderGeometry(0.045, 0.085, 0.32, 10), colour: G, at: [0.27, 0.05, 0], rotate: [0, 0, -Math.PI / 2 - 0.08] },
      { geometry: sphere(10), colour: L, at: [0.25, 0.0, 0], scale: [0.16, 0.045, 0.07], rotate: [0, 0, -0.06] },
      { geometry: sphere(8), colour: PALETTE.nose, at: [0.44, 0.04, 0], scale: [0.04, 0.035, 0.042] },
      // Pale cheeks.
      { geometry: sphere(8), colour: L, at: [0.06, 0.02, 0.1], scale: [0.1, 0.07, 0.05] },
      { geometry: sphere(8), colour: L, at: [0.06, 0.02, -0.1], scale: [0.1, 0.07, 0.05] },
      // Dark brows over the eyes.
      { geometry: sphere(6), colour: D, at: [0.15, 0.135, 0.065], scale: [0.05, 0.018, 0.03] },
      { geometry: sphere(6), colour: D, at: [0.15, 0.135, -0.065], scale: [0.05, 0.018, 0.03] },
      // Tall pointed ears, dark outside, pale inside.
      { geometry: new ConeGeometry(0.07, 0.22, 4), colour: D, at: [-0.01, 0.28, 0.075], rotate: [0.22, Math.PI / 4, 0.12] },
      { geometry: new ConeGeometry(0.07, 0.22, 4), colour: D, at: [-0.01, 0.28, -0.075], rotate: [-0.22, Math.PI / 4, 0.12] },
      { geometry: new ConeGeometry(0.04, 0.14, 4), colour: L, at: [0.02, 0.26, 0.075], rotate: [0.22, Math.PI / 4, 0.12] },
      { geometry: new ConeGeometry(0.04, 0.14, 4), colour: L, at: [0.02, 0.26, -0.075], rotate: [-0.22, Math.PI / 4, 0.12] },
    ]),
    // Tail root pivot: a heavy brush that hangs down and back, with a dark tip.
    tail: paintedGeometry([
      { geometry: sphere(10), colour: G, at: [-0.13, -0.04, 0], scale: [0.16, 0.085, 0.085], rotate: [0, 0, 0.25] },
      { geometry: sphere(10), colour: G, at: [-0.32, -0.12, 0], scale: [0.19, 0.12, 0.12], rotate: [0, 0, 0.35] },
      { geometry: sphere(10), colour: L, at: [-0.33, -0.17, 0], scale: [0.15, 0.07, 0.09], rotate: [0, 0, 0.35] },
      { geometry: sphere(10), colour: D, at: [-0.52, -0.22, 0], scale: [0.12, 0.1, 0.1], rotate: [0, 0, 0.45] },
    ]),
    // Shoulder and hip pivots at y = 0, paws on the ground at y ≈ -0.67.
    frontLeg: paintedGeometry([
      { geometry: new CapsuleGeometry(0.058, 0.28, 4, 8), colour: G, at: [0, -0.19, 0] },
      { geometry: new CapsuleGeometry(0.04, 0.22, 4, 8), colour: L, at: [0.01, -0.47, 0] },
      { geometry: sphere(8), colour: L, at: [0.04, -0.64, 0], scale: [0.065, 0.035, 0.05] },
    ]),
    backLeg: paintedGeometry([
      { geometry: new CapsuleGeometry(0.085, 0.2, 4, 8), colour: G, at: [-0.03, -0.14, 0] },
      { geometry: new CapsuleGeometry(0.04, 0.24, 4, 8), colour: D, at: [0.02, -0.45, 0] },
      { geometry: sphere(8), colour: L, at: [0.05, -0.64, 0], scale: [0.065, 0.035, 0.05] },
    ]),
  }
}

/** The wolf's eyes, drawn unlit so they glow in the dusk; in head space, like `wolfParts().head`. */
export function wolfEyeGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: sphere(8), colour: PALETTE.wolfEye, at: [0.17, 0.105, 0.068], scale: [0.036, 0.018, 0.022], rotate: [0, 0, -0.3] },
    { geometry: sphere(8), colour: PALETTE.wolfEye, at: [0.17, 0.105, -0.068], scale: [0.036, 0.018, 0.022], rotate: [0, 0, -0.3] },
  ])
}

// ---------------------------------------------------------------- scenery

/** A split-rail fence post (rounded, slightly darker at the foot). */
export function postGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: new CylinderGeometry(0.11, 0.13, 1.3, 7), colour: PALETTE.log, at: [0, 0.65, 0] },
    { geometry: new ConeGeometry(0.11, 0.14, 7), colour: PALETTE.logDark, at: [0, 1.37, 0] },
  ])
}

/** A rail one metre long along +x, scaled to the gap. */
export function railGeometry(): BufferGeometry {
  return paintedGeometry([{ geometry: new CylinderGeometry(0.06, 0.06, 1, 6), colour: PALETTE.log, rotate: [0, 0, Math.PI / 2] }])
}


/** A plank footbridge along x (deck 6.4 m long, 2 m wide in model space; the scene scales the width), with rails. */
export function bridgeGeometry(): BufferGeometry {
  const parts: PaintedPart[] = []
  for (let k = 0; k < 9; k++) parts.push({ geometry: new BoxGeometry(0.66, 0.12, 2.2), colour: k % 2 ? PALETTE.log : PALETTE.logDark, at: [-2.8 + k * 0.7, 0.42 + Math.sin((k / 8) * Math.PI) * 0.25, 0] })
  for (const z of [-1.05, 1.05]) {
    parts.push({ geometry: new BoxGeometry(6.6, 0.14, 0.14), colour: PALETTE.logDark, at: [0, 0.32 + 0.12, z] })
    parts.push({ geometry: new CylinderGeometry(0.05, 0.05, 6.4, 6), colour: PALETTE.log, at: [0, 1.25, z], rotate: [0, 0, Math.PI / 2] })
    for (const x of [-3, -1, 1, 3]) parts.push({ geometry: new CylinderGeometry(0.08, 0.09, 1.2, 6), colour: PALETTE.logDark, at: [x, 0.75 + (Math.abs(x) < 2 ? 0.2 : 0), z] })
  }
  return paintedGeometry(parts)
}

/** The broad black valašský hat with a red band and a feather, its brim at y = 0 (for the glTF shepherd). */
export function hatGeometry(): BufferGeometry {
  return paintedGeometry([
    // Look pass: a wide black brim, a round crown, an orange band and a feather (Petr's reference).
    { geometry: new CylinderGeometry(0.44, 0.44, 0.035, 28), colour: PALETTE.hat, at: [0, 0.02, 0] },
    { geometry: new CylinderGeometry(0.15, 0.18, 0.18, 18), colour: PALETTE.hat, at: [0, 0.12, 0] },
    { geometry: sphere(10), colour: PALETTE.hat, at: [0, 0.21, 0], scale: [0.15, 0.06, 0.15] },
    { geometry: new CylinderGeometry(0.183, 0.183, 0.06, 18), colour: PALETTE.hatBand, at: [0, 0.065, 0] },
    { geometry: sphere(8), colour: '#f2e4bf', at: [-0.05, 0.2, 0.17], scale: [0.035, 0.16, 0.025], rotate: [0.35, 0, -0.5] },
    { geometry: sphere(6), colour: '#c98a3a', at: [-0.08, 0.3, 0.2], scale: [0.02, 0.07, 0.02], rotate: [0.35, 0, -0.5] },
  ])
}

/**
 * Look pass: the red vest over the white shirt, open at the front (+x), with brass buttons; drawn round the
 * glTF shepherd's torso. Painted white so the vest looks tint it through the material colour.
 */
export function vestGeometry(): BufferGeometry {
  const gap = 0.75
  const shell = new CylinderGeometry(0.19, 0.215, 0.5, 20, 1, true, Math.PI / 2 + gap / 2, Math.PI * 2 - gap)
  const parts: PaintedPart[] = [
    { geometry: shell, colour: '#ffffff', at: [0, 0, 0], scale: [0.78, 1, 1] },
    // Shoulder straps.
    { geometry: new BoxGeometry(0.05, 0.05, 0.08), colour: '#ffffff', at: [0, 0.26, 0.12] },
    { geometry: new BoxGeometry(0.05, 0.05, 0.08), colour: '#ffffff', at: [0, 0.26, -0.12] },
  ]
  for (let i = 0; i < 3; i++) parts.push({ geometry: sphere(5), colour: '#ffd36a', at: [0.16, 0.12 - i * 0.12, 0.085], scale: [0.018, 0.018, 0.018] })
  return paintedGeometry(parts)
}

/** The shepherd's crook, held at the grip (y = 0): the staff runs down to the ground and up to the hook (+x). */
export function crookGeometry(): BufferGeometry {
  return paintedGeometry([
    { geometry: new CylinderGeometry(0.03, 0.034, 1.95, 8), colour: PALETTE.staff, at: [0, 0.12, 0] },
    // Carved rings on the staff.
    { geometry: new TorusGeometry(0.036, 0.012, 5, 12), colour: '#6e4524', at: [0, 0.55, 0], rotate: [Math.PI / 2, 0, 0] },
    { geometry: new TorusGeometry(0.036, 0.012, 5, 12), colour: '#6e4524', at: [0, 0.68, 0], rotate: [Math.PI / 2, 0, 0] },
    { geometry: new TorusGeometry(0.11, 0.028, 6, 16, Math.PI * 1.25), colour: PALETTE.staff, at: [0.11, 1.09, 0], rotate: [0, 0, -0.1] },
  ])
}

