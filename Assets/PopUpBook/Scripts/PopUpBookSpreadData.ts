/**
 * PopUpBookSpreadData: pure data for the 9 Shadow Play spreads and their pop-ups.
 * Leaf k has front = SPREADS[k].right and back = SPREADS[k+1].left (8 leaves, 9 spreads).
 * Owns: data + colour helpers. Must not: touch the scene.
 *
 * Spread map: Cover → Bridge → Balloon → Cat → Umbrella → Catch → Puppet → Goal → The End.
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
 * 0.2 + n * 0.32 cm. On the Cat spread the right page (leaf CAT_SPREAD, 4 leaves under it) rolls 4.48 deg and
 * sits ~1 cm higher than the left page (leaf CAT_SPREAD - 1, 1 leaf under it, 1.12 deg). Each half leans
 * back to true vertical, and liftCm drops its bottom edge to the left page's spine height, so the halves meet
 * flush at the gutter (the right halves' lowest strip tucks under their page, which hides it).
 * Keep in sync if stackTiltDeg, LEAF_COUNT or the Cat spread's index change.
 */
const CAT_SPREAD = 3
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
        castShadow: true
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
      castShadow: true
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
    cards: [
      levelTitleCard("bridge", "BRIDGE", "#c98a4b"),
      card("BridgeHint", "left", 280, "#e8c27a", {
        lean: 0,
        scale: 0.7,
        label: "MAKE A\nBRIDGE"
      })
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
    // Story page before Umbrella: the grumpy wet cat in a misty meadow (Assets/Puzzles layers).
    name: "Cat",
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
    name: "Umbrella",
    levelId: "umbrella",
    left: flat("#dce6ef"),
    right: flat("#dce6ef"),
    cards: [
      levelTitleCard("umbrella", "UMBRELLA", "#6b8fb3"),
      card("UmbrellaHint", "left", 280, "#a8c4d8", {
        lean: 0,
        scale: 0.7,
        label: "SHELTER\nFROM RAIN"
      })
    ]
  },
  {
    name: "Catch",
    levelId: "catch",
    left: flat("#e8f0e4"),
    right: flat("#e8f0e4"),
    cards: [
      levelTitleCard("catch", "CATCH", "#7a9e6e"),
      card("CatchHint", "left", 280, "#b5cda8", {
        lean: 0,
        scale: 0.7,
        label: "CUP THE\nFALLING"
      })
    ]
  },
  {
    name: "Puppet",
    levelId: "puppet",
    left: flat("#efe6f4"),
    right: flat("#efe6f4"),
    cards: [
      levelTitleCard("puppet", "PUPPET", "#9b7ed1"),
      card("PuppetHint", "left", 280, "#c9b3ee", {
        lean: 0,
        scale: 0.7,
        label: "MAKE A\nSHAPE"
      })
    ]
  },
  {
    name: "Goal",
    levelId: "goal",
    left: flat("#f4e8e0"),
    right: flat("#f4e8e0"),
    cards: [
      levelTitleCard("goal", "GOAL", "#d17e5a"),
      card("GoalHint", "left", 280, "#e8b39a", {
        lean: 0,
        scale: 0.7,
        label: "BLOCK\nTHE SHOT"
      })
    ]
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
