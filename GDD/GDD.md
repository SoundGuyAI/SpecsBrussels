# Shadow Play: Game Design Document

| | |
|---|---|
| **Status** | Draft v0.1, Thu 10 Dec 2026 |
| **Platform** | Snap SPECS (SPECS 27), Lens Studio 5.25.1 |
| **Event** | SPECS Hack Brussels '26. Devpost submission closes **Fri 11 Dec 13:00** (no extensions) |
| **Theme** | "Ceci n'est pas une Lens: bend reality". Our angle: *ceci n'est pas une ombre*, this is not a shadow |
| **Related docs** | `devpost/design-brief.md` (build brief and done criteria), `docs/PROJECT-NOTES.md` (decisions and status), `docs/TECH.md` (architecture), `docs/DEVICE-TESTING.md` |

---

## 1. Overview

### 1.1 Elevator pitch
A lit window of "paper" sits on a real table or wall. A virtual lamp behind your head throws the
shadows of your real hands onto it, and **those shadows are solid**. Make a bridge with your hands
so a lorry can cross a gap, catch, push and hold things up with nothing but shadow. It is a series of
short shadow-puppet mini-games, linked by a storybook that turns a page between levels.

### 1.2 Why it needs glasses
- **Bare hands are the controller.** Both hands are free and tracked in 3D, and their real shape
  becomes game geometry. A phone needs one hand to hold it and can't see your hand's shadow.
- **It lives in your room.** The board snaps flush onto a real surface at real size (Most Grounded).
- **Depth matters.** Lift a hand toward the lamp and its shadow grows. Move your head and the light
  moves with you. A flat screen can't do either.

### 1.3 Target prizes
Hands-On (main fit), Most Impossible, Most Grounded, Brussels Bend (shadow puppetry and the
Magritte theme).

### 1.4 Design pillars
1. **The shadow is real.** It must look and behave like a physical shadow: perspective size, a soft
   penumbra that sharpens near the surface, darkest where shadows overlap, tinted by the surface and
   room light.
2. **The shadow is solid.** Anything the shadow touches reacts. No buttons during play, just hands.
3. **Short and readable.** Each mini-game is under a minute, understood at a glance, with a quick
   retry.
4. **Comfortable on glasses.** Everything stays inside the narrow field of view, at arm's length,
   with no black UI (black renders transparent).

---

## 2. Core experience

### 2.1 Core loop
```
Place board → Book flips to level → 3-2-1 countdown → Play with hand shadows
      ↑                                                       │
      │                               ┌── Success → book flips to the next level
      └──────── Restart ──────────────┤
                                      └── Fail → panel: Retry (same level) / Restart (page 1)
```

### 2.2 Session flow
1. **Setup (first run).** The board appears about 75 cm ahead, a little below eye level. The player
   pinch-drags its handle onto a table or wall, it snaps flush (world query), and **Place** confirms.
2. **Intro.** The book along the bottom of the window opens and flips to the first level's page.
3. **Levels.** The player plays a mini-game, then the book flips to the next one.
4. **End.** After the last level the book closes on a "The End" page with a Restart option.

The board can be grabbed and moved again at any time from its handle.

---

## 3. Controls and input

| Action | Input | Notes |
|---|---|---|
| Move or place the board | Pinch-grab the handle and drag. It snaps to surfaces. **Place** button | IK `InteractableManipulation` plus a World Query hit test |
| Cast shadows | Hold hands between the lamp and the board | No gesture. Every finger bone and the palm is a collider |
| Make a shadow bigger | Move the hand toward your face (the lamp) | Perspective: `scale = Lz / (Lz - h)` |
| Pick up a game object | Pinch-grab it (where a level allows it) | Bridge: carrying the lorry across also wins |
| Menus (Fail, Retry, Restart) | Pinch or poke UIKit buttons | Only shown between plays |
| Voice | None | |

**Lamp.** It depends on where the board is placed. It sits on the line from the board back toward
the head, about 15 cm behind and 10 cm below it, and follows the head with smoothing. So when the
player moves, the shadows move, as they would with a real lamp on your shoulder.

---

## 4. The shadow

### 4.1 Look
SPECS displays are additive, so a dark shadow can't be painted on. Instead the lamp **adds a warm
pool of light** to the real surface, and the shadow is where that light is **left out**:
- Warm lamp colour (1.0, 0.82, 0.58). Brightness falls off with distance from the lamp (`Lz³/d³`).
- **Physically based soft edges.** The penumbra width is `bulb × h / (Lz − h)`: hands near the
  surface give crisp shadows, raised hands give soft ones.
- Overlaps use Min blending, so two shadows over each other read as the darkest, never doubled.
- **Planned, for realism:** tint the light and the shadow by the real surface colour (camera
  sample at placement) and scale the pool by the room's ambient brightness, so a shadow on a white
  wall and one on a wooden table both look native.

### 4.2 Physics shape
- One thin **capsule per finger bone** and a **palm box**, per hand. They are kinematic and locked
  to the board plane.
- Collider radius = the umbra radius of the projected shadow, so what you see is what is solid.
- Speed is capped so a fast swipe can't tunnel through objects or launch them unfairly.

---

## 5. Levels

All gameplay is 2D on the board plane: 3D rigid bodies locked to the board's local axes.

### 5.1 Level 1: "Bridge" (MVP)
**Goal.** Get the lorry from the left cliff to the exit on the right cliff.

| Element | Design |
|---|---|
| Left cliff | A cliff-top road with the lorry parked at its start |
| Right cliff | A cliff-top road ending in an exit (tunnel or flag). Reaching it wins |
| Gap | About 16 cm wide. Needs both hands' shadows to span it |
| Sea | Far below. 3 or 4 layered 2D wave shapes sliding left and right at different speeds and phases to fake a rough sea |
| Lorry | A rigid body that drives right at a steady speed once the countdown ends |

**Flow.** The book flips to "Bridge". After a 3-2-1 countdown the lorry starts driving. The player
holds two hands flat, fingertip to fingertip, to form a shadow bridge.
- **Win:** the lorry reaches the exit. Show Success, then the book flips to the next page.
- **Alternative win:** pinch-grab the lorry and set it down on the right cliff. It counts, but
  the bridge is the intended solution.
- **Fail:** the lorry falls into the sea or off the bottom of the board. A splash, then the Fail
  panel with **Retry** (lorry back to start, countdown again) and **Restart** (back to page 1 of the
  book).

**What makes it fun.** Holding still is hard. The bridge sags as hands tire, and moving your head
moves the lamp, so the shadow shifts. A wobbly, last-second save is the moment we want on video.

### 5.2 Stretch levels (only after Bridge is polished)
| Idea | One line |
|---|---|
| **Balloon** | A gift rises on four balloons. Pop them with hand shadows before it floats away; land it on the grass |
| **Umbrella** | Raindrops fall. Shelter a little paper character walking across the board |
| **Catch** | Balls drop from the top. Cup your hand shadow to guide them into a basket |
| **Puppet** | Make an animal shape (dog, bird) that the book "recognises" to open a door |
| **Goal keeper** | Block paper footballs flicked at a goal |

---

## 6. The book (level transitions)

- Sits along the bottom edge of the window, inside the frame.
- It flips a page at the start of each level and shows the level name. Then it rests small while
  you play.
- **3D pop-up book** (`Assets/PopUpBook/`): pinch-drag page turning, pop-up cards, wall shadows.
  Spreads are game pages: Cover → Bridge → Balloon → Cat → Umbrella → Catch → Puppet → Goal → The End.
  `BookLevels` / `LevelDirector` listen for page turns; level title cards cast name shadows on the wall.
- Open question: whether the pop-up book replaces the board as the stage (the levels play out on
  the book's spreads and wall), or stays as a level-select frame below the board. Decide on Thu
  evening.

---

## 7. UI and feedback

| Element | When | Notes |
|---|---|---|
| Move handle and **Place** | Setup, and while moving the board | Hidden during play |
| Countdown 3-2-1 | Level start | Large, warm-coloured numbers on the board |
| Success | Win | A short message and sound, then the book flips |
| Fail panel | Lose | UIKit buttons **Retry** and **Restart** |
| Off-screen arrow | The board is out of view | A small arrow at the edge of view points to it |

All UI is light-on-dark-free: warm, bright colours with no black fills.

---

## 8. Art and audio direction

- **Visual style:** paper theatre. Warm lamplight, cut-paper silhouettes, cream and amber tones,
  with soft shadows as the only "dark".
- **Level art:** flat 2D cut-paper shapes (cliffs, lorry, waves) with slight edge highlights so
  they read on the additive display.
- **Audio:** a soft lamp hum, a paper page-turn, the lorry engine, a sea wash, a splash on failure,
  and a small fanfare on success. Generated locally with `build-sfx` and `build-music`.

---

## 9. Technical summary
Full detail is in `docs/TECH.md`.

- **Scripts** (`Assets/Scripts/ShadowPlay/`): `ShadowBoard` (board space), `ShadowLamp` (lamp that
  follows the head), `HandPoseSource` (IK joints, or Ghost Hands in the editor), `ShadowRenderer`
  (light pool and soft shadow meshes), `BoardPlacement` (handle, snapping, Place).
- **Preview stand-in:** "Ghost Hands", scripted joint sets that feed the same pipeline, because
  Preview can't make real finger poses.
- **Performance budget:** two dynamic meshes, rebuilt in LateUpdate, and about 40 kinematic
  colliders. Keep level art as simple flat meshes.

---

## 10. Scope and milestones

| Milestone | Content | State |
|---|---|---|
| **M1** | Place and move the board, then cast hand shadows | ✅ in Preview, on-device test pending |
| **M1.5** | Shadow realism: surface tint and ambient light | Planned |
| **M2** | "Bridge" loop: countdown, lorry physics, colliders, sea, fail/success, Retry/Restart, grab the lorry | Next |
| **M3** | Book page flips and level intro, sound, polish | The book is being built by the team |
| **M4** | Record on-device demo footage (Fri morning at the latest) | |
| **Stretch** | Extra levels from §5.2 | Only if time allows |

**Out of scope:** multiplayer, saving progress, voice, and true per-frame convex hand outlines.

## 11. Risks

| Risk | Mitigation |
|---|---|
| Real hand tracking jitter or loss near the table | Smoothing, forgiving colliders, device test early |
| The lamp following the head makes the bridge hard to hold | Tune the smoothing, or lower or slow down the lamp |
| Kinematic colliders tunnel through or launch the lorry | Cap their speed, and give the lorry a heavier, forgiving body |
| Frame rate on device | Light meshes, few draw calls, profile once on device |
| One shared device | Do everything possible in Preview, and book device slots |
