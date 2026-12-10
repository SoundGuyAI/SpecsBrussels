# Shadow Play narration (prologue + Bridge)

Line WAVs and masters extracted from `docs/*shadow-play-narration*.tar.gz`.

## Wire in Lens Studio

1. Open this worktree project (`Base Template.esproj`).
2. Confirm WAVs under `Assets/ShadowPlayNarration/` import as File Audio Tracks (Lens may auto-import on open).
3. Add an empty SceneObject (e.g. under ShadowPlay managers) with:
   - `ShadowSubtitleBoard` — assign `board` + ShadowCast material
   - `IntroNarrationLevel` — assign `board`, `popUpBook`, `subtitles`, and `prologueTracks` = prologue-01..08 in order
4. On the existing `BridgeLevel` component:
   - assign the same `subtitles`
   - assign `bridgeIntroTracks` = bridge-01..06 in order
   - leave `playIntroNarration` on

## Flow

- **Cover**: prologue plays once with floating subtitle shadows.
- **Bridge page**: Bridge verse plays with floating subtitle shadows; game projections stay hidden and the lorry stays parked. When narration finishes (or you call `skipIntro()`), the cliffs/lorry appear and the usual 3-2-1 countdown runs. Retries do not replay narration.
