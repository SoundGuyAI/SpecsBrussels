/**
 * PopUpBookSceneContracts: stable names, units and layout constants shared by every PopUpBook script.
 * Owns: constants only. Must not: touch the scene.
 *
 * Bootstrap contract: ONE scene object named "PopUpBook" at world identity with PopUpBookMain attached
 * and its @inputs wired. Everything else (Table, BookRoot, pages, cards, ShadowWall, ShadowBand,
 * ShadowQuads, ZoomCard, controllers) is created at runtime under that root.
 * Spreads: Cover + five levels + the Cat story page + The End (see PopUpBookSpreadData).
 */
export const NAMES = {
  root: "PopUpBook",
  table: "Table",
  book: "BookRoot",
  pose: "BookPose",
  pages: "Pages",
  wall: "ShadowWall",
  band: "ShadowBand",
  zoom: "ZoomCard",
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
export const LEAF_COUNT = 7
export const SPREAD_COUNT = 8

/**
 * Distance from the eyes to the shadow screen (wall), cm. Everything on the screen scales with it
 * (baseline height, shadow magnification), so moving the screen back keeps the shadows' look in view.
 * The original layout was designed at 160 cm.
 */
export const SCREEN_DISTANCE_CM = 220
const SCREEN_SCALE = SCREEN_DISTANCE_CM / 160

/** World-space layout (cm), from the frozen plan. TODO: verify with live preview. */
export const LAYOUT = {
  tableCenter: new vec3(0, -33.5, -60),
  tableSize: new vec3(90, 3, 60),
  bookPosition: new vec3(0, -32, -60),
  wallZ: -SCREEN_DISTANCE_CM,
  wallSize: new vec2(160 * SCREEN_SCALE, 100 * SCREEN_SCALE),
  bandZ: -SCREEN_DISTANCE_CM + 1,
  shadowBottomY: -18 * SCREEN_SCALE,
  zoomPosition: new vec3(0, -15, -35),
  zoomSize: new vec2(24, 20)
}

/**
 * Shadow projection: shadow = object * 1.15 (spec) * magnification onto the wall.
 * Shared by the pop-up shadows AND the Shadow Play hand shadows, so both are cast by the same light at the
 * same scale. The last factor (0.6) sets the overall shadow size: hand shadows at a natural size, and
 * pop-ups scaled identically.
 */
export const SHADOW = {
  factor: 1.15,
  magnify: 1.9 * SCREEN_SCALE * 0.6
}

/** Closed-book pose: the closed book stands tilted up toward the viewer by this many degrees. */
export const CLOSED_TILT_DEG = 40
