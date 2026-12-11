/**
 * PopUpBookSpreadData: pure data for the 7 Shadow Play spreads and their pop-ups.
 * Leaf k has front = SPREADS[k].right and back = SPREADS[k+1].left (6 leaves, 7 spreads).
 * Owns: data + colour helpers. Must not: touch the scene.
 *
 * Spread map (agreed page order): Cover → 1 How to play → 2 Truck (Bridge) → 3 Cat → 4 Balloon → 5 Rock Rescue → 6 Bird →
 * The End.
 * Spreads with `levelId` are playable levels; Cover / The End are bookends only.
 */
import {LEAF_COUNT} from "./PopUpBookSceneContracts"

export type Side = "left" | "right"

export interface TextDef {
  text: string
  size: number
  /** Position along page depth in cm, negative = far from the viewer. */
  z: number
  color: string
}

export interface FaceStyle {
  /** Gradient start (far edge for axis z, outer-left for spreadX). */
  a: string
  b: string
  axis: "z" | "spreadX"
  texts?: TextDef[]
  /** A picture lying flat on the face (texture slot), centred, this many cm square (e.g. the cover art). */
  image?: string
  imageCm?: number
}

export interface CardDef {
  id: string
  side: Side
  /** Hinge distance from the page's far edge, in spec units (600 = page). Higher = nearer the viewer. */
  hinge: number
  /** Sideways offset of the hinge from the page centre, cm. */
  xOffset: number
  /** Lean toward the spine in degrees; null = default lean. 0 = straight. */
  lean: number | null
  /** Rotation about the vertical axis in degrees (fans). */
  turn: number
  scale: number
  anchor: "bottom" | "top"
  color: string
  label?: string
  /** When set, the wall shadow uses this text silhouette instead of a blank card shape. */
  shadowLabel?: string
  textureSlot?: string
  zoomTarget?: boolean
  /** Card size in cm; overrides the default 12 x 10 cm x scale (use for 16:9 artwork layers). */
  widthCm?: number
  heightCm?: number
  /** Staggered unfold: this card rises over [riseFrom, riseTo] of the spread's 0..1 rise. Default 0..1. */
  riseFrom?: number
  riseTo?: number
  /** Springy pop past vertical at the end of the rise (0 = none, ~1.2 = gentle). */
  overshoot?: number
  /** Draw order for layered artwork (default 10). Higher = drawn later, nearer the viewer. */
  renderOrder?: number
  /** Wall shadow uses the texture's alpha as its silhouette, at this darkness (0..1). */
  shadowShade?: number
  /** Wall shadow on a back layer: this far (cm) behind the screen, the same size to the eye. Default 0. */
  shadowDepth?: number
  /** Keep this card's wall shadow even when the book's shadows are switched off. */
  castShadow?: boolean
  /** Textured cards: colour multiplied into the texture (e.g. a white cut-out tinted to a paper tone). Default none. */
  tint?: string
  /** Part of the texture shown on the card, in UV (0..1, v up): [u0, v0, u1, v1]. Default whole image. */
  uvRect?: number[]
  /** Extra size factor for this card's wall shadow (1 = same projection as every other pop-up). */
  shadowScale?: number
  /** Wall shadow's sideways place, cm from the middle of the light (default: under the pop-up). */
  shadowX?: number
  /** Texture slot of a picture made for the wall shadow (same size as the card's art), in place of the art. */
  shadowSlot?: string
  /** The End's finale (PopUpBookEndFinale) draws this card's wall shadow, in pieces, instead of the usual one. */
  finale?: boolean
  /** Slides the artwork along the card's own up axis, cm (negative sinks its bottom into the page). */
  liftCm?: number
  /** "inner": hinged at its spine-side edge (the hinge sits on the spine and the card extends outward). */
  pivot?: "inner"
  /**
   * Half of a rigid paper V-fold (one card on each page of the spread, pivot "inner"): the pose controller
   * solves both halves' world pose from the page angles so they always share the crease; hidden while closed.
   */
  vfold?: boolean
  /**
   * V-fold only: how far each half's bottom edge runs off the page's outward direction, degrees (default 15).
   * Bigger = a deeper V (the open piece reads as a V from the front); the crease stays on the spine.
   */
  vfoldDeg?: number
  /** V-fold only: crease toward the front (the halves sweep back) instead of toward the back. */
  vfoldPointsForward?: boolean
  /** V-fold only: halves with the same group (on one spread) pair up; lets a spread have more than one V-fold. */
  vfoldGroup?: string
}

export interface SpreadDef {
  name: string
  /** Playable level id when this spread is a level; undefined for Cover / The End. */
  levelId?: string
  left: FaceStyle | null
  right: FaceStyle | null
  cards: CardDef[]
}

const paper: FaceStyle = {a: "#e8d4b8", b: "#c9a87a", axis: "z"}
/** The cover: deep kraft board with the title art (Cover/cover-art.png, coverart.swift) lying on it. */
const cover: FaceStyle = {a: "#8a5a34", b: "#8a5a34", axis: "z", image: "coverArt", imageCm: 19.6}
const ink = "#3b2a1f"
const flat = (c: string): FaceStyle => ({a: c, b: c, axis: "z"})

function card(
  id: string,
  side: Side,
  hinge: number,
  color: string,
  o: Partial<CardDef> = {}
): CardDef {
  return {
    id,
    side,
    hinge,
    xOffset: 0,
    lean: null,
    turn: 0,
    scale: 1,
    anchor: "bottom",
    color,
    ...o
  }
}

/** Each open page rolls about the spine by this much per leaf stacked beneath it (stackTiltDeg 2.8 x 0.4). */
const STACK_STEP_DEG = 2.8 * 0.4

/**
 * Gutter alignment for any spread: open pages rest tilted by the leaves stacked under them, so
 * a card leans back to true vertical and its bottom drops to the left page's spine height.
 */
function pageFit(spread: number, side: Side, centreX: number): {lean: number; liftCm: number} {
  const d = Math.PI / 180
  const leftRoll = (spread - 1) * STACK_STEP_DEG
  const rightRoll = (LEAF_COUNT - 1 - spread) * STACK_STEP_DEG
  const leftY = 0.2 + (spread - 1) * 0.32
  const rightY = 0.2 + (LEAF_COUNT - 1 - spread) * 0.32
  if (side === "right") return {lean: -rightRoll, liftCm: leftY - (rightY + centreX * Math.sin(rightRoll * d))}
  return {lean: -leftRoll, liftCm: -Math.abs(centreX) * Math.sin(leftRoll * d)}
}


/** Pine cut-outs for the Rock page: white textures tinted per card, lighter further back. */
const TREE_ASPECT: {[slot: string]: number} = {
  rockTreeLarge: 150 / 203,
  rockTreeSmall: 96 / 129,
  rockTreesPairRight: 176 / 206,
  rockTreesPairLeft: 169 / 169
}
const TREE_BACK = "#d2bf94"
const TREE_MID = "#b49a68"
const TREE_FRONT = "#94794f"

interface BookPiece {
  id: string
  slot: string
  side: Side
  /** Centre x in book cm (spine = 0), width and height in cm, bottom raised this far (cm). */
  x: number
  w: number
  h: number
  lift?: number
  hinge: number
  riseFrom: number
  riseTo: number
  order: number
  tint?: string
  mirror?: boolean
  overshoot?: number
  /** Book spread the card is on (default: the Rock page). */
  spread?: number
  /** Part of the texture shown, [u0, v0, u1, v1] (default whole; mirror flips it). */
  uv?: number[]
}

/** One cut-out card, its foot on the page (or raised by lift), levelled against the page's stack tilt. */
function bookPiece(p: BookPiece): CardDef {
  const fit = pageFit(p.spread === undefined ? ROCK_SPREAD : p.spread, p.side, p.x)
  return card(p.id, p.side, p.hinge, "#ffffff", {
    lean: fit.lean,
    liftCm: fit.liftCm + (p.lift || 0),
    xOffset: p.x - (p.side === "right" ? 10 : -10),
    textureSlot: p.slot,
    tint: p.tint,
    uvRect: p.uv ? p.uv : p.mirror ? [1, 0, 0, 1] : undefined,
    widthCm: p.w,
    heightCm: p.h,
    riseFrom: p.riseFrom,
    riseTo: p.riseTo,
    overshoot: p.overshoot,
    renderOrder: p.order,
    castShadow: false
  })
}

function tree(id: string, slot: string, side: Side, x: number, h: number, hinge: number, riseFrom: number,
  riseTo: number, tint: string, order: number, mirror = false): CardDef {
  return bookPiece({id, slot, side, x, w: h * TREE_ASPECT[slot], h, hinge, riseFrom, riseTo, order, tint, mirror})
}

/**
 * Rock Rescue page (spread 5), a diorama across the open book: a big cliff filling most of the left page, a forest at the spine between cliff and village, the near village large on the right
 * page with the far village behind, and pines framing the right front corner. Cut-out sizes in cm; every card
 * stays inside its page and keeps hinge >= 30 x (height + lift) so it folds flat inside the closed book.
 * Unfolds back to front: far village and back pines, near village, cliff, then the front pines.
 */
const ROCK_SPREAD = 5
const CLIFF_W = 16
const CLIFF_H = (CLIFF_W * 656) / 583
const CLIFF_X0 = -19.5
/** Cliff art px -> cm on the book (01-cliff.png is 583 x 656). */
const CLIFF_K = CLIFF_W / 583

function rockDiorama(): CardDef[] {
  return [
    // Back: the far village and pines behind the village.
    bookPiece({id: "RockHousesFar", slot: "rockHousesFar", side: "right", x: 15.5, w: 6.8, h: (6.8 * 209) / 445,
      hinge: 150, riseFrom: 0, riseTo: 0.35, order: 10}),
    tree("RockTreeFarR", "rockTreeSmall", "right", 19, 2.4, 110, 0, 0.35, TREE_BACK, 9),
    tree("RockTreesBehindVillage", "rockTreesPairRight", "right", 3.5, 5, 230, 0.1, 0.45, TREE_BACK, 10),
    // Middle: the near village, the page's focal point (14.1 cm wide, 8.5 cm tall: hinge 330 = 11 cm).
    bookPiece({id: "RockHousesNear", slot: "rockHousesNear", side: "right", x: 7.8, w: 14.1, h: (14.1 * 301) / 501,
      hinge: 330, riseFrom: 0.15, riseTo: 0.5, order: 11}),
    // The forest at the spine, between cliff and village.
    tree("RockTreesSpineR", "rockTreesPairLeft", "right", 1.9, 3.4, 450, 0.4, 0.7, TREE_MID, 12),
    // The big cliff: front of the left page (18 cm tall: hinge 565 = 18.8 cm).
    bookPiece({id: "RockCliff", slot: "rockCliff", side: "left", x: CLIFF_X0 + CLIFF_W / 2, w: CLIFF_W, h: CLIFF_H,
      hinge: 565, riseFrom: 0.3, riseTo: 0.7, order: 13}),
    // Front: pines at the spine and framing the right front corner, up last.
    tree("RockTreeSpineL", "rockTreeLarge", "left", -2.4, 5.6, 590, 0.55, 0.8, TREE_FRONT, 14),
    tree("RockTreeSpineL2", "rockTreeSmall", "left", -4.9, 3, 595, 0.58, 0.82, TREE_FRONT, 14, true),
    tree("RockTreesCornerMid", "rockTreesPairRight", "right", 15, 3.6, 520, 0.5, 0.78, TREE_MID, 13, true),
    tree("RockTreeCornerSmall", "rockTreeSmall", "right", 12.5, 2.6, 560, 0.58, 0.82, TREE_FRONT, 14),
    tree("RockTreeCorner", "rockTreeLarge", "right", 18, 5, 580, 0.55, 0.8, TREE_FRONT, 14)
  ]
}

/**
 * Cat page (spread 3): a layered landscape across both pages with the grumpy cat as a V-fold in the middle,
 * cardboard cut-outs (Cat Scene/Book, baked from the Cat Scene silhouettes) in the Rock page's kraft palette,
 * lighter further back. No rain on the book: CatLevel draws the rain on the wall. Every layer spans BOTH pages,
 * split at the spine into a left and a right card on one hinge line (pageFit levels them so they meet at the
 * gutter); each stays inside its page and keeps hinge >= 30 x height so it folds flat in the closed book.
 * Unfolds back to front: hills, trees, grass, the front hill, then the cat on its crest.
 */
const CAT_SPREAD = 3

/**
 * The right page rides higher than the left on the unturned leaves (by this much at the spine, cm). Pieces split
 * at the spine hang from the left page's height there, so their right halves' bottom strip sinks into the right
 * page; trimming the same strip off the left halves (and raising them by as much) keeps the halves level.
 */
function spineStep(spread: number): number {
  return Math.max(0, -pageFit(spread, "right", 0).liftCm)
}

interface SceneLayer {
  spread: number
  id: string
  slot: string
  /** The art's size in px (the layer is sceneW wide, height to scale). */
  artW: number
  artH: number
  sceneW: number
  hinge: number
  riseFrom: number
  riseTo: number
  order: number
}

/**
 * One landscape layer split at the spine into a left-page and a right-page card that meet level there.
 * Right page higher (early spreads): the right half sinks into its page, so the left half is trimmed to match.
 * Left page higher (late spreads): both halves rest at the right page's height and the left half's solid base sinks
 * into its page (the art needs a solid base at least that deep).
 */
function sceneLayer(l: SceneLayer): CardDef[] {
  const half = l.sceneW / 2
  const h = (l.sceneW * l.artH) / l.artW
  const step = spineStep(l.spread)
  const down = Math.max(0, pageFit(l.spread, "right", 0).liftCm)
  const common = {slot: l.slot, hinge: l.hinge, riseFrom: l.riseFrom, riseTo: l.riseTo, order: l.order,
    spread: l.spread, w: half}
  return [
    bookPiece({...common, id: l.id + "L", side: "left", x: -half / 2, h: h - step, lift: step - down,
      uv: [0, step / h, 0.5, 1]}),
    bookPiece({...common, id: l.id + "R", side: "right", x: half / 2, h, lift: -down, uv: [0.5, 0, 1, 1]})
  ]
}

interface Figure {
  spread: number
  id: string
  slot: string
  artW: number
  artH: number
  /** Width on the book, cm. */
  w: number
  hinge: number
  /** V angle, degrees (crease at the back on the spine, halves coming forward). */
  vfoldDeg: number
  /** Raises the figure onto the ground it stands on, cm above the page at the spine. */
  onGround: number
  order: number
}

/** A figure as a rigid V-fold split at its centre column, crease on the spine; its halves meet level there. */
function figureVFold(f: Figure): CardDef[] {
  const h = (f.w * f.artH) / f.artW
  const step = spineStep(f.spread)
  const sides: Side[] = ["left", "right"]
  return sides.map((side) =>
    card(f.id + (side === "left" ? "L" : "R"), side, f.hinge, "#ffffff", {
      lean: 0,
      xOffset: side === "right" ? -10 : 10,
      pivot: "inner",
      vfold: true,
      vfoldGroup: f.id,
      vfoldDeg: f.vfoldDeg,
      textureSlot: f.slot,
      uvRect: side === "left" ? [0, step / h, 0.5, 1] : [0.5, 0, 1, 1],
      widthCm: f.w / 2,
      heightCm: side === "left" ? h - step : h,
      liftCm: f.onGround + (side === "left" ? step : 0),
      renderOrder: f.order,
      castShadow: false
    })
  )
}

/** Landscape width across the open book, cm (19 cm on each page). */
const SCENE_W = 38

/**
 * The Cat page's cat (cat-book-cat.png, 475 x 380 px, 8 cm wide): a 30 deg V-fold sitting on the crest of the
 * front hill (3.6 cm above the page at the spine), 1.7 cm in front of that hill's card so the fold never reaches
 * into it; the V's forward reach (4 cm x sin 30 = 2 cm) stays inside the page.
 */
const CAT_FRONT_HILL_HINGE = 470

function catDiorama(): CardDef[] {
  const layer = (id: string, slot: string, artW: number, artH: number, hinge: number, riseFrom: number,
    riseTo: number, order: number) =>
    sceneLayer({spread: CAT_SPREAD, id, slot, artW, artH, sceneW: SCENE_W, hinge, riseFrom, riseTo, order})
  return [
    // Hills with little pines at the back (6.8 cm tall: hinge 210 = 7 cm).
    ...layer("CatDistant", "catDistant", 1673, 298, 210, 0, 0.35, 10),
    // The tall pines (11.9 cm: hinge 365 = 12.2 cm).
    ...layer("CatMid", "catMid", 1533, 480, 365, 0.1, 0.45, 11),
    // Grass with the mushroom and plants (7 cm), just in front of the pines.
    ...layer("CatGround", "catGround", 1272, 235, 400, 0.2, 0.55, 12),
    // The front hill: grass tufts on a strip of solid ground (6.2 cm), well in from the front edge (clear of the
    // stacked leaves' edges); the solid base is what sinks on the higher right page, so the tufts stay whole.
    ...layer("CatForeground", "catForeground", 1393, 225, CAT_FRONT_HILL_HINGE, 0.3, 0.65, 14),
    // The cat on the crest of the front hill, folding as a V in the middle of the book.
    ...figureVFold({spread: CAT_SPREAD, id: "CatCat", slot: "catCat", artW: 475, artH: 380, w: 8,
      hinge: CAT_FRONT_HILL_HINGE + 50, vfoldDeg: 30, onGround: 3.6, order: 15})
  ]
}

/**
 * Balloon page (spread 4): the wall game's scene as cardboard cut-outs (Balloon Scene/Book) in the same kraft
 * palette. The tree stands at the back left with its leafy branch reaching over the scene (as in the wall's top
 * left); the meadow (grass, bushes, the mound and mushrooms) spans both pages; the cat looking up at the balloons
 * sits on the grass in the middle as a V-fold. No balloons, gift or clouds on the book: BalloonLevel draws them.
 * On this spread both pages sit at the same height, so nothing steps at the spine.
 * Unfolds: the meadow, the tree, then the cat.
 */
const BALLOON_SPREAD = 4
const BALLOON_TREE_H = 14.5
const BALLOON_MEADOW_HINGE = 400

function balloonDiorama(): CardDef[] {
  const treeW = (BALLOON_TREE_H * 840) / 900
  return [
    // The tree (840 x 900 px, 13.5 x 14.5 cm): its trunk on the left page's outer edge, standing just in front of
    // the meadow, the branch reaching over the scene (hinge 445 = 14.8 cm >= its height).
    bookPiece({id: "BalloonTree", slot: "balloonTree", side: "left", spread: BALLOON_SPREAD, x: -19.4 + treeW / 2,
      w: treeW, h: BALLOON_TREE_H, hinge: 445, riseFrom: 0.2, riseTo: 0.6, order: 13}),
    // The meadow (1396 x 200 px, 5.4 cm), across both pages.
    ...sceneLayer({spread: BALLOON_SPREAD, id: "BalloonGround", slot: "balloonGround", artW: 1396, artH: 200,
      sceneW: SCENE_W, hinge: BALLOON_MEADOW_HINGE, riseFrom: 0.15, riseTo: 0.5, order: 11}),
    // The cat (514 x 482 px, 7.5 cm wide) on the grass at the dip in the middle (0.85 cm above the page), looking
    // up at the balloons: a 30 deg V-fold 1.7 cm in front of the meadow.
    ...figureVFold({spread: BALLOON_SPREAD, id: "BalloonCat", slot: "balloonCat", artW: 514, artH: 482, w: 7.5,
      hinge: BALLOON_MEADOW_HINGE + 50, vfoldDeg: 30, onGround: 0.85, order: 12})
  ]
}

/**
 * Bridge page (spread 2), the wall game's scene as paper cut-outs (Truck Scene/Book, baked from the shapes
 * BridgeLevel draws): two cliffs with the gap at the spine, the van with the cat at the wheel on the left cliff,
 * the finish flag on the right one, the sea between (one V-fold across the spine), a cloud and gulls above.
 * Cut-out sizes in cm; every card stays inside its page and keeps hinge >= 30 x (height + lift) so it folds flat
 * inside the closed book.
 * Unfolds back to front: sea, sky, cliffs, then the van and the flag pop up on the cliff tops.
 */
const BRIDGE_SPREAD = 2
const BRIDGE_CLIFF_W = 13
const BRIDGE_CLIFF_H = 8
/** Cliff top (the grass lip, cm above the page), where the van and the flag stand. */
const BRIDGE_TOP = 7.85
const BRIDGE_VAN_W = 5.2

function bridgePiece(p: BookPiece): CardDef {
  return bookPiece({...p, spread: BRIDGE_SPREAD})
}

/**
 * The sea, two rows of waves (Truck Scene/Book/bridge-book-sea-far.png 22 x 4.4 cm, -near.png 22 x 3 cm), each
 * one piece folded as its own V across the spine, crease toward the front and the halves sweeping back at 30 deg.
 * Outer ends 11 x cos 30 = 9.5 cm out, tucked behind the cliffs (faces at 6.6 cm) so there's no gap at the sides,
 * and 11 x sin 30 = 5.5 cm = 165 units behind the crease (far row crease 250: ends at 85, still on the page).
 * The far row's crease stands in front of the pages' back edge and hides it: on this spread the right page rides
 * higher on the unturned leaves, so the two back edges make a visible step in the gap.
 */
const BRIDGE_SEA_W = 22
const BRIDGE_SEA_VFOLD_DEG = 30

function bridgeSeaRow(id: string, slot: string, h: number, hinge: number, order: number): CardDef[] {
  // Both halves hang from the lower (left) spine hinge, so the right half's bottom strip sinks into its page,
  // which rides this much higher on the unturned leaves. Trim the same strip off the left half's bottom (and lift
  // it by as much) so the two bottoms meet level at the spine instead of making a step.
  const step = Math.max(0, -pageFit(BRIDGE_SPREAD, "right", 0).liftCm)
  const v0 = step / h
  const sides: Side[] = ["left", "right"]
  return sides.map((side) =>
    card(id + (side === "left" ? "L" : "R"), side, hinge, "#ffffff", {
      lean: 0,
      xOffset: side === "right" ? -10 : 10,
      pivot: "inner",
      vfold: true,
      vfoldDeg: BRIDGE_SEA_VFOLD_DEG,
      vfoldPointsForward: true,
      vfoldGroup: id,
      textureSlot: slot,
      uvRect: side === "left" ? [0, v0, 0.5, 1] : [0.5, 0, 1, 1],
      widthCm: BRIDGE_SEA_W / 2,
      heightCm: side === "left" ? h - step : h,
      liftCm: side === "left" ? step : undefined,
      renderOrder: order,
      castShadow: false
    })
  )
}

function bridgeDiorama(): CardDef[] {
  const cliffX = 19.6 - BRIDGE_CLIFF_W / 2
  return [
    // Back: the sea, two rows of waves, each a V-fold across the spine pointing toward the front (the far row
    // hides the pages' stepped back edge).
    ...bridgeSeaRow("BridgeSeaFar", "bridgeSeaFar", 4.4, 250, 10),
    ...bridgeSeaRow("BridgeSeaNear", "bridgeSeaNear", 3, 350, 11),
    // Sky above the gap: a cloud and two gulls, raised on clear stalks.
    bridgePiece({id: "BridgeCloud", slot: "bridgeCloud", side: "left", x: -4, w: 5.2, h: 2.6, lift: 8.5,
      hinge: 340, riseFrom: 0.2, riseTo: 0.5, order: 12}),
    bridgePiece({id: "BridgeGulls", slot: "bridgeGulls", side: "right", x: 5.5, w: 4.4, h: 1.6, lift: 10.5,
      hinge: 370, riseFrom: 0.25, riseTo: 0.55, order: 12}),
    // The two cliffs, gap sides facing the spine (8 cm tall: hinge 400 = 13.3 cm).
    bridgePiece({id: "BridgeCliffL", slot: "bridgeCliff", side: "left", x: -cliffX, w: BRIDGE_CLIFF_W,
      h: BRIDGE_CLIFF_H, hinge: 400, riseFrom: 0.3, riseTo: 0.7, order: 13}),
    bridgePiece({id: "BridgeCliffR", slot: "bridgeCliff", side: "right", x: cliffX, w: BRIDGE_CLIFF_W,
      h: BRIDGE_CLIFF_H, hinge: 400, riseFrom: 0.3, riseTo: 0.7, order: 13, mirror: true}),
    // On the cliff tops, popping up last: the van waiting on the left, the flag (the finish) on the right.
    bridgePiece({id: "BridgeVan", slot: "bridgeVan", side: "left", x: -14.5, w: BRIDGE_VAN_W,
      h: (BRIDGE_VAN_W * 491) / 946, lift: BRIDGE_TOP, hinge: 410, riseFrom: 0.55, riseTo: 0.85, order: 14,
      overshoot: 1.5}),
    bridgePiece({id: "BridgeFlag", slot: "bridgeFlag", side: "right", x: 12.8, w: 2.18, h: 4.2, lift: BRIDGE_TOP,
      hinge: 410, riseFrom: 0.58, riseTo: 0.88, order: 14, overshoot: 1.5})
  ]
}

/**
 * Bird page (spread 6): a cardboard town in two rows across both pages (Bird Scene/Book), the shapes BirdLevel
 * scrolls along the bottom of the wall: tall blocks with water towers and aerials behind, houses with pitched roofs
 * and chimneys and round trees in front, windows and doors cut out. No birds, hawk or clouds on the book: BirdLevel
 * draws them. Each strip has a 2.2 cm solid base, which sinks into the higher left page at the spine.
 */
const BIRD_SPREAD = 6

function birdDiorama(): CardDef[] {
  return [
    // The tall blocks (1140 x 378 px, 12.6 cm: hinge 385 = 12.8 cm), lighter, behind.
    ...sceneLayer({spread: BIRD_SPREAD, id: "BirdCityBack", slot: "birdCityBack", artW: 1140, artH: 378,
      sceneW: SCENE_W, hinge: 385, riseFrom: 0, riseTo: 0.4, order: 10}),
    // The houses and trees (1140 x 258 px, 8.6 cm), darker, in front.
    ...sceneLayer({spread: BIRD_SPREAD, id: "BirdCityFront", slot: "birdCityFront", artW: 1140, artH: 258,
      sceneW: SCENE_W, hinge: 480, riseFrom: 0.2, riseTo: 0.6, order: 11})
  ]
}

/**
 * How to play (spread 1, right after the cover): the pitch deck's "How it works" as cardboard pop-ups (Cover/howto-*).
 * Left page: the deck's illustration in pieces: the desk lamp, its red beam, a hand held in it, and the hand's big
 * shadow on a glowing screen. Right page:
 * the title card and three numbered steps. Cards here stand on their own page (none crosses the spine), so they take
 * the page's lean but not the spine-matching lift. hinge >= 30 x (height + lift) keeps each inside the closed book.
 * Pops up as the page opens, each piece springing past upright and settling: the screen and the beam, the title and
 * the lamp, the hand, then the three steps one after another.
 */
const HOWTO_SPREAD = 1
/** The lamp's and the name's wall shadows are on the layer just behind the play one: how dark (0..1), and cm behind the screen. */
const HOWTO_SHADOW_SHADE = 0.2
const HOWTO_SHADOW_DEPTH = 12

interface HowToPiece {
  id: string
  /** Spread the piece stands on (default How to play). */
  spread?: number
  slot: string
  side: Side
  /** Centre x in book cm (spine = 0), size in cm, bottom raised this far (cm). */
  x: number
  w: number
  h: number
  lift?: number
  hinge: number
  riseFrom: number
  riseTo: number
  order: number
  /** Springs past upright as it pops up, then settles (easeOutBack strength). */
  overshoot?: number
  /** Throws its silhouette on the wall like the level pop-ups (the texture's alpha, at shadowShade darkness). */
  wallShadow?: boolean
  /** Its wall shadow is on the paler layer just behind the play one (the hands). */
  backLayer?: boolean
  /** Wall shadow size, times the usual (default 1), and its place on the wall (cm from the middle). */
  shadowScale?: number
  shadowX?: number
  /** Picture for the wall shadow (texture slot), in place of the pop-up's own art. */
  shadowSlot?: string
  finale?: boolean
}

function howToPiece(p: HowToPiece): CardDef {
  const fit = pageFit(p.spread === undefined ? HOWTO_SPREAD : p.spread, p.side, p.x)
  return card(p.id, p.side, p.hinge, "#ffffff", {
    lean: fit.lean,
    liftCm: (p.side === "left" ? fit.liftCm : 0) + (p.lift || 0),
    xOffset: p.x - (p.side === "right" ? 10 : -10),
    textureSlot: p.slot,
    widthCm: p.w,
    heightCm: p.h,
    riseFrom: p.riseFrom,
    riseTo: p.riseTo,
    overshoot: p.overshoot,
    renderOrder: p.order,
    shadowShade: p.wallShadow ? (p.backLayer ? HOWTO_SHADOW_SHADE : 0.85) : undefined,
    shadowDepth: p.wallShadow && p.backLayer ? HOWTO_SHADOW_DEPTH : undefined,
    shadowScale: p.shadowScale,
    shadowX: p.shadowX,
    shadowSlot: p.shadowSlot,
    finale: p.finale,
    castShadow: !!p.wallShadow
  })
}

/** The slide's illustration (deck image3, 1500 x 1000 px) to book cm: its 1428 px span across 19.4 cm of page. */
const HOWTO_CM_PER_PX = 19.4 / 1428
/** Book x (cm) of a slide pixel column: px 40 at the left page's outer edge. */
function howToX(px: number): number {
  return -19.6 + (px - 40) * HOWTO_CM_PER_PX
}

function howToDiorama(): CardDef[] {
  return [
    // Left: the glowing screen with the hand's shadow (cut from the pitch deck's "How it works" slide, deckcut.py)
    // stands by the spine; a copper desk lamp at the outer edge shines a glow beam onto it, with the hand in the beam.
    howToPiece({id: "HowToShadow", slot: "howtoShadow", side: "left", x: howToX(1240), w: 456 * HOWTO_CM_PER_PX,
      h: 786 * HOWTO_CM_PER_PX, hinge: 330, riseFrom: 0.05, riseTo: 0.45, order: 10, overshoot: 1.2}),
    // The copper desk lamp (as in the portfolio pop-up book: Cover/howto-lamp.png, lampbeam.swift) stands on the page
    // at the outer edge (8.5 x 8.9 cm) and throws its shadow on the wall; its mouth is 5.06 cm up at x -12.2.
    howToPiece({id: "HowToLamp", slot: "howtoLamp", side: "left", x: -15.25, w: 387 * 0.022, h: 405 * 0.022,
      hinge: 370, riseFrom: 0.1, riseTo: 0.5, order: 12, overshoot: 1.6, wallShadow: true, backLayer: true}),
    // The glow beam from the lamp's mouth to the screen's left edge (5.9 x 10 cm, Cover/howto-beam.png).
    howToPiece({id: "HowToBeam", slot: "howtoBeam", side: "left", x: -9.25, w: 5.9, h: 10, hinge: 345,
      riseFrom: 0.3, riseTo: 0.65, order: 11, overshoot: 1.2}),
    // The hand, held in the beam between the lamp and the screen.
    howToPiece({id: "HowToHand", slot: "howtoHand", side: "left", x: -9.3, w: 215 * HOWTO_CM_PER_PX,
      h: 200 * HOWTO_CM_PER_PX, lift: 3.85, hinge: 355, riseFrom: 0.45, riseTo: 0.8, order: 12, overshoot: 1.6}),
    // Right: the title, die-cut around its letters (15 x 4.6 cm, cropped to its outline so it stands on the page),
    // at the back; the three steps along the front edge, clear of it. Everything springs up as the page opens:
    // the title first, then the steps one after another.
    howToPiece({id: "HowToTitle", slot: "howtoTitle", side: "right", x: 10, w: 15, h: (15 * 431) / 1407, hinge: 250,
      riseFrom: 0.2, riseTo: 0.6, order: 10, overshoot: 1.7, wallShadow: true, backLayer: true}),
    howToPiece({id: "HowToStep1", slot: "howtoStep1", side: "right", x: 3.9, w: 4.6, h: 4, hinge: 540,
      riseFrom: 0.45, riseTo: 0.75, order: 12, overshoot: 1.5}),
    howToPiece({id: "HowToStep2", slot: "howtoStep2", side: "right", x: 10, w: 4.6, h: 4, hinge: 540,
      riseFrom: 0.52, riseTo: 0.82, order: 12, overshoot: 1.5}),
    howToPiece({id: "HowToStep3", slot: "howtoStep3", side: "right", x: 16.1, w: 4.6, h: 4, hinge: 540,
      riseFrom: 0.59, riseTo: 0.89, order: 12, overshoot: 1.5})
  ]
}

/** The End spread (left page only): THE END die-cut over the team's paper-doll chain, one pop-up. */
const END_SPREAD = 7

function endDiorama(): CardDef[] {
  return [
    // Cover/end-art.png (endart.swift): the team hand in hand (the portfolio pop-up book's dolls), each name cut out
    // of the ribbon at their feet so it reads in the wall shadow, and THE END resting on their heads. 14 cm wide;
    // 8 px of transparent padding all round, so the wrapping texture doesn't bleed an edge line.
    howToPiece({id: "EndTeam", slot: "endArt", spread: END_SPREAD, side: "left", x: -10, w: 14, h: (14 * 2535) / 3016,
      // Raised so the name ribbon clears the last page, which slopes down with the page stack.
      lift: 1.3, hinge: 420, riseFrom: 0.15, riseTo: 0.6, order: 10, overshoot: 1.6,
      // Its wall shadow is the finale's (PopUpBookEndFinale): big, in the middle of the light, from its own picture
      // (Cover/end-shadow.png: plain spaced letters and big names, so they read on the wall), and two seconds after
      // the page opens a rock rolls in and scatters the team.
      finale: true, shadowScale: 2.2, shadowX: 9, shadowSlot: "endShadow"})
  ]
}

export const SPREADS: SpreadDef[] = [
  {
    name: "Cover",
    left: null,
    right: cover,
    cards: []
  },
  {
    // Page 1: how to play, the pitch deck's "How it works" as pop-ups (see howToDiorama).
    name: "How to play",
    left: flat("#ece6dc"),
    right: flat("#ece6dc"),
    cards: howToDiorama()
  },
  {
    name: "Bridge",
    levelId: "bridge",
    left: flat("#f0e2cc"),
    right: flat("#f0e2cc"),
    // Page 2: the wall game's scene as a paper diorama (see bridgeDiorama). Playable: BridgeLevel draws the
    // wall, so these don't cast shadows.
    cards: bridgeDiorama()
  },
  {
    // Page 2, after the truck: the grumpy wet cat in a misty meadow (Assets/Puzzles layers). Playable: CatLevel
    // draws the screen (rain, the cat, lightning) on the wall, so these pop-ups don't cast their own shadows.
    name: "Cat",
    levelId: "cat",
    // The landscape fills both pages, so no page text (it would hide behind the standing layers).
    left: flat("#ece6dc"),
    right: flat("#ece6dc"),
    // Page 3: the landscape and the V-fold cat as cardboard (see catDiorama). Playable: CatLevel draws the
    // wall (rain, the cat, lightning), so these don't cast shadows.
    cards: catDiorama()
  },
  {
    name: "Balloon",
    levelId: "balloon",
    left: flat("#ece6dc"),
    right: flat("#ece6dc"),
    // Page 4: the tree, the meadow and the cat as cardboard (see balloonDiorama). Playable: BalloonLevel draws
    // the wall (balloons, gift, clouds), so these don't cast shadows.
    cards: balloonDiorama()
  },
  {
    name: "Rock Rescue",
    levelId: "rock",
    left: flat("#ece4d8"),
    right: flat("#ece4d8"),
    // Page 5: one diorama across both pages, laid out like the wall game (RockLevel): the cliff on the left page,
    // a forest at the spine, the village on the right page. Paper cut-outs (Rock Scene/Book), far houses and
    // trees lighter than the near ones. Playable: RockLevel draws the wall, so these don't cast shadows. Unfolds
    // back to front.
    cards: rockDiorama()
  },
  {
    name: "Bird",
    levelId: "bird",
    left: flat("#ece6dc"),
    right: flat("#ece6dc"),
    // Page 6: the town as cardboard (see birdDiorama). Playable: BirdLevel draws the wall (the birds, the hawk,
    // the clouds), so these don't cast shadows.
    cards: birdDiorama()
  },
  {
    name: "The End",
    left: {
      ...paper,
      texts: [
        {text: "Thanks for lending a hand", size: 40, z: 5.5, color: "#9c3a1a"},
        {text: "TURN BACK TO REPLAY", size: 26, z: 8, color: ink}
      ]
    },
    right: null,
    cards: endDiorama()
  }
]

/** Playable levels in book order (excludes Cover / The End). */
export function levelSpreads(): SpreadDef[] {
  return SPREADS.filter((s) => !!s.levelId)
}

export function spreadByLevelId(levelId: string): SpreadDef | null {
  for (let i = 0; i < SPREADS.length; i++) {
    if (SPREADS[i].levelId === levelId) return SPREADS[i]
  }
  return null
}

export function spreadIndexForLevel(levelId: string): number {
  for (let i = 0; i < SPREADS.length; i++) {
    if (SPREADS[i].levelId === levelId) return i
  }
  return -1
}

export function hexColor(h: string, a: number = 1): vec4 {
  const n = parseInt(h.slice(1), 16)
  return new vec4(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a)
}

export function lerpColor(a: vec4, b: vec4, t: number): vec4 {
  return new vec4(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, 1)
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x
}

/**
 * How far book surfaces (pages, cover, pop-up cards) are lifted toward white, 0..1. Specs has an additive,
 * see-through display: dark and mid tones let the room show through, so a brighter book reads as solid.
 * Text ink is not lifted (it stays readable).
 */
export const SPECS_SOLID_LIFT = 0.4

/** Lifts a colour toward white by SPECS_SOLID_LIFT (alpha unchanged). */
export function solidColor(c: vec4): vec4 {
  const k = 1 - SPECS_SOLID_LIFT
  return new vec4(1 - (1 - c.x) * k, 1 - (1 - c.y) * k, 1 - (1 - c.z) * k, c.w)
}

/** Colour of a page face at (x = distance from spine, z = page depth coordinate). */
export function faceColorAt(style: FaceStyle, side: Side, x: number, z: number, depth: number): vec4 {
  const t =
    style.axis === "z" ? clamp01((z + depth / 2) / depth) : clamp01(side === "right" ? 0.5 + x / 40 : 0.5 - x / 40)
  return solidColor(lerpColor(hexColor(style.a), hexColor(style.b), t))
}
