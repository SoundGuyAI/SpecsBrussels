/**
 * PopUpBookPoseController: derives every pose from the 6 leaf turn values (0..1).
 * Owns: leaf rotations (via PopUpBookPage), pop-up rise per spread, closed->flat book rise.
 * Rise of spread s = open(leaf s-1 turned) x (1 - closing(leaf s turning over)); both sides share it.
 * @inputs: none (configured through init()).
 */
import {CLOSED_TILT_DEG, DEG, LEAF_COUNT} from "./PopUpBookSceneContracts"
import {clamp01} from "./PopUpBookSpreadData"
import {PopUpBookPage} from "./PopUpBookPage"
import {BuiltCard} from "./PopUpBookBuilder"

function smooth(x: number): number {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}

@component
export class PopUpBookPoseController extends BaseScriptComponent {
  private pages: PopUpBookPage[] = []
  private cards: BuiltCard[] = []
  private poseTr: Transform
  private turn: number[] = []

  init(pages: PopUpBookPage[], cards: BuiltCard[], poseRoot: SceneObject): void {
    this.pages = pages
    this.cards = cards
    this.poseTr = poseRoot.getTransform()
    this.turn = pages.map(() => 0)
    this.refreshAll()
  }

  getTurn(k: number): number {
    return this.turn[k]
  }

  /** Number of leaves resting on the left stack = index of the open spread. */
  getSpreadIndex(): number {
    let n = 0
    for (let k = 0; k < LEAF_COUNT; k++) if (this.turn[k] >= 0.5) n++
    return n
  }

  setLeafTurn(k: number, t: number): void {
    this.turn[k] = clamp01(t)
    this.pages[k].setTurn(this.turn[k])
    this.refreshAll()
  }

  private refreshAll(): void {
    // Book rises from the closed pose to flat as the first page opens.
    const open = smooth(this.turn[0] / 0.5)
    this.poseTr.setLocalRotation(quat.angleAxis((1 - open) * CLOSED_TILT_DEG * DEG, vec3.right()))
    for (const bc of this.cards) {
      const s = bc.spread
      const opened = s >= 1 ? this.turn[s - 1] : 1
      const closing = s < LEAF_COUNT ? this.turn[s] : 0
      const r = smooth((opened - 0.5) / 0.5) * (1 - smooth(closing / 0.4))
      bc.card.setRise(r)
      // Only draw the card while its spread can be seen: from when the leaf covering it starts to turn
      // until the next leaf has turned fully over it (no visible change, fewer draw calls).
      bc.card.setShown(opened > 0.001 && closing < 0.999)
    }
  }
}
