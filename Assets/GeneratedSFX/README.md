# Shadow Play — GeneratedSFX

Import this folder in Lens Studio, then assign tracks on `ShadowPlaySfxBank`.
Action one-shots are Mixkit / CC0 **real** recordings, gain-trimmed to stay subtle.

## Bridge (lorry)
| File | Role | Source |
| --- | --- | --- |
| `lorry_idle.wav` | Engine loop | CC0 [qubodup](https://freesound.org/people/qubodup/sounds/187564/) |
| `sea_wash.wav` | Sea bed | Mixkit License |
| `grass_breeze.wav` | Outdoor bed | CC0 [kyles](https://freesound.org/people/kyles/sounds/454359/) |
| `splash.wav` | Fail splash | CC0 [cookies+policy](https://freesound.org/people/cookies+policy/sounds/563021/) |
| `success_fanfare.wav` | Win (soft confirmation) | Mixkit [confirmation tone](https://mixkit.co/free-sound-effects/download/2867/) |
| `countdown_tick.wav` | 3-2-1 (real clock tick) | Mixkit [clock ticker single](https://mixkit.co/free-sound-effects/download/1061/) |
| `lamp_hum.wav` | Lamp bed | Local soft hum |

## Umbrella / cat
| File | Role | Source |
| --- | --- | --- |
| `rain_drops.wav` | Rain bed | CC0 [SamsterBirdies](https://freesound.org/people/SamsterBirdies/sounds/584268/) |
| `cat_purr.wav` | Dry-cat payoff | CC0 [rareguy27](https://freesound.org/people/rareguy27/sounds/690620/) |

## Balloon
| File | Role | Source |
| --- | --- | --- |
| `balloon_pop.wav` | Per-pop (normal pitch) | CC0 [LilMati – Pop 01](https://freesound.org/people/LilMati/sounds/506546/) |
| `balloon_pop_low.wav` / `balloon_pop_high.wav` | Same pop pitched ×0.84 / ×1.19, one per balloon | CC0 LilMati (as above) |
| `fail_thud.wav` | Soft wood fail | Mixkit [wood hard hit](https://mixkit.co/free-sound-effects/download/2182/) |

## Book
| File | Role | Source |
| --- | --- | --- |
| `page_turn.wav` | Page flip | Mixkit [page turn single](https://mixkit.co/free-sound-effects/download/1104/) |
| `pop_up.wav` | Pop-up rise | Mixkit [paper slide](https://mixkit.co/free-sound-effects/download/1530/) |

Also used by `PopUpBookAudioController` via `requireAsset` when Inspector slots are empty.

## Wiring
1. SceneObject `ShadowPlayAudio` with `ShadowPlaySfxBank` + `LevelAmbientDirector`.
2. Assign the WAV tracks on the bank (same filenames → re-import / refresh if needed).
3. `BridgeLevel.sfx` / `BalloonLevel.sfx` → bank; director `bookLevels` → `BookLevels`.
