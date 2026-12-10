/**
 * Minimal LEAF smoke: book + level wiring alive after preview start.
 * Does not automate page-turn (TurnTouch drag is flaky); asserts Cover state.
 */
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findSceneObjectByName, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {BookLevels} from "../ShadowPlay/BookLevels"

@component
export class ShadowPlayBookSmokeScenario extends Scenario {
  async run(): Promise<void> {
    // Allow PopUpBook build + BookLevels OnStart bind to finish.
    await sleep(2500)

    const popUpBook = findSceneObjectByName("PopUpBook")
    expect(!!popUpBook).toBe(true)
    expect(popUpBook!.enabled).toBe(true)

    const shadowPlay = findSceneObjectByName("ShadowPlay")
    expect(!!shadowPlay).toBe(true)
    expect(shadowPlay!.enabled).toBe(true)

    const bookLevelsObj = findSceneObjectByName("BookLevels")
    expect(!!bookLevelsObj).toBe(true)
    expect(bookLevelsObj!.enabled).toBe(true)

    const bookLevels = bookLevelsObj!.getComponent(BookLevels.getTypeName()) as BookLevels
    expect(!!bookLevels).toBe(true)

    const state = bookLevels.getActive()
    expect(state.spreadIndex).toBe(0)
    expect(state.name).toBe("Cover")
    expect(state.isLevel).toBe(false)
    expect(state.levelId).toBeNull()

    // Runtime-built page-turn collider from PopUpBookBuilder (NAMES.touch).
    const turnTouch = findSceneObjectByName("TurnTouch")
    expect(!!turnTouch).toBe(true)
    expect(turnTouch!.enabled).toBe(true)

    // Narration wiring (Cover intro + floating subtitle shadows before Bridge/lorry).
    const intro = findSceneObjectByName("IntroNarration")
    expect(!!intro).toBe(true)
    expect(intro!.enabled).toBe(true)
    const subs = findSceneObjectByName("ShadowSubtitles")
    expect(!!subs).toBe(true)
    expect(subs!.enabled).toBe(true)
    const systems = findSceneObjectByName("ShadowSystems")
    expect(!!systems).toBe(true)
  }
}
