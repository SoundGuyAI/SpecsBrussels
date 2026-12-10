# Shadow Play: animate the intro before Bridge

Animate the four prologue illustrations on the book's **Cover** spread. Use the concept cut for motion and order, and the Lens's existing prologue audio and subtitles for timing. The art should feel like a moving storybook. The last shot foreshadows Bridge; it must not start or solve the playable level.

## Art and motion, in order

Extract [the four PNGs](5-shadow-play-intro-images.tar.gz) and import them as textures through Lens Studio. Each is a 622 × 438 crop of the illustration, without the video's captions or title. The table gives the source filenames; these are flattened stills, not layered files. Use a few separate overlays or masks where independent motion matters.

| Concept video time (approx.) | Texture | Animate |
| --- | --- | --- |
| 0:00–0:03.5 | `shadow-play-intro-01-window-candle-and-cat.png` | Hold the window and cat silhouette. Add a subtle candle flicker, drifting diagonal rain, and a slow darkening before the dissolve. |
| 0:03.5–0:09.9 | `shadow-play-intro-02-flooded-road.png` | Dissolve from the window. Move the pale ripple lines across the flooded foreground and keep rain moving. Keep the lamps dark and hills steady. |
| 0:09.9–0:12.67 | `shadow-play-intro-03-cat-in-the-rain.png` | Give the frame a short slow push or gentle parallax. Keep the silhouetted cat readable and use a little foreground rain; don't stretch the source panel. |
| 0:12.67–0:15.58 | `shadow-play-intro-04-hand-shadows-and-lorry.png` | Start the two shadow hands apart and ease them together over the gap. Then roll a small lorry silhouette onto the joined hands. The baked PNG already has the hands joined and lorry visible, so use it as the final-pose reference. Mask those baked elements or recreate them as simple silhouette layers rather than sliding the entire still. |

## Wire it to the Lens, not to the MP4 clock

- Start from [`IntroNarrationLevel.ts`](../Assets/Scripts/ShadowPlay/IntroNarrationLevel.ts), which owns Cover entry, subtitles, skip, and leave-Cover cancellation. Confirm its existing scene bindings in Lens Studio before wiring art. Reuse the line callback rather than starting a second narrator or a free-running timer.
- For the current eight-line prologue in [`NarrationLines.ts`](../Assets/Scripts/ShadowPlay/NarrationLines.ts), hold or loop the window treatment for lines 01–04, switch to the flood on line 05, bring in the cat on line 06, then prompt with hands/lorry on line 07 and hold the end pose through line 08. Treat the table times as pacing references, not a hard 15-second limit for the in-game voice tracks.
- Keep live hand shadows readable above or beside the art, with subtitles unobstructed. Run the art only while Cover is active, clear it and stop its animations on skip or on leaving Cover, and preserve the existing replay behavior. Don't add an auto page turn or change Bridge gameplay. The next spread is Bridge, as mapped in [`BookLevels.ts`](../Assets/Scripts/ShadowPlay/BookLevels.ts).
- Check in Preview, then on SPECS: fresh Cover entry plays the four beats in order; skipping and turning early leave no stale art or animation; the Cover replay setting still works; Bridge opens cleanly and responds to the player's hands. Let Lens Studio create the import metadata and keep the repo's existing Git LFS setup for textures.
