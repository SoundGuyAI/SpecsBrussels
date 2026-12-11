/**
 * Projector: the old brass magic lantern behind the player that "throws" the light onto the book's wall, and its
 * flickering volume of light. ShadowRenderer creates it when the board is pinned to the wall.
 *
 * The lens sits exactly where the shadows say the light is: hands and pop-ups over the book land on the wall
 * scaled by k about one fixed point (ShadowRenderer.projectHandLikeBook), and the lines from the wall back through
 * the book meet at a single spot behind the player. The model is a prop; it does not light anything itself.
 */
import {LAYOUT, SHADOW} from "../../PopUpBook/Scripts/PopUpBookSceneContracts"
import {FLOATS_PER_VERTEX, createFlatBuilder} from "./FlatMesh"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"

/** Where the lens's front is in the model (cm from the model's origin, between its feet; it faces -Z, the wall). */
const LENS_IN_MODEL = new vec3(2.4, 44.3, -28.7)

/** Beam: radius at the lens (cm), and how much of the screen it covers where it lands. */
const LENS_RADIUS = 6
const SPREAD = 0.86
/** Shells inside one another (soft sides), rows along the beam, steps round it. */
const SHELLS = [0.45, 0.65, 0.84, 1]
const ROWS = 12
const STEPS = 48
/**
 * Light added by one shell at the lens and near the wall. Kept low at the wall, so the shadows stay dark.
 */
const GLOW_NEAR = 0.13
const GLOW_FAR = 0.02
/** After the shadows and levels (7, 8), before the book's cards (10). */
const ORDER = 9

/** The spot behind the player where the shadows' light rays meet (world cm). */
export function lightSource(): vec3 {
  const k = SHADOW.factor * SHADOW.magnify
  const b = LAYOUT.bookPosition
  return new vec3(
    (k * b.x) / (k - 1),
    (k * b.y - LAYOUT.shadowBottomY) / (k - 1),
    (k * b.z - LAYOUT.wallZ) / (k - 1)
  )
}

export class Projector {
  private glow: Pass[] = []

  constructor(private board: ShadowBoard, private shadows: ShadowRenderer) {
    const at = lightSource()
    const root = global.scene.createSceneObject("Projector")
    root.getTransform().setWorldPosition(at)
    this.buildModel(root)
    this.buildLens(root)
    // Two sets of shafts that flicker out of step, so the light shimmers.
    this.buildBeam(root, at, 0)
    this.buildBeam(root, at, 1)
    this.update()
    print("[Projector] Lens at (" + at.x.toFixed(0) + ", " + at.y.toFixed(0) + ", " + at.z.toFixed(0) + ") cm.")
  }

  /** Flicker, in the colour the page gives the light. Call every frame. */
  update(): void {
    const t = getTime()
    const c = this.shadows.tonedLampColor
    for (let i = 0; i < this.glow.length; i++) {
      const p = t + i * 37.7
      // A slow waver, a quick tremble, and now and then a dip, like a lamp flame.
      const waver = 0.1 * Math.sin(p * 2.3) + 0.07 * Math.sin(p * 5.9 + 1.7)
      const tremble = 0.07 * Math.sin(p * 17.3) * Math.sin(p * 3.1)
      const dip = 0.3 * Math.pow(Math.max(0, Math.sin(p * 1.13) * Math.sin(p * 0.71 + 2)), 6)
      const f = Math.max(0, 0.85 + waver + tremble - dip)
      this.glow[i].baseColor = new vec4(c.x * f, c.y * f, c.z * f, 1)
    }
  }

  private buildModel(root: SceneObject): void {
    const prefab = requireAsset("../../GeneratedMeshes/MagicLantern.glb") as ObjectPrefab
    const holder = global.scene.createSceneObject("ProjectorModel")
    holder.setParent(root)
    holder.getTransform().setLocalPosition(LENS_IN_MODEL.uniformScale(-1))
    prefab.instantiate(holder)
  }

  private buildBeam(root: SceneObject, at: vec3, set: number): void {
    const hw = this.board.width * 0.5 * SPREAD
    const hh = this.board.height * 0.5 * SPREAD
    const to = this.board.center().sub(at)
    const verts: number[] = []
    const idx: number[] = []
    const vertex = (x: number, y: number, z: number, g: number) => verts.push(x, y, z, 0, 0, 1, 0.5, 0.5, g, g, g, 1)

    // Every other shell belongs to each set.
    for (let s = set; s < SHELLS.length; s += 2) {
      const first = verts.length / FLOATS_PER_VERTEX
      for (let r = 0; r <= ROWS; r++) {
        // Rows closer together near the lens, where the light falls off fastest.
        const v = Math.pow(r / ROWS, 1.6)
        const fade = r === ROWS ? 0 : GLOW_FAR + (GLOW_NEAR - GLOW_FAR) * Math.pow(1 - v, 3)
        for (let i = 0; i <= STEPS; i++) {
          const a = (i / STEPS) * Math.PI * 2
          const cos = Math.cos(a)
          const sin = Math.sin(a)
          // Round at the lens, easing to a rounded rectangle like the light on the wall.
          const n = 0.5
          const ex = Math.sign(cos) * Math.pow(Math.abs(cos), n)
          const ey = Math.sign(sin) * Math.pow(Math.abs(sin), n)
          const x = LENS_RADIUS * cos * (1 - v) + hw * ex * v
          const y = LENS_RADIUS * sin * (1 - v) + hh * ey * v
          // Shafts of light down the beam (whole turns round it, so there is no seam).
          const shaft = 0.6 + 0.25 * Math.sin(a * 5 + s * 2.1 + set * 1.9) + 0.15 * Math.sin(a * 11 + s * 4.3 + set * 2.7)
          vertex(to.x * v + x * SHELLS[s], to.y * v + y * SHELLS[s], to.z * v, fade * shaft)
        }
      }
      const w = STEPS + 1
      for (let r = 0; r < ROWS; r++) {
        for (let i = 0; i < STEPS; i++) {
          const a = first + r * w + i
          idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w)
        }
      }
    }

    this.addMesh(root, "ProjectorBeam", verts, idx, BlendMode.Add)
  }

  /** The glowing lens: solid (not added on top), so it is the colour of the light rather than white. */
  private buildLens(root: SceneObject): void {
    const verts: number[] = []
    const idx: number[] = []
    const n = 24
    verts.push(0, 0, -0.3, 0, 0, 1, 0.5, 0.5, 1, 1, 1, 1)
    for (const [radius, a] of [[LENS_RADIUS * 0.85, 1], [LENS_RADIUS * 1.2, 0]]) {
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2
        verts.push(Math.cos(t) * radius, Math.sin(t) * radius, -0.3, 0, 0, 1, 0.5, 0.5, 1, 1, 1, a)
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      idx.push(0, 1 + i, 1 + j, 1 + i, 1 + n + i, 1 + n + j, 1 + i, 1 + n + j, 1 + j)
    }
    this.addMesh(root, "ProjectorLens", verts, idx, BlendMode.Normal)
  }

  private addMesh(root: SceneObject, name: string, verts: number[], idx: number[], blend: BlendMode): void {
    const builder = createFlatBuilder()
    builder.appendVerticesInterleaved(verts)
    builder.appendIndices(idx)
    builder.updateMesh()
    const o = global.scene.createSceneObject(name)
    o.setParent(root)
    const visual = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    visual.mesh = builder.getMesh()
    const mat = (requireAsset("../../PopUpBook/Materials/PopUpBookBase.mat") as Material).clone()
    // The material's own texture is a red placeholder: plain white instead.
    const white = ProceduralTextureProvider.createWithFormat(1, 1, TextureFormat.RGBA8Unorm)
    ;(white.control as ProceduralTextureProvider).setPixels(0, 0, 1, 1, new Uint8Array([255, 255, 255, 255]))
    mat.mainPass.baseTex = white
    mat.mainPass.blendMode = blend
    mat.mainPass.depthTest = true
    mat.mainPass.depthWrite = false
    mat.mainPass.twoSided = true
    visual.mainMaterial = mat
    visual.setRenderOrder(ORDER)
    this.glow.push(mat.mainPass)
  }
}
