---
status: draft
---

# Design brief: Shadow Play (working title, default)

<!-- Filled in by plan-lens from the team's interview. Values the team didn't choose are marked (default). -->

## The one spatial moment
A lit "paper" play window lies on the real table in front of me. A lamp behind my head throws the
shadows of my real hands onto it. I hold both hands out so their shadows join into a bridge between
two cliff-top roads, and a lorry drives across over a rough sea. If my bridge gives way, it falls.

## Why it belongs on glasses
- Uses: **draws in the world** (the board sits on a real surface at real size) and **leaves your
  body free** (your bare hands are the controller, and their real shape becomes game geometry).
- Why it's better than a phone or laptop: on a phone one hand holds the device and there's no
  shadow of your real hand. Here both hands are free and tracked in 3D. Lifting a hand toward the
  lamp makes its shadow grow, which a flat screen can't do. Theme fit: *ceci n'est pas une ombre*
  (this is not a shadow). The shadow is solid and holds up a lorry.

## Product or overlay
- Type: **product**. The shadow game is the experience.
- What the real version senses: both hands' joints (SPECS hand tracking) and real surfaces (world
  query, for snapping).
- Stand-in for the preview: Preview drives one simulated hand with the mouse and can't make real
  finger poses. A debug **"Ghost Hands"** rig (two scripted flat-hand joint sets you can move with
  keys or drag) feeds the same shadow pipeline. It's visible only in the editor, or when a debug
  toggle is on. Real hands drive it on device.

## Where things live
- Where the user looks during the main task: down and forward at the board, with hands between eyes
  and board.
- **Play window (board)**: fixed size **40 × 26 cm (default)**, the inner shadow area. At first run
  it appears about 55 cm ahead and slightly below eye level. Pinch-drag it onto any surface (table,
  wall). It snaps flush to the surface using world snapping. Sized to sit inside SPECS' narrow view
  at arm's length.
- **Lamp (light source)**: depends on where the board is placed. It sits on the line from the board
  back toward the player's head, behind the hands, and follows head movement, so the shadows shift
  when the player moves. It's lowered a little if needed: **about 10 cm below and 15 cm behind the
  head (default)**, with smoothing. Shadows are a perspective projection from the lamp through each
  hand joint onto the board plane, so hands nearer the lamp cast bigger shadows.
- **Book**: along the bottom edge of the window, inside the frame. It flips a page between levels
  and shows the level name. The team supplies the 2D book animation; a placeholder flip is used
  until then.
- **Level 1 "Bridge"** (all 2D on the board plane):
  - Left cliff with a road and the lorry at its start. Right cliff with a road and an exit.
  - A gap between the cliffs that two hand shadows must span: **about 16 cm wide (default)**.
  - A sea far below, made of a few 2D wave shapes sliding left and right at different speeds to fake
    a rough sea.
- **UI**: a 3-second countdown over the board, a Fail panel (Retry, Restart) and a Success message,
  all on or just above the board.

## Hands and input
- **Place or move the window**: pinch-grab the window frame or handle and drag. It snaps to surfaces.
  A big **Place** button confirms the first placement. After that, grabbing the frame moves it again.
- **Shadow hands**: no gesture. Just hold your hands between the lamp and the board. Each finger bone
  becomes a thin capsule collider and the palm a box, all lying flat in the board plane (default
  approach, agreed). The shadow look is a dark cut-out on a warm lit paper glow with a thin glowing
  rim, because black renders transparent on SPECS.
- **Pick up the lorry**: pinch-grab the lorry and carry it to the right cliff. This is allowed as an
  alternative win.
- **Fail panel**: big **Retry** (replay this level: countdown, lorry back at start) and **Restart**
  (back to page 1 of the book, interpreted as restarting the whole game; default).
- Voice: none.

## When things show
- Placement handle and Place button: during setup, and while the window is being moved. Hidden
  during play.
- Book: shows its page flip at the start of each level, then rests small at the bottom.
- Countdown: 3 s at level start, then hides. The lorry starts driving at 0.
- Fail panel: when the lorry falls into the sea, or below the board's bottom edge.
- Success: when the lorry reaches the exit, then the book flips to the next level.
- If the board is out of view: a small arrow at the edge of view points to it (default).

## Done criteria
Each one can be checked in Lens Studio's preview.
1. **Milestone 1a**: At start the window appears about 55 cm ahead. Pinch-dragging its frame moves
   it, it snaps flat onto a surface, and Place locks it.
2. **Milestone 1b**: With Ghost Hands (preview) or real hands (device), hand-shaped shadows appear
   on the board as a dark cut-out with a glowing rim. They grow as the hand moves toward the lamp,
   and shift when the head (preview camera) moves.
3. Level "Bridge": the book flips to "Bridge", a 3-2-1 countdown runs, then the lorry drives right
   along the cliff road.
4. With no bridge, the lorry falls into the sea under rigid-body physics, and the Fail panel shows
   Retry and Restart. Retry resets the lorry and replays the countdown.
5. With Ghost Hands spanning the gap, the lorry drives across on the shadow colliders and reaches
   the exit, and Success shows.
6. Pinch-grabbing the lorry and dropping it on the right cliff also counts as success.

## Out of scope
- More levels beyond "Bridge" until it's polished (the series of mini-games is the plan; extra
  levels are a stretch goal).
- True per-frame convex outlines of the hand silhouette (capsules approximate it).
- Multiplayer, saving progress, voice.

## Risks and open questions
- **Real hand tracking feel is unproven in Preview.** Jitter, latency, tracking loss when hands are
  near the table or overlap, and both hands staying in the camera's view all need device time.
- The lamp follows the head, so shadows move when the player moves. We need to check on device
  whether that feels magical or makes the bridge hard to hold; we can tune smoothing or lower the lamp.
- Kinematic colliders moving fast can push or tunnel the lorry. Cap their speed, or give the lorry a
  forgiving collider.
- On-device performance (dynamic mesh plus about 40 moving colliders). Keep meshes light.
- The book animation comes from the team. Format TBD (sprite sheet or frame sequence).

## Build notes for CLAD
- Build for SPECS so it runs and can be shown in Lens Studio's preview. The team has one shared
  SPECS device. Device testing is for hand-shadow feel and the final demo footage, which must be
  recorded before **Fri 11 Dec 13:00**.
- Use InteractionKit (IK) and UI Kit for all interactions, so they work with the mouse in
  Interactive Preview and with LEAF.
- Build any stand-in exactly as described above (Ghost Hands), and keep it obvious in the scene.
- Use real-world scale in centimeters. Keep content inside the user's view during the main task.
- The display is additive: black renders as transparent. Don't rely on black or very dark content;
  the shadow reads as a dark hole in a lit surface, with a glowing rim.
- Get the basic flow working first, then add detail. Milestone 1 (place the window, then cast hand
  shadows) comes before any level logic.
- Write LEAF scenarios for each done criterion, run them in preview, and report which pass. Say
  which criteria have no test.
- Don't record, identify, or follow people.

## After the build: judge it
This part is for you, after CLAD finishes.

1. **Does it work?** Ask your agent which LEAF tests passed and which done criteria have no test.
2. **Walk around it.** Open the preview in Interactive Preview. Use WASD to move, Q and E to go down and up, and right-drag (or hold Shift) to look around. Clicking acts as a pinch. Stand where a user would and look at the task.
3. **Ask the three questions.**
   - Does it use what I'm looking at?
   - Does it put something in my space, where it belongs?
   - Does it free my hands or let me keep my eyes up?
   - Would it be just as good on a phone? If so, what would make it need the glasses?
4. **Check comfort.**
   - Everything I need is in view while I do the task. Nothing sits at the edges, behind me, or stuck to my face.
   - Every control is within reach of someone standing there.
   - Text reads easily from where I stand. No dark UI disappearing.
   - Things show when needed and get out of the way.
5. **Label what you know.** Write "logic proven" next to anything the tests and preview show working, and "feel unproven" next to anything only real glasses could tell you (comfort over time, real hand tracking, real recognition).
6. **Fix with design notes, not code.** Tell your agent what to change in design terms, for example: "Move the step card 15 cm lower and next to the pan. Make the Next button twice as big. Re-run the tests." If a fix takes under a minute, like nudging a panel, do it yourself in the scene.
7. **Submit.** For SPECS Hack Brussels '26: submit on Devpost before **Fri 11 Dec 13:00** (no extensions). The stage presentation is slides or video only, so record on-device footage early.
