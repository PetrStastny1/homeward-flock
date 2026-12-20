import { CanvasTexture, RepeatWrapping, SRGBColorSpace, TextureLoader, type Material, type Texture } from 'three'

/**
 * look2 pieces still in use with the painted pasture: the tiling art textures (the fleece), the home pin and the
 * fleece shader. (The look2 flower cards, big tree and boulder gave way to the painted cards in paint.ts.)
 */

const loader = new TextureLoader()
const art = (path: string) => `${import.meta.env.BASE_URL}art/${path}`

/** A tiling texture from public/art/; colour maps in sRGB, normal maps linear. */
export function artTexture(path: string, colour = true, repeat = 1): Texture {
  const t = loader.load(art(path))
  if (colour) t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 2
  return t
}

// ---------------------------------------------------------------- home pin

/** The home pin: a cream teardrop with a gold rim and the pen's gable, as in the reference. */
export function homePinTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 160
  const ctx = c.getContext('2d')!
  const drop = () => {
    ctx.beginPath()
    ctx.arc(64, 58, 50, Math.PI * 0.8, Math.PI * 0.2)
    ctx.quadraticCurveTo(84, 110, 64, 152)
    ctx.quadraticCurveTo(44, 110, 64 - 50 * Math.cos(Math.PI * 0.2), 58 + 50 * Math.sin(Math.PI * 0.2))
    ctx.closePath()
  }
  ctx.shadowColor = 'rgba(60,40,10,0.45)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 3
  drop()
  ctx.fillStyle = '#c98a1c'
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.save()
  ctx.translate(64, 58)
  ctx.scale(0.84, 0.84)
  ctx.translate(-64, -58)
  drop()
  ctx.fillStyle = '#fff6e2'
  ctx.fill()
  ctx.restore()
  // The pen's gable.
  ctx.fillStyle = '#c9652f'
  ctx.strokeStyle = '#5e2f14'
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(34, 60)
  ctx.lineTo(64, 34)
  ctx.lineTo(94, 60)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#e58a3c'
  ctx.fillRect(40, 58, 48, 28)
  ctx.strokeRect(40, 58, 48, 28)
  ctx.fillStyle = '#8a4a22'
  ctx.fillRect(54, 64, 20, 22)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

/**
 * The fleece texture on the sheep: sampled tri-planar in the fleece's own space (the painted geometry has no
 * UVs), it multiplies the wool colour and darkens the curls' gaps a little, so the coat reads curly and soft.
 */
export function woolFleece(material: Material & { onBeforeCompile: Material['onBeforeCompile'] }, wool: Texture, on: { value: number }): void {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey.bind(material)
  material.customProgramCacheKey = () => `${key()}-wool`
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.woolMap = { value: wool }
    shader.uniforms.woolOn = on
    shader.vertexShader = `varying vec3 vWoolPos;\nvarying vec3 vWoolN;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWoolPos = position;\nvWoolN = normal;')}`
    shader.fragmentShader = `uniform sampler2D woolMap;\nuniform float woolOn;\nvarying vec3 vWoolPos;\nvarying vec3 vWoolN;\n${shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
if (woolOn > 0.5) {
  vec3 w = pow(abs(normalize(vWoolN)), vec3(4.0));
  w /= (w.x + w.y + w.z);
  vec3 p = vWoolPos * 2.6;
  vec3 wool = texture2D(woolMap, p.yz).rgb * w.x + texture2D(woolMap, p.xz).rgb * w.y + texture2D(woolMap, p.xy).rgb * w.z;
  float l = dot(wool, vec3(0.333));
  // painted: deeper curls, so the fleece reads as wool and not as a smooth cloud.
  diffuseColor.rgb *= mix(0.7, 1.12, smoothstep(0.42, 0.88, l)) * vec3(1.0, 0.99, 0.97);
}`,
    )}`
  }
}
