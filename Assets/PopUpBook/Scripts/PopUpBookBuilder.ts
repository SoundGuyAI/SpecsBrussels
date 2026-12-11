/**
 * PopUpBookBuilder: builds the whole book scene under the PopUpBook root at runtime.
 * Owns: Table, BookRoot/BookPose/Pages, leaves, pop-up cards, ShadowWall/ShadowBand/ShadowQuads,
 * optional ZoomCard, TurnTouch and Controllers hosts. Must not: wire controllers (Main does).
 * Called from PopUpBookMain.onAwake; every component it creates awakes inline, so init() calls are safe.
 */
import {
  CARD_H_CM, COVER_CM, LAYOUT, LEAF_COUNT, NAMES, PAGE_CM, UNIT_CM
} from "./PopUpBookSceneContracts"
import {SPREADS, hexColor} from "./PopUpBookSpreadData"
import {boxMesh, gridQuad, toRenderMesh} from "./PopUpBookMeshBuilder"
import {PopUpBookPage} from "./PopUpBookPage"
import {PopUpBookPopUpCard} from "./PopUpBookPopUpCard"
import {PopUpBookShadowQuad} from "./PopUpBookShadowQuad"
import {PopUpBookEndFinale} from "./PopUpBookEndFinale"
import {makeEspressoWallTexture} from "./PopUpBookWallGradient"

export interface BuildOptions {
  material: Material
  textures: {[slot: string]: Texture | null}
  wall: {
    material: Material | null
    texture: Texture | null
    tint: vec4
    intensity: number
    width: number
    height: number
    centerY: number
    softEdge: number
  }
  stackTiltDeg: number
  riseDeg: number
  defaultLeanDeg: number
}

export interface BuiltCard {
  card: PopUpBookPopUpCard
  spread: number
}

export interface BuiltBook {
  bookRoot: SceneObject
  poseRoot: SceneObject
  pages: PopUpBookPage[]
  cards: BuiltCard[]
  zoomCard: SceneObject
  zoomTarget: PopUpBookPopUpCard | null
  controllers: SceneObject
  touch: SceneObject
}

function child(parent: SceneObject, name: string, pos?: vec3): SceneObject {
  const o = global.scene.createSceneObject(name)
  o.setParent(parent)
  if (pos) o.getTransform().setLocalPosition(pos)
  return o
}

function meshObject(parent: SceneObject, name: string, mesh: RenderMesh, mat: Material, order: number): SceneObject {
  const o = child(parent, name)
  const vis = o.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
  vis.mesh = mesh
  vis.mainMaterial = mat
  vis.setRenderOrder(order)
  return o
}

export function buildPopUpBook(root: SceneObject, o: BuildOptions): BuiltBook {
  const flatMat = o.material.clone()
  flatMat.mainPass.baseColor = new vec4(1, 1, 1, 1)

  // Table (dark wood slab).
  const ts = LAYOUT.tableSize
  const table = meshObject(root, NAMES.table, toRenderMesh(boxMesh(ts.x, ts.y, ts.z, hexColor("#3a2616"))), flatMat, 0)
  table.getTransform().setWorldPosition(LAYOUT.tableCenter)

  // Wall light pool: warm lamp light on the real wall, soft edges. Shadow quads cut dark holes in it.
  // Everything about the wall is controlled from PopUpBookMain's inspector (material, texture, tint, size).
  const w = o.wall
  const poolW = w.width
  const poolH = w.height
  const soft = Math.max(0.001, w.softEdge)
  const wallMat = (w.material || flatMat).clone()
  // Default wall look = the Espresso two-layer gradient; your own wallTexture / wallMaterial overrides it.
  if (w.texture) wallMat.mainPass.baseTex = w.texture
  else if (!w.material) wallMat.mainPass.baseTex = makeEspressoWallTexture(poolW / poolH)
  wallMat.mainPass.baseColor = new vec4(1, 1, 1, 1)
  // Draw the wall light over the real room regardless of room depth, always behind the book (order 4 < 10).
  wallMat.mainPass.depthTest = false
  wallMat.mainPass.depthWrite = false
  const pool = meshObject(
    root, NAMES.wall,
    toRenderMesh(gridQuad(poolW, poolH, 24, 12, (x, y) => {
      const ex = Math.min(1, Math.max(0, (poolW / 2 - Math.abs(x)) / soft))
      const ey = Math.min(1, Math.max(0, (poolH / 2 - Math.abs(y)) / soft))
      const k = ex * ey * w.intensity
      return new vec4(w.tint.x * k, w.tint.y * k, w.tint.z * k, k)
    })),
    wallMat, 4
  )
  pool.getTransform().setWorldPosition(new vec3(0, w.centerY, LAYOUT.wallZ))
  const band = child(root, NAMES.band)
  band.getTransform().setWorldPosition(new vec3(0, 5, LAYOUT.bandZ))

  // Book hierarchy: BookRoot (never moves) > BookPose (tilt pivot at near edge) > Pages (spine pivots).
  const bookRoot = child(root, NAMES.book)
  bookRoot.getTransform().setWorldPosition(LAYOUT.bookPosition)
  const half = COVER_CM / 2
  const poseRoot = child(bookRoot, NAMES.pose, new vec3(0, 0, half))
  const pagesRoot = child(poseRoot, NAMES.pages, new vec3(0, 0, -half))

  const pages: PopUpBookPage[] = []
  for (let k = 0; k < LEAF_COUNT; k++) {
    const leaf = child(pagesRoot, "Leaf" + k)
    const page = leaf.createComponent(PopUpBookPage.getTypeName()) as PopUpBookPage
    const isBoard = k === 0
    page.build(
      k, SPREADS[k].right, SPREADS[k + 1].left, isBoard ? COVER_CM : PAGE_CM, isBoard, flatMat, o.stackTiltDeg,
      o.material, o.textures
    )
    pages.push(page)
  }

  const cards: BuiltCard[] = []
  let zoomTarget: PopUpBookPopUpCard | null = null
  for (let s = 0; s < SPREADS.length; s++) {
    for (const def of SPREADS[s].cards) {
      // Right page = front frame of leaf s; left page = back frame of leaf s-1.
      const leafIdx = def.side === "right" ? s : s - 1
      const frame = pages[leafIdx].getFrame(def.side)
      const centerX = def.side === "right" ? PAGE_CM / 2 : -PAGE_CM / 2
      const hingeZ = -PAGE_CM / 2 + def.hinge * UNIT_CM
      const hinge = child(frame, def.id, new vec3(centerX + def.xOffset, 0, hingeZ))
      const card = hinge.createComponent(PopUpBookPopUpCard.getTypeName()) as PopUpBookPopUpCard
      const tex = def.textureSlot ? o.textures[def.textureSlot] || null : null
      card.init(def, def.side, o.material, tex, o.defaultLeanDeg, o.riseDeg, !!def.zoomTarget)
      cards.push({card, spread: s})
      if (def.zoomTarget) zoomTarget = card

      const q = child(band, def.id + "Shadow")
      const sq = q.createComponent(PopUpBookShadowQuad.getTypeName()) as PopUpBookShadowQuad
      const shadowArt = def.shadowSlot ? o.textures[def.shadowSlot] || null : null
      sq.init(card, o.material, LAYOUT.bookPosition.x, shadowArt)
      if (def.finale && shadowArt) {
        // Outside the shadow band: the book's shadow switch-off only touches the band.
        const f = child(root, def.id + "Finale")
        const fin = f.createComponent(PopUpBookEndFinale.getTypeName()) as PopUpBookEndFinale
        fin.init(card, o.material, shadowArt, s)
      }
    }
  }

  // Optional zoom card (kept for CardZoomController; unused unless a spread sets zoomTarget).
  const zs = LAYOUT.zoomSize
  const zoomMat = o.material.clone()
  zoomMat.mainPass.baseColor = new vec4(1, 1, 1, 1)
  const zoomCard = meshObject(
    root, NAMES.zoom,
    toRenderMesh(gridQuad(zs.x, zs.y, 1, 1, () => hexColor("#f4e8d0"))),
    zoomMat, 20
  )
  zoomCard.getTransform().setWorldPosition(LAYOUT.zoomPosition)
  const zt = child(zoomCard, "Text", new vec3(0, 0, 0.1))
  const ztext = zt.createComponent("Component.Text") as Text
  ztext.text = "SHADOW PLAY"
  ztext.size = 56
  ztext.textFill.color = hexColor("#3b2a1f")
  ztext.horizontalAlignment = HorizontalAlignment.Center
  ztext.verticalAlignment = VerticalAlignment.Center
  const zcol = zoomCard.createComponent("Physics.ColliderComponent") as ColliderComponent
  const zbox = Shape.createBoxShape()
  zbox.size = new vec3(zs.x, zs.y, 1)
  zcol.fitVisual = false
  zcol.shape = zbox
  zoomCard.enabled = false

  const touch = child(bookRoot, NAMES.touch, new vec3(0, 6, 0))
  const controllers = child(root, NAMES.controllers)

  print("[PopUpBook] built " + pages.length + " leaves, " + cards.length + " pop-ups (card height " + CARD_H_CM + " cm)")
  return {bookRoot, poseRoot, pages, cards, zoomCard, zoomTarget, controllers, touch}
}
