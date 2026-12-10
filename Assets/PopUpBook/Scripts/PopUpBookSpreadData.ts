/**
 * PopUpBookSpreadData: pure data for the 7 spreads and their pop-ups.
 * Leaf k has front = SPREADS[k].right and back = SPREADS[k+1].left (6 leaves, 7 spreads).
 * Owns: data + colour helpers. Must not: touch the scene.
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
  textureSlot?: "title" | "portal" | "profile"
  zoomTarget?: boolean
}

export interface SpreadDef {
  name: string
  left: FaceStyle | null
  right: FaceStyle | null
  cards: CardDef[]
}

const tan: FaceStyle = {a: "#d4a574", b: "#a8794d", axis: "z"}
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

export const SPREADS: SpreadDef[] = [
  {
    name: "Cover",
    left: null,
    right: {
      ...tan,
      texts: [
        {text: "SASHA", size: 110, z: -2, color: "#3b2a1f"},
        {text: "PORTFOLIO · 2026", size: 36, z: 3, color: "#3b2a1f"}
      ]
    },
    cards: []
  },
  {
    name: "Intro",
    left: {a: "#27404f", b: "#c98a4b", axis: "spreadX"},
    right: {a: "#27404f", b: "#c98a4b", axis: "spreadX"},
    cards: [
      card("IntroTitle", "left", 280, "#e8c27a", {
        lean: 0, scale: 0.8, anchor: "bottom", label: "DESIGN\nENGINEER", textureSlot: "title"
      }),
      card("IntroPortal", "right", 40, "#6b8fb3", {
        lean: 0, scale: 0.75, anchor: "top", label: "PORTAL", textureSlot: "portal"
      }),
      card("IntroProfile", "right", 100, "#d9b8a0", {
        lean: 0, scale: 0.5, label: "ME", textureSlot: "profile"
      })
    ]
  },
  {
    name: "About",
    left: flat("#f4e8d0"),
    right: flat("#f4e8d0"),
    cards: [
      card("AboutText", "left", 300, "#7a5a3a", {label: "ABOUT ME\n(tap)", zoomTarget: true}),
      card("AboutA", "right", 200, "#a8794d", {scale: 0.8}),
      card("AboutB", "right", 330, "#c98a4b", {scale: 0.6, xOffset: 3})
    ]
  },
  {
    name: "Projects",
    left: flat("#152238"),
    right: flat("#152238"),
    cards: [
      card("ProjectsLead", "left", 300, "#4f7cac", {scale: 0.9}),
      card("ProjectFan1", "right", 250, "#e0a458", {turn: -60, scale: 0.7}),
      card("ProjectFan2", "right", 250, "#c97b63", {turn: -30, scale: 0.7}),
      card("ProjectFan3", "right", 250, "#8fb8a8", {turn: 0, scale: 0.7}),
      card("ProjectFan4", "right", 250, "#a58fc9", {turn: 30, scale: 0.7}),
      card("ProjectFan5", "right", 250, "#e8c27a", {turn: 60, scale: 0.7})
    ]
  },
  {
    name: "Skills",
    left: flat("#2d1a42"),
    right: flat("#2d1a42"),
    cards: [
      card("SkillsA", "left", 200, "#9b7ed1", {scale: 0.6, xOffset: -4}),
      card("SkillsB", "left", 330, "#c9b3ee", {scale: 0.6, xOffset: 4}),
      card("SkillsC", "right", 260, "#7ed1b5", {scale: 0.85})
    ]
  },
  {
    name: "Contact",
    left: flat("#421a2d"),
    right: flat("#421a2d"),
    cards: [
      card("ContactA", "left", 280, "#d17e9b", {scale: 0.9}),
      card("ContactB", "right", 200, "#eeb3c9", {scale: 0.6, xOffset: -4}),
      card("ContactC", "right", 330, "#d17e9b", {scale: 0.6, xOffset: 4})
    ]
  },
  {name: "BackCover", left: tan, right: null, cards: []}
]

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
