/**
 * PopUpBookSceneContracts: stable names, units and layout constants shared by every PopUpBook script.
 * Owns: constants only. Must not: touch the scene.
 *
 * Bootstrap contract: ONE scene object named "PopUpBook" at world identity with PopUpBookMain attached
 * and its @inputs wired. Everything else (Table, BookRoot, pages, cards, ShadowWall, ShadowBand,
 * ShadowQuads, AboutZoomCard, controllers) is created at runtime under that root.
 */
export const NAMES = {
  root: "PopUpBook",
  table: "Table",
  book: "BookRoot",
  pose: "BookPose",
  pages: "Pages",
  wall: "ShadowWall",
  band: "ShadowBand",
  zoom: "AboutZoomCard",
  touch: "TurnTouch",
  controllers: "Controllers"
}

export const DEG = Math.PI / 180

/** Spec 600-unit page scale to centimetres (page = 20 cm). */
export const UNIT_CM = 20 / 600

export const PAGE_CM = 20
export const COVER_CM = 20.4
export const PAGE_THICKNESS_CM = 0.3
export const COVER_THICKNESS_CM = 0.5
export const CARD_W_CM = 12
export const CARD_H_CM = 10
export const LEAF_COUNT = 6
export const SPREAD_COUNT = 7

/** World-space layout (cm), from the frozen plan. TODO: verify with live preview. */
export const LAYOUT = {
  tableCenter: new vec3(0, -33.5, -60),
  tableSize: new vec3(90, 3, 60),
  bookPosition: new vec3(0, -32, -60),
  wallZ: -160,
  wallSize: new vec2(160, 100),
  bandZ: -159,
  shadowBottomY: -10,
  zoomPosition: new vec3(0, -15, -35),
  zoomSize: new vec2(24, 20)
}

/** Shadow projection: shadow = pop-up * 1.15 (spec) * magnification onto the wall. */
export const SHADOW = {
  factor: 1.15,
  magnify: 2.2
}

/** Closed-book pose: the closed book stands tilted up toward the viewer by this many degrees. */
export const CLOSED_TILT_DEG = 40
