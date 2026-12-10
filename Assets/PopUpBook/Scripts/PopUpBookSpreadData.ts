/**
 * PopUpBookSpreadData: pure data for the 7 Shadow Play spreads and their pop-ups.
 * Leaf k has front = SPREADS[k].right and back = SPREADS[k+1].left (7 leaves, 8 spreads).
 * Owns: data + colour helpers. Must not: touch the scene.
 *
 * Spread map: Cover → Bridge → Balloon → Umbrella → Catch → Puppet → Goal → The End.
 * Spreads with `levelId` are playable levels; Cover / The End are bookends only.
 */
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

/** Colour of a page face at (x = distance from spine, z = page depth coordinate). */
export function faceColorAt(style: FaceStyle, side: Side, x: number, z: number, depth: number): vec4 {
  const t =
    style.axis === "z" ? clamp01((z + depth / 2) / depth) : clamp01(side === "right" ? 0.5 + x / 40 : 0.5 - x / 40)
  return lerpColor(hexColor(style.a), hexColor(style.b), t)
}
