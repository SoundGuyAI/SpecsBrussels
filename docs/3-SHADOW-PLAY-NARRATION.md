# Shadow Play narration: The Long Way Home

Handoff for Cursor and Lens Studio. This package adds English Gemini narration masters and integration notes only. It does not change the Lens scene, scripts or level order.

## Get the clips

From the repo root, extract the accompanying `shadow-play-narration-en.tar.gz` archive from `docs/`. The wildcard also handles a numeric prefix added by a browser upload:

```sh
tar -xzf docs/*shadow-play-narration-en.tar.gz
```

The `shadow-play-narration-en/` folder contains ten mono 24 kHz, 16-bit PCM WAVs, matching UTF-8 scripts in `transcript/`, and `SHA256SUMS` for the masters. The archive is source media. When committing imported assets under `Assets/`, use Git LFS as required by the project's `.gitattributes`; commit Lens Studio's generated metadata alongside them. Do not change the repository's LFS rules.

| Clip ID / WAV stem | Cue |
| --- | --- |
| `prologue` | Once the book and board are ready, before the first playable chapter. |
| `bridge` | Join both hand shadows to span the gap for the lorry. |
| `shield` | Protect the cat from the rain. |
| `steer` | Guide the boulder over the cottage. |
| `stop` | Raise a hand between the hawk and the little bird. |
| `find` | Frame the mushroom with a hand shadow. |
| `morph` | Give the moose silhouette its antlers. |
| `cut` | Snip the tall grass. |
| `pop` | Pop the balloons holding the box. The candle is a story detail, not a required game asset. |
| `ending` | Once the final playable chapter is completed and the end spread is reached. |

Map by semantic ID, not page number. The level order isn't locked. Leave unmatched pages silent. Don't rename the legacy `umbrella`, `catch`, `puppet` or `goal` IDs to fit the script; map `umbrella` to `shield` only if that page becomes the cat-in-rain scene. There is no Count clip.

## Wire it in Lens Studio

1. Open `Base Template.esproj`. Import the relevant WAVs as **File Audio Track** assets, for example into `Assets/ShadowPlayNarration/`. Confirm one imports and plays in Preview first. Use one non-spatial `AudioComponent` for narration. `Assets/PopUpBook/Scripts/PopUpBookAudioController.ts` shows the existing audio pattern; keep narration separate from music and SFX. Assign the `audioTrack` and use `play(1)`, not looping. Duck music if needed and restore it on finish, skip or cancellation.
2. `Assets/Scripts/ShadowPlay/BookLevels.ts` exposes `getActive()` and `addLevelListener()`; `Assets/PopUpBook/Scripts/PopUpBookRuntime.ts` reports spread changes. Wait for the page to settle and the board to be ready. Match level IDs for active chapters; use deliberate story-entry and story-completion events for the prologue and ending, because those spreads have no level ID.
3. Play each intro once on deliberate chapter entry, not on retry or repositioning. Offer skip and, if useful, replay. Invalidate the current playback token before stopping on a page turn, restart or skip; scope `setOnFinish` to that token and active level. Release the intro gate exactly once on completion or skip. Missing or disabled audio must fall through immediately.
4. In `Assets/Scripts/ShadowPlay/BridgeLevel.ts`, leave hands and shadows live, but park the lorry on first entry until the intro finishes or is skipped. Then release the existing three-second countdown. Do not gate retries or change the physics and success/fall loop. Implement Bridge first; wire the other clips as their pages become playable.
5. If captioning, use the supplied text with verse breaks intact. Take timings from the imported assets, not hardcoded durations. No runtime TTS, credentials or network calls are needed.

## Test in Preview and on Specs

- Prologue and Bridge each play once. Skip starts the countdown once. Retry does not replay narration. Repositioning does not restart the chapter.
- Rapid page turns, restart and missing audio do not leave overlapping speech, a stuck game or a stale countdown. Voice remains clear above music and SFX.
- The ending follows story completion. A new run resets the story flags. Imported assets and their Lens metadata round-trip in a fresh LFS-enabled clone.

Snap references: [Audio Tracks](https://www.developers.snap.com/lens-studio/features/audio/audio-track-assets) and [AudioComponent](https://www.developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.AudioComponent.html).
