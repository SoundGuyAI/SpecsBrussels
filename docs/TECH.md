# Shadow Play: tech notes

The architecture, the SPECS APIs we rely on (with their sources), and the gotchas we've found. Keep
this up to date when something changes.

## Scene layout
```
ShadowPlay
├── ShadowBoard        ShadowBoard.ts (geometry + world<->board conversion)
│   ├── LightPool      (runtime) lamp light pool mesh, ShadowPool.mat
│   ├── HandShadows    (runtime) soft shadow mesh, ShadowCast.mat
│   ├── MoveHandle     (runtime) pinch-drag bar: Collider + Interactable + InteractableManipulation
│   └── PlaceButton    (runtime) UIKit RectangleButton "Place"
└── ShadowSystems      ShadowLamp, HandPoseSource, ShadowRenderer, BoardPlacement
```
InteractionKit's `LeftHandVisual` / `RightHandVisual` have `meshType = Full`. That is IK's hand
occluder: it draws black over the real hand (render order 9999), so lamp light never paints over your
hand. Keep our render orders below 9999.

## Board space
Board-local, in cm at scale 1: +X right, +Y up the board (away from the player on a table), +Z out of
the surface. The play area is 40 × 26 cm on z = 0. Everything 2D (shadows, and later physics) lives
in board space.

## Lamp (`ShadowLamp.ts`)
`target = head + normalize(head - boardCentre) * backOffset(15) + down * downOffset(10)`, followed
with exponential smoothing (`followSpeed` 6/s). `bulbSize` (4 cm) controls penumbra softness.

## Shadows (`ShadowRenderer.ts`): how they look real on an additive display
- We can't darken the world, so we **add** the lamp's light (the light pool) to the real surface and
  **leave it out** where the hands block it. The shadow is the real surface, unlit by our lamp.
- Pool brightness follows point-light irradiance: `E = Lz^3 / d^3` (cos θ / d², normalised), times
  `lampColor × surfaceTint × intensity × ambientGain`, with a soft fade at the window edge.
- Each joint is projected from the lamp: `t = Lz / (Lz - h)`, `shadow = L + (P - L) * t`.
- Penumbra: `w = bulb * h / (Lz - h)`, so shadows are sharp at contact and soft higher up. Umbra
  radius is `r*t - w/2`, outer radius `r*t + w/2`, and peak coverage is `min(1, 2rt / w)`.
- Geometry per hand: a disc per joint (centre, umbra ring, penumbra ring), a 3-strip quad per bone
  (finger chains plus palm outline edges), and a palm fan. About 800 vertices per hand, one draw
  call for both hands.
- **Min blending**: each shadow vertex holds `poolColour × (1 - coverage × shadowStrength)`, and
  `ShadowCast.mat` uses BlendMode Min, so overlapping pieces take the darkest value instead of
  stacking. That gives no seams, no blur pass and no render target.
- The vertex-colour shader comes from CLAD's `SimpleVertexBaseColor.lspkg` (unlit, outputs vertex
  RGBA). Materials: `ShadowPool` (Normal), `ShadowCast` (Min, no depth test), `ShadowHandle` (Normal).
  All are two-sided with no depth write.
- Planned (`SurfaceTint`): sample the real surface colour under the board from the camera once at
  placement, which sets `surfaceTint`. Read ambient brightness from camera ISO × exposure metadata
  at about 1 Hz, which sets `ambientGain`, because brighter rooms need more additive light.

## Hands (`HandPoseSource.ts`)
- `IK.HandInputData.getHand("left"|"right")`, then `isTracked()`, then `hand.points` (26 world
  joints: wrist, then thumb/index/middle/ring/pinky × [toWrist, knuckle, mid, upper, tip]).
  - Source: `Cache/TypeScript/Src/Packages/InteractionKit.lspkg/Providers/HandInputData/TrackedHand.ts`
- **Ghost Hands**: in the editor, when a hand isn't tracked, a scripted flat-hand pose hovers 3–13 cm
  over the board in the bridge pose. `forceGhostHands` enables them on device for debugging.
- Upcoming Specs OS builds may ask the user's permission for raw joint data. Until it's granted,
  hands report as untracked.

## Placement (`BoardPlacement.ts`)
- Start pose: 75 cm ahead, 28 cm below the eyes, facing the user. SPECS shows only about 52 × 33 cm
  at 75 cm, so don't start closer.
- Handle: `Physics.ColliderComponent` (box, bigger than the visual), `Interactable`, and
  `InteractableManipulation` with `setManipulateRoot(board)` and rotation and scale off.
- On `onManipulationEnd`: World Query hit test from the head through the board centre. If it hits
  within 35 cm, the board snaps flat (`quat.lookAt(normal, away-from-user)` on tables,
  `(normal, up)` on walls) with a 0.15 s ease. Otherwise it turns to face the user.
  - APIs: `jam-kit/context/specs-packages/SurfacePlacement/Package/Assets/Scripts/SurfaceDetector.ts`,
    `SingleSurface.ts` and `SurfaceMove.ts`
- The Place button (UIKit `RectangleButton`, created at runtime) confirms the first placement and
  fires `onPlaced`.
  - Pattern: `jam-kit/context/specs-packages/AccessComponents/.../GuideDismissPanel.ts`

## Audio (M3)
- WAVs live under `Assets/GeneratedSFX/` (gameplay) and `Assets/GeneratedSFX/Environmental/` (CC0 kit).
- `ShadowPlaySfxBank` owns AudioComponents; `BridgeLevel.sfx` fires engine / splash / success / ticks.
- `LevelAmbientDirector` + `BookLevels` switch beds: Bridge → sea+breeze; Umbrella → rain (+ delayed cat purr).
- Specs: ambient → `Audio.PlaybackMode.LowPower`; one-shots → `LowLatency`. Mix-to-Snap is always on.

## Gotchas
- Subscribe to IK and UIKit events inside `OnStartEvent`, not `onAwake`.
- Script inputs already serialised in the scene keep their old values when code defaults change.
  Update them in the scene (VirtualScene modify) too.
- Don't host physics under a UIKit Frame: its Interactable drops child colliders from physics on
  device (see Throw Lab `GrabbableObject.ts`).
- Physics has no plane-lock constraint. "2D" means projecting the position and velocity back onto
  the board plane each frame (M2).
- `.virtual-scene.json` and `Packages/AiPreviewAgentInspect.lspkg` are agent and editor helpers.
  They're excluded locally via `.git/info/exclude`, so don't commit them.
