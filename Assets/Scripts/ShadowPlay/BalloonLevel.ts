/**
 * BalloonLevel: GDD stretch level "Balloon" on the Shadow Play screen (book page 3, after the Cat).
 *
 * A gift crate rises on four balloons. Finger-tip shadows pop balloons; each pop removes lift.
 * Win: all balloons popped and the gift rests on the grass. Fail: gift floats off the top.
 * Everything is drawn as shadow (black, Min blending), matching BridgeLevel.
 */
import {FLOATS_PER_VERTEX, createFlatBuilder, pushVertex, replaceMesh} from "./FlatMesh"
import {FINGER_STARTS, PALM_LOOP} from "./HandPoseSource"
import {ShadowBoard} from "./ShadowBoard"
import {ShadowRenderer} from "./ShadowRenderer"
import {ShadowPlaySfxBank} from "./ShadowPlaySfxBank"
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"
import {isLevelOn} from "./LevelGate"

type State = "hidden" | "countdown" | "rising" | "won" | "escaped"

/** Points along a circular arc, angles in degrees (y up), in digit units (1 = digit height). */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number = 14): number[][] {
  const pts: number[][] = []
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return pts
}

const GLYPHS: {[d: number]: number[][][]} = {
  1: [[[0.14, 0.8], [0.36, 1.0], [0.36, 0.0]]],
  2: [arc(0.3, 0.73, 0.23, 165, -35).concat([[0.06, 0.0], [0.56, 0.0]])],
  3: [arc(0.29, 0.77, 0.2, 155, -90).concat(arc(0.29, 0.3, 0.27, 90, -155).slice(1))]
}

/** Finger tip joint indices (toWrist + 4 along each finger chain). */
const FINGER_TIPS = FINGER_STARTS.map((s) => s + 4)

interface BoneCollider {
  hand: number
  a: number
  b: number
  tr: Transform
  shape: CapsuleShape
  body: BodyComponent
}

interface Balloon {
  alive: boolean
  /** Offset from gift centre in board cm. */
  ox: number
  oy: number
  r: number
}

@component
export class BalloonLevel extends BaseScriptComponent {
  @input board: ShadowBoard
  @input shadows: ShadowRenderer

  @input
  @allowUndefined
  @hint("The pop-up book. The level only runs while the book is open on Page. Empty = the level stays off.")
  popUpBook: PopUpBookMain

  @input
  @hint("Testing only: run this level on every page without the book. Leave off; it logs a warning when on.")
  testWithoutBook: boolean = false

  @input
  @allowUndefined
  @hint("Optional SFX bank (pops, countdown, success).")
  sfx: ShadowPlaySfxBank

  @input
  @hint("Unlit vertex-colour material with Min blending (use the same one as the hand shadows: ShadowCast).")
  shadowMaterial: Material

  @input
  @hint("Book spread the level lives on (3 = Balloon, after the Cat).")
  page: number = 3

  @input
  @hint("Gift box width, cm on the screen.")
  giftWidth: number = 8

  @input
  @hint("Gift box height, cm on the screen.")
  giftHeight: number = 6

  @input
  @hint("Gift mass, kg.")
  giftMass: number = 2.5

  @input
  @hint("Upward lift force per intact balloon (kg cm / s^2). Four balloons overcome weight.")
  liftPerBalloon: number = 900

  @input
  @hint("Balloon radius, cm.")
  balloonRadius: number = 3.4

  @input
  @hint("Grass band height above the bottom of the screen, as a fraction of screen height.")
  grassHeight: number = 0.18

  @input
  @hint("Countdown digit height, cm on the screen.")
  digitHeight: number = 8

  @input
  @hint("After a win, turn to the next page by itself (else the level just starts again).")
  autoTurnOnWin: boolean = true

  @input
  @hint("How long the automatic page turn takes, s (medium = 1.4).")
  autoTurnTime: number = 1.4

  @input
  @hint("Show the physics colliders (debug).")
  debugColliders: boolean = false

  private builder: MeshBuilder
  private visual: RenderMeshVisual
  private physicsRoot: SceneObject
  private giftTr: Transform
  private gift: BodyComponent
  private ground: ColliderComponent
  private bones: BoneCollider[] = []
  private balloons: Balloon[] = []
  private verts: number[] = []
  private idx: number[] = []
  private state: State = "hidden"
  /** The book has been asked to turn the page after a win (until the page leaves). */
  private pageTurnAsked = false
  private timer = 0
  private time = 0
  private groundedAt = -1

  onAwake(): void {
    this.createEvent("OnStartEvent").bind(() => this.setup())
  }

  private setup(): void {
    const boardObj = this.board.getSceneObject()
    const obj = global.scene.createSceneObject("BalloonLevel")
    obj.setParent(boardObj)
    obj.getTransform().setLocalPosition(new vec3(0, 0, 0.08))
    this.builder = createFlatBuilder()
    const visual = obj.createComponent("Component.RenderMeshVisual") as RenderMeshVisual
    visual.mesh = this.builder.getMesh()
    if (this.shadowMaterial) visual.mainMaterial = this.shadowMaterial
    visual.setRenderOrder(this.board.isPinned ? 7 : 2)
    visual.enabled = false
    this.visual = visual

    this.physicsRoot = global.scene.createSceneObject("BalloonPhysics")
    this.physicsRoot.setParent(boardObj)
    this.physicsRoot.enabled = false

    this.makeGround()
    this.makeGift()
    this.makeHandColliders()
    this.resetBalloons()

    this.createEvent("UpdateEvent").bind(() => this.tick())
  }

  private makeGround(): void {
    const o = global.scene.createSceneObject("GrassGround")
    o.setParent(this.physicsRoot)
    const col = o.createComponent("Physics.ColliderComponent") as ColliderComponent
    col.fitVisual = false
    col.shape = Shape.createBoxShape()
    col.debugDrawEnabled = this.debugColliders
    this.ground = col
  }

  private makeGift(): void {
    const o = global.scene.createSceneObject("Gift")
    o.setParent(this.physicsRoot)
    this.giftTr = o.getTransform()
    const body = o.createComponent("Physics.BodyComponent") as BodyComponent
    body.fitVisual = false
    const shape = Shape.createBoxShape()
    shape.size = new vec3(this.giftWidth, this.giftHeight, 8)
    body.shape = shape
    body.mass = this.giftMass
    body.damping = 0.15
    body.angularDamping = 0.8
    body.dynamic = true
    body.debugDrawEnabled = this.debugColliders
    body.onCollisionEnter.add(() => (this.groundedAt = this.time))
    body.onCollisionStay.add(() => (this.groundedAt = this.time))
    this.gift = body
  }

  private makeHandColliders(): void {
    const pairs: number[][] = []
    for (const s of FINGER_STARTS) {
      const chain = [0, s, s + 1, s + 2, s + 3, s + 4]
      for (let i = 0; i < chain.length - 1; i++) pairs.push([chain[i], chain[i + 1]])
    }
    for (let i = 0; i < PALM_LOOP.length; i++) {
      pairs.push([PALM_LOOP[i], PALM_LOOP[(i + 1) % PALM_LOOP.length]])
    }
    for (let hand = 0; hand < 2; hand++) {
      for (const [a, b] of pairs) {
        const o = global.scene.createSceneObject("HandBone" + hand + "_" + a + "_" + b)
        o.setParent(this.physicsRoot)
        const body = o.createComponent("Physics.BodyComponent") as BodyComponent
        body.fitVisual = false
        body.dynamic = false
        const shape = Shape.createCapsuleShape()
        shape.axis = Axis.X
        shape.radius = 1
        shape.length = 1
        body.shape = shape
        body.debugDrawEnabled = this.debugColliders
        this.bones.push({hand, a, b, tr: o.getTransform(), shape, body})
      }
    }
  }

  private resetBalloons(): void {
    const r = this.balloonRadius
    // Cluster above the gift, matching the concept silhouette.
    this.balloons = [
      {alive: true, ox: -4.2, oy: this.giftHeight * 0.5 + r + 4.5, r},
      {alive: true, ox: 0.2, oy: this.giftHeight * 0.5 + r + 7.2, r},
      {alive: true, ox: 4.0, oy: this.giftHeight * 0.5 + r + 4.8, r},
      {alive: true, ox: 1.6, oy: this.giftHeight * 0.5 + r + 11.0, r}
    ]
  }

  private get halfW(): number {
    return this.board.width * 0.5
  }
  private get halfH(): number {
    return this.board.height * 0.5
  }
  private get grassY(): number {
    return -this.halfH + this.board.height * this.grassHeight
  }
  private get startY(): number {
    return this.grassY + this.giftHeight * 0.5 + 0.2
  }

  private layoutGround(): void {
    const box = Shape.createBoxShape()
    box.size = new vec3(this.board.width + 20, 8, 20)
    this.ground.shape = box
    this.ground.getSceneObject().getTransform().setLocalPosition(new vec3(0, this.grassY - 4, 0))
  }

  private isActive(): boolean {
    if (!this.board || !this.shadows) return false
    // One rule for every level (LevelGate): on only while the book is open on this level's page.
    return isLevelOn("Balloon", this.popUpBook, this.page, this.testWithoutBook)
  }

  private aliveCount(): number {
    let n = 0
    for (const b of this.balloons) if (b.alive) n++
    return n
  }

  private parkGift(): void {
    this.giftTr.setLocalPosition(new vec3(4, this.startY, 0))
    this.giftTr.setLocalRotation(quat.quatIdentity())
    this.gift.clearMotion()
    this.gift.velocity = vec3.zero()
    this.gift.angularVelocity = vec3.zero()
    this.resetBalloons()
  }

  private startCountdown(): void {
    this.layoutGround()
    this.parkGift()
    if (this.sfx) this.sfx.resetCountdownTicks()
    this.state = "countdown"
    this.timer = 3
  }

  private tick(): void {
    const dt = Math.min(0.05, getDeltaTime())
    this.time += dt
    if (!this.isActive()) {
      if (this.state !== "hidden") {
        this.state = "hidden"
        this.pageTurnAsked = false
        this.visual.enabled = false
        this.physicsRoot.enabled = false
      }
      return
    }
    if (this.state === "hidden") {
      this.layoutGround()
      this.visual.enabled = true
      this.physicsRoot.enabled = true
      print("[BalloonLevel] Balloon: 3, 2, 1...")
      this.startCountdown()
    }
    this.updateHandColliders()

    switch (this.state) {
      case "countdown":
        if (this.sfx) this.sfx.tickCountdown(this.timer)
        this.timer -= dt
        if (this.timer <= 0) {
          this.state = "rising"
          this.groundedAt = this.time
          print("[BalloonLevel] Go! Pop the balloons.")
        }
        break
      case "rising":
        this.applyLift()
        this.checkPops()
        this.checkWinFail()
        break
      case "won":
        this.timer -= dt
        if (this.timer <= 0 && !this.turnPageAfterWin()) this.startCountdown()
        break
      case "escaped":
        this.timer -= dt
        if (this.timer <= 0) this.startCountdown()
        break
    }
    this.keepOnPlane()
    this.draw()
  }

  /** After a win: turn to the next page (true), or false to just play again. */
  private turnPageAfterWin(): boolean {
    if (this.pageTurnAsked) return true
    if (!this.autoTurnOnWin || !this.popUpBook) return false
    this.pageTurnAsked = this.popUpBook.turnToNextPage(Math.max(0.3, this.autoTurnTime) * 1000)
    if (this.pageTurnAsked) print("[BalloonLevel] Won: turning to the next page.")
    return this.pageTurnAsked
  }

  private applyLift(): void {
    const n = this.aliveCount()
    if (n <= 0) return
    const force = n * this.liftPerBalloon
    this.gift.addForce(new vec3(0, force, 0), Physics.ForceMode.Force)
  }

  private checkPops(): void {
    const gp = this.giftTr.getLocalPosition()
    for (let i = 0; i < this.balloons.length; i++) {
      const b = this.balloons[i]
      if (!b.alive) continue
      const bx = gp.x + b.ox
      const by = gp.y + b.oy
      for (let hand = 0; hand < 2; hand++) {
        if (!this.shadows.isHandShown(hand)) continue
        for (const tip of FINGER_TIPS) {
          const j = this.shadows.getShadowJoint(hand, tip)
          const dx = j[0] - bx
          const dy = j[1] - by
          const reach = b.r + Math.max(0.8, j[2])
          if (dx * dx + dy * dy <= reach * reach) {
            b.alive = false
            if (this.sfx) this.sfx.playBalloonPop()
            print("[BalloonLevel] Pop! " + this.aliveCount() + " left.")
            break
          }
        }
        if (!b.alive) break
      }
    }
  }

  private get grounded(): boolean {
    return this.time - this.groundedAt < 0.15 || Math.abs(this.gift.velocity.y) < 2
  }

  private checkWinFail(): void {
    const p = this.giftTr.getLocalPosition()
    if (this.aliveCount() === 0 && this.grounded && p.y < this.grassY + this.giftHeight) {
      this.state = "won"
      this.timer = 2.5
      if (this.sfx) this.sfx.playSuccess()
      print("[BalloonLevel] Gift landed — all balloons popped!")
      return
    }
    if (this.aliveCount() > 0 && p.y > this.halfH - 2) {
      this.state = "escaped"
      this.timer = 1.6
      if (this.sfx) this.sfx.playFail()
      print("[BalloonLevel] The gift floated away!")
    }
  }

  private keepOnPlane(): void {
    const v = this.gift.velocity
    if (v.z !== 0) this.gift.velocity = new vec3(v.x, v.y, 0)
    const w = this.gift.angularVelocity
    if (w.x !== 0 || w.y !== 0) this.gift.angularVelocity = new vec3(0, 0, w.z)
    const p = this.giftTr.getLocalPosition()
    if (Math.abs(p.z) > 0.05) this.giftTr.setLocalPosition(new vec3(p.x, p.y, 0))
    // Soft walls so the gift stays on screen horizontally.
    if (p.x < -this.halfW + 4) {
      this.giftTr.setLocalPosition(new vec3(-this.halfW + 4, p.y, 0))
      if (v.x < 0) this.gift.velocity = new vec3(0, v.y, 0)
    } else if (p.x > this.halfW - 4) {
      this.giftTr.setLocalPosition(new vec3(this.halfW - 4, p.y, 0))
      if (v.x > 0) this.gift.velocity = new vec3(0, v.y, 0)
    }
    const e = this.giftTr.getLocalRotation().toEulerAngles()
    if (Math.abs(e.x) > 0.01 || Math.abs(e.y) > 0.01) {
      this.giftTr.setLocalRotation(quat.angleAxis(e.z, vec3.forward()))
    }
  }

  private updateHandColliders(): void {
    for (const bone of this.bones) {
      const shown = this.shadows.isHandShown(bone.hand)
      if (bone.body.enabled !== shown) bone.body.enabled = shown
      if (!shown) continue
      const a = this.shadows.getShadowJoint(bone.hand, bone.a)
      const b = this.shadows.getShadowJoint(bone.hand, bone.b)
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const len = Math.sqrt(dx * dx + dy * dy)
      const r = Math.max(0.3, Math.min(a[2], b[2]))
      if (Math.abs(bone.shape.length - len) > 0.15 || Math.abs(bone.shape.radius - r) > 0.1) {
        bone.shape.length = Math.max(0.01, len)
        bone.shape.radius = r
        bone.body.shape = bone.shape
      }
      bone.tr.setLocalPosition(new vec3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0))
      bone.tr.setLocalRotation(quat.angleAxis(Math.atan2(dy, dx), vec3.forward()))
    }
  }

  // ---------- drawing ----------

  private draw(): void {
    this.verts.length = 0
    this.idx.length = 0
    const hw = this.halfW
    const hh = this.halfH
    const gy = this.grassY

    this.drawGrass(hw, hh, gy)
    this.drawBranch(hw, hh)
    this.drawGiftAndBalloons()

    if (this.state === "countdown") {
      const d = Math.max(1, Math.min(3, Math.ceil(this.timer)))
      this.digit(d, 0, hh - Math.max(16, hh * 0.5) - this.digitHeight, this.digitHeight)
    }
    replaceMesh(this.builder, this.verts, this.idx)
  }

  private drawGrass(hw: number, hh: number, gy: number): void {
    const bottom = -hh - 2
    this.rect(-hw - 2, bottom, hw + 2, gy, 0)
    // Leafy stalks on the left.
    const stalks = [
      [-hw + 3, 5],
      [-hw + 6, 7],
      [-hw + 9, 4.5]
    ]
    for (const [sx, sh] of stalks) {
      this.line(sx, gy, sx, gy + sh, 0.35, 0)
      this.disc(sx - 1.2, gy + sh - 0.5, 1.4, 0)
      this.disc(sx + 1.0, gy + sh + 0.3, 1.2, 0)
      this.disc(sx, gy + sh + 1.2, 1.5, 0)
    }
    // Mushrooms on the right.
    this.drawMushroom(hw - 8, gy, 2.2)
    this.drawMushroom(hw - 4.5, gy, 1.5)
  }

  private drawMushroom(x: number, gy: number, s: number): void {
    this.rect(x - s * 0.25, gy, x + s * 0.25, gy + s * 1.1, 0)
    this.disc(x, gy + s * 1.15, s * 0.85, 0)
  }

  private drawBranch(hw: number, hh: number): void {
    const x0 = -hw - 1
    const y0 = hh - 2
    // Main limb.
    this.line(x0, y0, x0 + 18, y0 - 6, 1.2, 0)
    this.line(x0 + 10, y0 - 3, x0 + 16, y0 + 2, 0.8, 0)
    this.line(x0 + 12, y0 - 4, x0 + 22, y0 - 8, 0.7, 0)
    // Leaf clusters.
    const leaves = [
      [x0 + 8, y0 - 1],
      [x0 + 14, y0 + 1],
      [x0 + 17, y0 - 5],
      [x0 + 20, y0 - 7]
    ]
    for (const [lx, ly] of leaves) {
      this.disc(lx, ly, 2.2, 0)
      this.disc(lx + 1.5, ly - 1.2, 1.8, 0)
      this.disc(lx - 1.2, ly - 0.8, 1.6, 0)
    }
  }

  private drawGiftAndBalloons(): void {
    const p = this.giftTr.getLocalPosition()
    const e = this.giftTr.getLocalRotation().toEulerAngles()
    const ang = e.z
    const c = Math.cos(ang)
    const s = Math.sin(ang)
    const xf = (px: number, py: number): number[] => [p.x + px * c - py * s, p.y + px * s + py * c]

    const hw = this.giftWidth * 0.5
    const hh = this.giftHeight * 0.5
    // Gift box.
    this.poly([xf(-hw, -hh), xf(hw, -hh), xf(hw, hh), xf(-hw, hh)], 0)
    // Ribbon cross.
    this.poly([xf(-0.5, -hh), xf(0.5, -hh), xf(0.5, hh), xf(-0.5, hh)], 0.35)
    this.poly([xf(-hw, -0.45), xf(hw, -0.45), xf(hw, 0.45), xf(-hw, 0.45)], 0.35)
    // Bow on top.
    const bow = xf(0, hh + 0.8)
    this.disc(bow[0] - 1.2, bow[1], 1.1, 0)
    this.disc(bow[0] + 1.2, bow[1], 1.1, 0)
    this.disc(bow[0], bow[1] - 0.2, 0.7, 0)

    for (const b of this.balloons) {
      if (!b.alive) continue
      const q = xf(b.ox, b.oy)
      // String from bow to balloon.
      this.line(bow[0], bow[1], q[0], q[1] - b.r * 0.85, 0.25, 0.2)
      this.disc(q[0], q[1], b.r, 0)
      // Tiny knot under balloon.
      this.poly(
        [
          [q[0] - 0.5, q[1] - b.r],
          [q[0] + 0.5, q[1] - b.r],
          [q[0], q[1] - b.r - 1.0]
        ],
        0
      )
    }
  }

  private line(x0: number, y0: number, x1: number, y1: number, thick: number, shade: number): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const len = Math.max(0.0001, Math.sqrt(dx * dx + dy * dy))
    const nx = (-dy / len) * thick * 0.5
    const ny = (dx / len) * thick * 0.5
    this.poly(
      [
        [x0 + nx, y0 + ny],
        [x1 + nx, y1 + ny],
        [x1 - nx, y1 - ny],
        [x0 - nx, y0 - ny]
      ],
      shade
    )
  }

  private digit(d: number, cx: number, y0: number, h: number): void {
    const strokes = GLYPHS[d]
    if (!strokes) return
    const t = h * 0.12
    const x0 = cx - 0.3 * h
    for (const stroke of strokes) {
      for (let i = 0; i < stroke.length; i++) {
        const x = x0 + stroke[i][0] * h
        const y = y0 + stroke[i][1] * h
        this.disc(x, y, t * 0.5, 0.5)
        if (i > 0) this.line(x0 + stroke[i - 1][0] * h, y0 + stroke[i - 1][1] * h, x, y, t, 0.5)
      }
    }
  }

  private vertex(x: number, y: number, shade: number): number {
    const i = this.verts.length / FLOATS_PER_VERTEX
    pushVertex(this.verts, x, y, 0, 0, 0, shade, shade, shade, 1)
    return i
  }

  private poly(pts: number[][], shade: number): void {
    const first = this.vertex(pts[0][0], pts[0][1], shade)
    let prev = this.vertex(pts[1][0], pts[1][1], shade)
    for (let i = 2; i < pts.length; i++) {
      const cur = this.vertex(pts[i][0], pts[i][1], shade)
      this.tri(first, prev, cur)
      prev = cur
    }
  }

  private rect(x0: number, y0: number, x1: number, y1: number, shade: number): void {
    this.poly(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1]
      ],
      shade
    )
  }

  private disc(cx: number, cy: number, r: number, shade: number): void {
    const pts: number[][] = []
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
    this.poly(pts, shade)
  }

  private tri(a: number, b: number, c: number): void {
    const ax = this.verts[a * FLOATS_PER_VERTEX]
    const ay = this.verts[a * FLOATS_PER_VERTEX + 1]
    const bx = this.verts[b * FLOATS_PER_VERTEX]
    const by = this.verts[b * FLOATS_PER_VERTEX + 1]
    const cx = this.verts[c * FLOATS_PER_VERTEX]
    const cy = this.verts[c * FLOATS_PER_VERTEX + 1]
    const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (cross >= 0) this.idx.push(a, b, c)
    else this.idx.push(a, c, b)
  }
}
