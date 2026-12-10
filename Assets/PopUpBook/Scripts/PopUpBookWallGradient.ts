/**
 * PopUpBookWallGradient: bakes the "Espresso" wall into a texture sized to the wall panel's aspect.
 * Layer 1: circle at (0.5, 0.45) from #3d2b21 to #120b08, radius to the furthest corner (stays round).
 * Layer 2: warm ellipse at (0.5, 0.35), rgba(255,210,150,0.16) -> 0, fading out at 0.385 W x 0.42 H (stretches).
 * Uses screen-style uv with v = 0 at the TOP; a tiny dither hides banding.
 * Owns: pixel generation only. Must not: touch the scene.
 */

const IN_R = 61 / 255
const IN_G = 43 / 255
const IN_B = 33 / 255
const OUT_R = 18 / 255
const OUT_G = 11 / 255
const OUT_B = 8 / 255
const GLOW_R = 1
const GLOW_G = 210 / 255
const GLOW_B = 150 / 255

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x
}

export function makeEspressoWallTexture(aspect: number, width: number = 256, height: number = 256): Texture {
  const tex = ProceduralTextureProvider.createWithFormat(width, height, TextureFormat.RGBA8Unorm)
  const px = new Uint8Array(width * height * 4)
  const r1 = Math.sqrt(0.5 * aspect * (0.5 * aspect) + 0.55 * 0.55)
  for (let y = 0; y < height; y++) {
    // Texture row 0 is the bottom of the quad, so flip to get v = 0 at the top.
    const v = 1 - (y + 0.5) / height
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width
      const d1 = Math.sqrt(((u - 0.5) * aspect) * ((u - 0.5) * aspect) + (v - 0.45) * (v - 0.45))
      const t = clamp01(d1 / r1)
      let r = IN_R + (OUT_R - IN_R) * t
      let g = IN_G + (OUT_G - IN_G) * t
      let b = IN_B + (OUT_B - IN_B) * t
      const px2 = (u - 0.5) / 0.385
      const py2 = (v - 0.35) / 0.42
      const a = 0.16 * (1 - clamp01(Math.sqrt(px2 * px2 + py2 * py2)))
      r += (GLOW_R - r) * a
      g += (GLOW_G - g) * a
      b += (GLOW_B - b) * a
      const dither = (Math.random() - 0.5) / 255
      const i = (y * width + x) * 4
      px[i] = Math.round(clamp01(r + dither) * 255)
      px[i + 1] = Math.round(clamp01(g + dither) * 255)
      px[i + 2] = Math.round(clamp01(b + dither) * 255)
      px[i + 3] = 255
    }
  }
  ;(tex.control as ProceduralTextureProvider).setPixels(0, 0, width, height, px)
  return tex
}
