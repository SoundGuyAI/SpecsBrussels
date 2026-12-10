# Shadow Play: project notes (living doc)

Read this before working on the project. The game design document is `GDD/GDD.md`; the build brief
and done criteria are in `devpost/design-brief.md`.
Tech details are in `docs/TECH.md`. On-device test items are in `docs/DEVICE-TESTING.md`.

## Pitch
A 2D shadow-puppet game in a window placed on a real surface. A virtual lamp behind your head casts
the shadows of your real, tracked hands onto the window, and those shadows are solid physics. A
series of short mini-games, with a 2D book at the bottom of the window that flips a page between
levels. Theme fit: "Ceci n'est pas une Lens: bend reality". The shadow is not just a shadow.

## Decisions (agreed with the team, Thu 10 Dec)
| Topic | Decision |
|---|---|
| Light | A lamp that depends on where the board is placed. It sits on the board-to-head line, behind the hands, follows the head with smoothing, and can be lowered. Shadows are a perspective projection, so a hand nearer the lamp casts a bigger shadow. |
| Look | Warm lit "paper" glow. The shadow is a dark cut-out with a thin glowing rim (black shows as transparent on SPECS). |
| Colliders | One thin capsule per finger bone plus a palm box, kinematic and flat in the board plane. Not a per-frame convex hull. |
| 2D physics | 3D physics locked to the board plane, using the board's local axes. |
| Board | Fixed size, 40 × 26 cm (default). Placed at first run, pinch-dragged onto any surface with world snapping. |
| Level 1 | **"Bridge"**: a lorry on the left cliff and an exit on the right cliff. Two hand shadows make the bridge. A 2D wave-shape sea moves below. 3 s countdown, then the lorry drives. Fall → Fail panel (Retry, Restart). Grabbing the lorry across also counts as success. |
| Book | 3D pop-up book under the wall. Spreads: Cover → Bridge → Balloon → Cat → Umbrella → Catch → Puppet → Goal → The End. Page turns drive LevelDirector; level title cards cast name shadows on the wall. |
| Preview stand-in | "Ghost Hands": scripted joint sets that feed the same shadow pipeline in Preview. |

## Milestones
1. **M1**: Setup flow: place and move the window, then cast shadows of finger poses on it (Ghost
   Hands in Preview, real hands on device). ← current
2. **M2**: "Bridge" level loop: countdown, lorry physics, fail/success, retry and restart, sea.
3. **M3**: Book page flip and level intro, polish, sound.
4. **M4**: Record on-device demo footage (well before Fri 13:00), then extra levels if there's time.

## Jam facts
- Submissions close **Fri 11 Dec 13:00** on Devpost, with no extensions. One shared SPECS device.
- Stage presentation is slides or video only. Record on-device footage early.
- Judged on: built for SPECS, execution, creativity, overall experience. Good category fits:
  **Hands-On**, **Most Impossible**, **Most Grounded**.

## Status log
- Thu 10 Dec: brief drafted and API research done.
- Thu 10 Dec: **M1 built and verified in Preview.** The board places 75 cm ahead with a move handle
  and Place button. Lamp light pool with physically based soft hand shadows (Ghost Hands in the
  editor). Hand occluders are on. No runtime errors. Next: on-device check of real hands,
  snapping and feel, then M2 (Bridge).
