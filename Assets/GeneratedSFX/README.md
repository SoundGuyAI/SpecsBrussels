# Shadow Play — GeneratedSFX

Import this folder in Lens Studio, then assign tracks on `ShadowPlaySfxBank`.

## Bridge (lorry)
| File | Role | Source |
| --- | --- | --- |
| `lorry_idle.wav` | Engine loop | CC0 [qubodup](https://freesound.org/people/qubodup/sounds/187564/) |
| `sea_wash.wav` | Sea bed | Mixkit License preview |
| `grass_breeze.wav` | Outdoor bed | CC0 [kyles](https://freesound.org/people/kyles/sounds/454359/) |
| `splash.wav` | Fail splash | CC0 [cookies+policy](https://freesound.org/people/cookies+policy/sounds/563021/) |
| `success_fanfare.wav` | Win | Local synth |
| `countdown_tick.wav` | 3-2-1 | Local synth |
| `lamp_hum.wav` | Lamp bed | Local synth |

## Umbrella / cat
| File | Role | Source |
| --- | --- | --- |
| `rain_drops.wav` | Rain bed | CC0 [SamsterBirdies](https://freesound.org/people/SamsterBirdies/sounds/584268/) |
| `cat_purr.wav` | Dry-cat payoff | CC0 [rareguy27](https://freesound.org/people/rareguy27/sounds/690620/) |

## Balloon
| File | Role | Source |
| --- | --- | --- |
| `balloon_pop.wav` | Per-pop | CC0 [qubodup](https://freesound.org/people/qubodup/sounds/182856/) |
| `fail_thud.wav` | Gift escapes | Local synth |

## Book
`page_turn.wav`, `pop_up.wav` — local synth (also used by `PopUpBookAudioController` via `requireAsset`).

## Wiring
1. SceneObject `ShadowPlayAudio` with `ShadowPlaySfxBank` + `LevelAmbientDirector`.
2. Assign the WAV tracks on the bank.
3. `BridgeLevel.sfx` / `BalloonLevel.sfx` → bank; director `bookLevels` → `BookLevels`.
