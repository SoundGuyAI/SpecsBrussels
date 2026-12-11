/**
 * PopUpBookSpreadData: pure data for the 7 Shadow Play spreads and their pop-ups.
 * Leaf k has front = SPREADS[k].right and back = SPREADS[k+1].left (6 leaves, 7 spreads).
 * Owns: data + colour helpers. Must not: touch the scene.
 *
 * Spread map (agreed page order): Cover → 1 Truck (Bridge) → 2 Cat → 3 Balloon → 4 Rock Rescue → 5 Bird → The End.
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
  /** Keep this card's wall shadow even when the book's shadows are switched off. */
  castShadow?: boolean
  /** Textured cards: colour multiplied into the texture (e.g. a white cut-out tinted to a paper tone). Default none. */
  tint?: string
  /** Part of the texture shown on the card, in UV (0..1, v up): [u0, v0, u1, v1]. Default whole image. */
  uvRect?: number[]
  /** Extra size factor for this card's wall shadow (1 = same projection as every other pop-up). */
  shadowScale?: number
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
const cover: FaceStyle = {a: "#d4a574", b: "#a8794d", axis: "z"}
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

/**
 * Cat page diorama (Assets/Puzzles art, 1280 x 720, all layers share one frame).
 * Every layer spans BOTH pages: it is cut at the cat's centre (CAT_CUT) into a left card and a right card
 * on the same hinge line, so the halves meet at the spine and the cat stands in the middle of the book.
 * Each card shows only the layer's visible rows (uvRect), so its height is just the artwork.
 * Layers unfold back to front and cast their own silhouettes on the wall, lighter further back (mist).
 */
const ART_W = 1280
const ART_H = 720
/** Cat's centre column in 04-cat.png: the spine of the book. */
const CAT_CUT = 658.5 / ART_W
/** Width of the full landscape across the open book, cm (pages are 20 cm each). */
const SCENE_W = 34
/**
 * Wall shadow size for the Cat page silhouettes, relative to the other pop-ups. 1.2 casts the 34 cm scene
 * ~73 cm wide: about 78% of the lit part of the wall (the light pool is ~94 cm wide where it is half-bright).
 */
const CAT_SHADOW_SCALE = 1.2

/**
 * Gutter alignment. Open pages rest at the stack pose from PopUpBookPage.setTurn: each leaf rolls about the
 * spine by stackStep = stackTiltDeg (PopUpBookMain, 2.8) * 0.4 per leaf beneath it, and its spine edge sits at
 * 0.2 + n * 0.32 cm. On the Cat spread the right page (leaf CAT_SPREAD) rolls (LEAF_COUNT - 1 - CAT_SPREAD) steps and
 * sits higher than the left page (leaf CAT_SPREAD - 1, fewer leaves under it). Each half leans
 * back to true vertical, and liftCm drops its bottom edge to the left page's spine height, so the halves meet
 * flush at the gutter (the right halves' lowest strip tucks under their page, which hides it).
 * Keep in sync if stackTiltDeg, LEAF_COUNT or the Cat spread's index change.
 */
const CAT_SPREAD = 2
const STACK_STEP_DEG = 2.8 * 0.4
const LEFT_ROLL_DEG = (CAT_SPREAD - 1) * STACK_STEP_DEG
const RIGHT_ROLL_DEG = (LEAF_COUNT - 1 - CAT_SPREAD) * STACK_STEP_DEG
const LEFT_SPINE_Y = 0.2 + (CAT_SPREAD - 1) * 0.32
const RIGHT_SPINE_Y = 0.2 + (LEAF_COUNT - 1 - CAT_SPREAD) * 0.32

function gutterFit(side: Side, centreX: number): {lean: number; liftCm: number} {
  const d = Math.PI / 180
  if (side === "right") {
    return {lean: -RIGHT_ROLL_DEG, liftCm: LEFT_SPINE_Y - (RIGHT_SPINE_Y + centreX * Math.sin(RIGHT_ROLL_DEG * d))}
  }
  return {lean: -LEFT_ROLL_DEG, liftCm: -Math.abs(centreX) * Math.sin(LEFT_ROLL_DEG * d)}
}

interface LayerSpec {
  id: string
  slot: string
  /** Visible part of the art in image pixels (x from the left, y from the top). */
  px: [number, number, number, number]
  /** Cm per image pixel. */
  cmPerPx: number
  hinge: number
  riseFrom: number
  riseTo: number
  order: number
  shade: number
  overshoot?: number
}

/** Splits one layer at the spine into a left-page card and a right-page card. */
function spreadLayer(l: LayerSpec): CardDef[] {
  const [x0, y0, x1, y1] = l.px
  const cut = CAT_CUT * ART_W
  const v0 = 1 - y1 / ART_H
  const v1 = 1 - y0 / ART_H
  const heightCm = (y1 - y0) * l.cmPerPx
  const halves: [Side, number, number][] = [["left", x0, cut], ["right", cut, x1]]
  const out: CardDef[] = []
  for (const [side, a, b] of halves) {
    if (b - a < 1) continue
    const widthCm = (b - a) * l.cmPerPx
    // Card centre in book space: the cut column sits on the spine (x = 0).
    const centreX = ((a + b) / 2 - cut) * l.cmPerPx
    out.push(
      card(l.id + (side === "left" ? "L" : "R"), side, l.hinge, "#ffffff", {
        ...gutterFit(side, centreX),
        xOffset: centreX - (side === "right" ? 10 : -10),
        textureSlot: l.slot,
        uvRect: [a / ART_W, v0, b / ART_W, v1],
        widthCm,
        heightCm,
        riseFrom: l.riseFrom,
        riseTo: l.riseTo,
        overshoot: l.overshoot,
        renderOrder: l.order,
        shadowShade: l.shade,
        shadowScale: CAT_SHADOW_SCALE,
        castShadow: false
      })
    )
  }
  return out
}

const SCENE_CM_PER_PX = SCENE_W / ART_W
/**
 * The tree layers (distant, mid) are drawn 12% bigger, scaled about the spine cut so they stay aligned with
 * the cat. Left halves: 658.5 px * 0.02975 = 19.6 cm, inside the 20 cm page.
 */
const TREES_CM_PER_PX = SCENE_CM_PER_PX * 1.12
/** The cat is drawn bigger than its place in the landscape: ~10 cm wide, the hero of the page. */
const CAT_CM_PER_PX = 10 / (762 - 555)

/** The cat's V-fold halves: same hinge, uv split at CAT_CUT, inner edges on the spine. */
function catHalves(): CardDef[] {
  const [x0, y0, x1, y1] = [555, 397, 763, 606]
  const cut = CAT_CUT * ART_W
  const v0 = 1 - y1 / ART_H
  const v1 = 1 - y0 / ART_H
  const halves: [Side, number, number][] = [["left", x0, cut], ["right", cut, x1]]
  return halves.map(([side, a, b]) =>
    card(side === "left" ? "CatCatL" : "CatCatR", side, 450, "#ffffff", {
      lean: 0,
      xOffset: side === "right" ? -10 : 10,
      pivot: "inner",
      vfold: true,
      textureSlot: "catCat",
      uvRect: [a / ART_W, v0, b / ART_W, v1],
      widthCm: (b - a) * CAT_CM_PER_PX,
      heightCm: (y1 - y0) * CAT_CM_PER_PX,
      renderOrder: 13,
      shadowShade: 1,
      shadowScale: CAT_SHADOW_SCALE,
      castShadow: false
    })
  )
}

/** Title pop-up that rises on a level spread and casts its name as a wall shadow. */
function levelTitleCard(levelId: string, title: string, color: string): CardDef {
  return card(levelId + "Title", "right", 260, color, {
    lean: 0,
    scale: 0.95,
    label: title,
    shadowLabel: title
  })
}

/**
 * Gutter alignment for any spread (see gutterFit): open pages rest tilted by the leaves stacked under them, so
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
    uvRect: p.mirror ? [1, 0, 0, 1] : undefined,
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
 * Rock Rescue page (spread 4), a diorama across the open book: a big cliff filling most of the left page, a forest at the spine between cliff and village, the near village large on the right
 * page with the far village behind, and pines framing the right front corner. Cut-out sizes in cm; every card
 * stays inside its page and keeps hinge >= 30 x (height + lift) so it folds flat inside the closed book.
 * Unfolds back to front: far village and back pines, near village, cliff, then the front pines.
 */
const ROCK_SPREAD = 4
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
 * Bridge page (spread 1), the wall game's scene as paper cut-outs (Truck Scene/Book, baked from the shapes
 * BridgeLevel draws): two cliffs with the gap at the spine, the van with the cat at the wheel on the left cliff,
 * the finish flag on the right one, the sea between (one V-fold across the spine), a cloud and gulls above.
 * Cut-out sizes in cm; every card stays inside its page and keeps hinge >= 30 x (height + lift) so it folds flat
 * inside the closed book.
 * Unfolds back to front: sea, sky, cliffs, then the van and the flag pop up on the cliff tops.
 */
const BRIDGE_SPREAD = 1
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

export const SPREADS: SpreadDef[] = [
  {
    name: "Cover",
    left: null,
    right: {
      ...cover,
      texts: [
        {text: "SHADOW PLAY", size: 72, z: -2, color: ink},
        {text: "TURN THE PAGE", size: 32, z: 4, color: ink}
      ]
    },
    cards: []
  },
  {
    name: "Bridge",
    levelId: "bridge",
    left: flat("#f0e2cc"),
    right: flat("#f0e2cc"),
    // Page 1: the wall game's scene as a paper diorama (see bridgeDiorama). Playable: BridgeLevel draws the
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
    cards: [
      // Cards fold flat toward the back edge, so hinge * UNIT_CM must be >= card height or the folded
      // card sticks out behind the book on other spreads (hinge >= heightCm * 30).
      // Heights: distant 6.9, mid 11.6, ground 6.8, cat 10.0, foreground 7.1 cm.
      // The landscape unfolds first (back to front); the cat is the finale once the page is nearly flat,
      // and on the way out the cat ducks first, then the landscape folds back.
      ...spreadLayer({
        id: "CatDistant", slot: "catDistant", px: [0, 343, 1280, 576], cmPerPx: TREES_CM_PER_PX,
        hinge: 210, riseFrom: 0, riseTo: 0.35, order: 10, shade: 0.25
      }),
      ...spreadLayer({
        id: "CatMid", slot: "catMid", px: [0, 176, 1280, 567], cmPerPx: TREES_CM_PER_PX,
        hinge: 350, riseFrom: 0.1, riseTo: 0.45, order: 11, shade: 0.4
      }),
      ...spreadLayer({
        id: "CatGround", slot: "catGround", px: [0, 464, 1280, 720], cmPerPx: SCENE_CM_PER_PX,
        hinge: 390, riseFrom: 0.2, riseTo: 0.55, order: 12, shade: 0.6
      }),
      ...spreadLayer({
        id: "CatForeground", slot: "catForeground", px: [0, 453, 1280, 720], cmPerPx: SCENE_CM_PER_PX,
        hinge: 585, riseFrom: 0.3, riseTo: 0.65, order: 14, shade: 0.85
      }),
      // The cat: a rigid paper V-fold pop-up. Two halves, split at the cat's centre column, hinged at one crease
      // foot on the spine (one half glued on each page, bottom edges 15 deg off outward, outer edges forward).
      // The pose controller solves the fold from the page angles, so the cat is one connected piece with a
      // faint crease, and it folds back toward the far edge as the book closes.
      ...catHalves()
    ]
  },
  {
    name: "Balloon",
    levelId: "balloon",
    left: flat("#e4eef6"),
    right: flat("#e4eef6"),
    cards: [
      levelTitleCard("balloon", "BALLOON", "#5a9ec4"),
      card("BalloonHint", "left", 280, "#a8cfe0", {
        lean: 0,
        scale: 0.7,
        label: "POP THE\nBALLOONS"
      })
    ]
  },
  {
    name: "Rock Rescue",
    levelId: "rock",
    left: flat("#ece4d8"),
    right: flat("#ece4d8"),
    // Page 4: one diorama across both pages, laid out like the wall game (RockLevel): the cliff on the left page,
    // a forest at the spine, the village on the right page. Paper cut-outs (Rock Scene/Book), far houses and
    // trees lighter than the near ones. Playable: RockLevel draws the wall, so these don't cast shadows. Unfolds
    // back to front.
    cards: rockDiorama()
  },
  {
    name: "Bird",
    levelId: "bird",
    left: flat("#e2ecf2"),
    right: flat("#e2ecf2"),
    cards: [levelTitleCard("bird", "BIRD", "#6f9bb8")]
  },
  {
    name: "The End",
    left: {
      ...paper,
      texts: [
        {text: "THE END", size: 90, z: -1, color: ink},
        {text: "TURN BACK TO REPLAY", size: 28, z: 5, color: ink}
      ]
    },
    right: null,
    cards: []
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
