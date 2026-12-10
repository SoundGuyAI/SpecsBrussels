import {scenariosIndex} from "Leaf.lspkg/Scenarios/decorator/ScenarioIndexDecorator"
import {ScenarioMetadata} from "Leaf.lspkg/Scenarios/scenario/ScenarioMetadata"
import {ShadowPlayBookSmokeScenario} from "./ShadowPlayBookSmokeScenario"

@component
export class LeafIndex extends BaseScriptComponent {
  @scenariosIndex
  static scenariosIndex: ScenarioMetadata[] = [
    {
      id: "shadow-play-book-smoke",
      typename: ShadowPlayBookSmokeScenario.getTypeName(),
    },
  ]
}
