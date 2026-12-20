import type { BuildingId, CosmeticId } from '../game/logic/salas.ts'

/**
 * look2: the owner's painted icons and backdrops (public/art/, built by `npm run assets` from his ChatGPT
 * pictures). Icons are <img> inside the same `.icon` box the SVG icons use, so every layout keeps working.
 */
export const artUrl = (path: string): string => `${import.meta.env.BASE_URL}art/${path}`

/** The painted icon of each building (the pens: the gate with a fleece, so it differs from the fences). */
export const BUILDING_ART: Record<BuildingId, string> = { shed: 'shed', pens: 'pens', kennel: 'kennel', fences: 'fences', dairy: 'dairy', bridge: 'bridge' }
/** Hats and vests have painted icons; the golden bell keeps its drawn one. */
export const COSMETIC_ART: Partial<Record<CosmeticId, string>> = { hatBlack: 'hatBlack', hatStraw: 'hatStraw', hatGreen: 'hatGreen', cloakBlue: 'cloakBlue', cloakOchre: 'cloakOchre' }

export function artIcon(name: string, className = 'icon'): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = `${className} art`
  const img = document.createElement('img')
  img.src = artUrl(`icons/${name}.webp`)
  img.alt = ''
  img.decoding = 'async'
  img.draggable = false
  span.append(img)
  return span
}
