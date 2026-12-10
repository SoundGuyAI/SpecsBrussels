# Handoff: Balloon level chapter

**Branch:** `feature/balloon-level`  
**Worktree:** `/Users/oded/Documents/SpecsProjects/SpecsBrussels-balloon`  
**Remote tip:** `origin/feature/balloon-level` @ `f13cd4c` — *Wire Balloon level gameplay and Shadow Play SFX into the scene.*  
**Do not work in** `/Users/oded/Documents/SpecsProjects/SpecsBrussels` (`main`) for this task.

Open Lens Studio on:

`/Users/oded/Documents/SpecsProjects/SpecsBrussels-balloon/Base Template.esproj`

Then fully restart the coding-assistant session if MCP still points at another worktree/project.

---

## Goal

Playable **Balloon** chapter after Bridge: gift rises on four balloons; finger-tip shadows pop them; land on grass = win; float off top = fail. Book spreads:

Cover → Bridge → **Balloon** → Umbrella → Catch → Puppet → Goal → The End  
(8 spreads / 7 leaves)

Concept art: `Assets/Concepts/balloons.png`

---

## Already done

| Area | Status |
|---|---|
| Book leaf/spread counts | `LEAF_COUNT = 7`, `SPREAD_COUNT = 8` in `Assets/PopUpBook/Scripts/PopUpBookSceneContracts.ts` |
| Balloon spread | Inserted after Bridge in `Assets/PopUpBook/Scripts/PopUpBookSpreadData.ts` (`levelId: "balloon"`) |
| BookLevels map | `"balloon"` at spread index 2 in `Assets/Scripts/ShadowPlay/BookLevels.ts` |
| Gameplay script | `Assets/Scripts/ShadowPlay/BalloonLevel.ts` (+ `.meta`) — page gate `page = 2`, silhouette art, lift, tip-pop, win/fail |
| Scene attach | `BalloonLevel` ScriptComponent under ShadowPlay (`BalloonLevelHost` object) in `Assets/Scene.scene`, wired like Bridge: `board`, `shadows`, `popUpBook`, `sfx`, `shadowMaterial` (ShadowCast), `page: 2` |
| SFX hooks | BalloonLevel calls `ShadowPlaySfxBank` (`playBalloonPop` / success / fail / countdown); bank + assets live on this branch |
| Docs | GDD §5.2 Balloon row + spread map; `docs/PROJECT-NOTES.md` Book line |

---

## Remaining work (for the next agent)

1. **Confirm Lens Studio loads this worktree**  
   After open, `ExecuteEditorCode` should report `projectDirectory` = `.../SpecsBrussels-balloon` and `scene.rootSceneObjects.length > 0`.  
   Earlier open left an empty scene once (0 roots) — if that happens, close/reopen the `.esproj` or restart Studio; do not keep mutating against an empty scene.

2. **Compile**  
   Run `RecompileTypeScriptTool`. Fix any BalloonLevel / book count errors.

3. **Preview sanity**  
   - Turn book Cover → Bridge → **Balloon** (spread index 2).  
   - Expect logs like `[BalloonLevel] Balloon: 3, 2, 1...` then Go.  
   - Silhouette: grass, branch, gift + 4 balloons.  
   - Ghost Hands / finger tips pop balloons; gift rises with lift, lands after all pops (win) or escapes top (fail + retry).  
   - Optional: confirm balloon pop SFX fires.

4. **Do not** replace Umbrella or shrink the book; do not edit the plan file.

5. **Ignore** dirty `Plugins/.../LeafPlugin/dist/* 2.js` deletions in the worktree unless the user asks — leave plugin noise out of commits.

---

## Key files

- `Assets/Scripts/ShadowPlay/BalloonLevel.ts` — gameplay  
- `Assets/Scripts/ShadowPlay/BookLevels.ts` — spread → levelId  
- `Assets/PopUpBook/Scripts/PopUpBookSpreadData.ts` — Balloon page cards  
- `Assets/PopUpBook/Scripts/PopUpBookSceneContracts.ts` — `LEAF_COUNT` / `SPREAD_COUNT`  
- `Assets/Scene.scene` — `BalloonLevel` / `BalloonLevelHost`  
- `Assets/Scripts/ShadowPlay/BridgeLevel.ts` — pattern reference (page gate, hand bones, flat silhouette mesh)  
- `Assets/Scripts/ShadowPlay/ShadowPlaySfxBank.ts` — SFX API used by BalloonLevel  

---

## Sibling worktrees (do not mix)

| Path | Branch |
|---|---|
| `SpecsBrussels` | `main` |
| `SpecsBrussels-balloon` | **`feature/balloon-level`** ← this handoff |
| `SpecsBrussels-sfx` | `shadow-play-environmental-sfx` |
| `SpecsBrussels-narration` | `feature/shadow-play-narration-intro` |
