import { hexToRgb, rgbToHex } from '../domain/color'
import {
  MAX_VOLUME_ML,
  gasMolesOf,
  pressureKPaOf,
  type EngineState,
} from '../domain/engine'
import { isHeating } from '../domain/operations'
import { REACTIONS_BY_ID } from '../domain/reactions'
import { REAGENTS_BY_ID } from '../domain/reagents'
import { getSpecies } from '../domain/species'
import type { EngineEvent, Species } from '../domain/types'
import { CUBE, PALETTE, clamp, easeOutCubic, mulberry32 } from './theme'

const SCENE_W = 900
const SCENE_H = 640

/** 前表面（外沿）四条边 */
const FRONT = {
  left: CUBE.cx - CUBE.half,
  right: CUBE.cx + CUBE.half,
  top: CUBE.cy - CUBE.half,
  bottom: CUBE.cy + CUBE.half,
}

/** 内壁：液体、沉淀、粒子都在这一块方形里计算 */
const INNER = {
  left: CUBE.cx - CUBE.innerHalf,
  right: CUBE.cx + CUBE.innerHalf,
  top: CUBE.cy - CUBE.innerHalf,
  bottom: CUBE.cy + CUBE.innerHalf,
}

/** 背面（外沿）四条边，由前表面沿进深方向平移得到 */
const BACK = {
  left: FRONT.left + CUBE.depthX,
  right: FRONT.right + CUBE.depthX,
  top: FRONT.top + CUBE.depthY,
  bottom: FRONT.bottom + CUBE.depthY,
}

const FLAME_COLORS: Record<string, string> = {
  orange: '#FF9B52',
  blue: '#7FC6FF',
  violet: '#B58BFF',
  white: '#FFF6E0',
}

function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function hashString(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** 往深色方向压一点，给白色沉淀和淡色火焰做出可见的边界（始终返回 hex） */
function shade(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex)
  const dark = { r: 74, g: 92, b: 88 }
  const mix = (from: number, to: number) => Math.round(from + (to - from) * amount)
  return rgbToHex({
    r: mix(r, dark.r),
    g: mix(g, dark.g),
    b: mix(b, dark.b),
  })
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/** 前表面的内壁方形 */
function pathInner(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.rect(INNER.left, INNER.top, CUBE.innerHalf * 2, CUBE.innerHalf * 2)
}

/** 前表面（外沿）方形 */
function pathFront(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.rect(FRONT.left, FRONT.top, CUBE.half * 2, CUBE.half * 2)
}

/** 顶面：向右上方退进去的平行四边形 */
function pathTopFace(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.moveTo(FRONT.left, FRONT.top)
  ctx.lineTo(FRONT.right, FRONT.top)
  ctx.lineTo(BACK.right, BACK.top)
  ctx.lineTo(BACK.left, BACK.top)
  ctx.closePath()
}

/** 右侧面 */
function pathSideFace(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.moveTo(FRONT.right, FRONT.top)
  ctx.lineTo(BACK.right, BACK.top)
  ctx.lineTo(BACK.right, BACK.bottom)
  ctx.lineTo(FRONT.right, FRONT.bottom)
  ctx.closePath()
}

/**
 * 内壁上的一块竖直四边形：给「右侧面里看得见的液体」用。
 * 前表面与右侧面共享右边这条棱，液面在 3D 里是水平面，
 * 斜投影之后在右侧面上表现为向右上抬升的一条斜边。
 */
function pathInnerSide(ctx: CanvasRenderingContext2D, top: number, bottom: number) {
  ctx.beginPath()
  ctx.moveTo(INNER.right, top)
  ctx.lineTo(INNER.right + CUBE.depthX, top + CUBE.depthY)
  ctx.lineTo(INNER.right + CUBE.depthX, bottom + CUBE.depthY)
  ctx.lineTo(INNER.right, bottom)
  ctx.closePath()
}

interface Mote {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  phase: number
}

interface Smoke {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
  maxLife: number
  color: string
}

interface Bubble {
  x: number
  y: number
  r: number
  speed: number
  phase: number
  alpha: number
  color: string
}

interface Ember {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
}

interface Pour {
  kind: 'pour' | 'solid' | 'drop' | 'gas'
  color: string
  start: number
  duration: number
  seed: number
}

/**
 * 「关注反应」用的概念容器：一个密闭的透明玻璃立方体。
 *
 * 现实里并不存在这种容器，它把实验简化成“一个能装下任何试剂、看得见任何现象的箱子”：
 * 液体沉在箱底，气体充满整个箱体，白烟、水雾、火焰都在箱内演化。
 * 立方体是密封的（没有瓶口），但它仍然接受试剂——加试剂的动画从顶面注入，
 * 这一点和原来“有瓶颈却是密封的”是同一套设定。
 * 同一种体系切到「关注操作」时仍然用真实烧杯绘制，两边共用同一份引擎状态。
 */
export class VesselRenderer {
  private time = 0
  private volume = 0
  private color = PALETTE.glass
  private turbidity = 0
  private turbidityColor = '#F2F0E8'
  private temperature = 25
  private ph = 7
  private gasMoles = 0
  private gasColor = '#DCE8E8'
  private condensation = 0
  private flameCapable = false
  private flash = 0
  private endFlash = 0
  private activeFlame = 0
  private flameColor = '#FF9B52'
  private motes: Mote[] = []
  private smoke: Smoke[] = []
  private bubbles: Bubble[] = []
  private embers: Ember[] = []
  private pours: Pour[] = []
  private lastGas = new Map<string, number>()
  private rand = mulberry32(60321)
  private smokeDebt = 0

  constructor() {
    for (let i = 0; i < 70; i += 1) {
      this.motes.push(this.makeMote())
    }
  }

  private makeMote(): Mote {
    const span = CUBE.innerHalf - 14
    return {
      x: CUBE.cx + (this.rand() * 2 - 1) * span,
      y: CUBE.cy + (this.rand() * 2 - 1) * span,
      vx: (this.rand() - 0.5) * 9,
      vy: (this.rand() - 0.5) * 9 - 3,
      r: 1 + this.rand() * 1.3,
      phase: this.rand() * Math.PI * 2,
    }
  }

  handleEvents(events: EngineEvent[]) {
    for (const event of events) {
      if (event.type === 'add') {
        const reagent = REAGENTS_BY_ID[event.reagentId]
        if (!reagent) continue
        this.pours.push({
          kind: reagent.addAnimation,
          color: reagent.color,
          start: this.time,
          duration: reagent.addAnimation === 'gas' ? 1.4 : 1.05,
          seed: hashString(`${event.reagentId}-${event.at}`),
        })
      } else if (event.type === 'reaction-start') {
        const reaction = REACTIONS_BY_ID[event.reactionId]
        this.flash = 1
        // 只有带火焰效应的反应（燃烧）才画火焰；
        // 溶液里的沉淀、中和也会闪一下，但那是整屏闪光，不是火苗
        this.flameCapable = Boolean(reaction?.effects?.flame)
        this.flameColor =
          FLAME_COLORS[reaction?.effects?.flame ?? 'orange'] ?? FLAME_COLORS.orange
      } else if (event.type === 'reaction-end') {
        this.endFlash = 1
      } else if (event.type === 'reset') {
        // 重来一次：箱里的所有视觉残留都清掉，
        // 否则上一场的火焰、箱壁水雾、烟点会带到下一场实验里
        this.pours = []
        this.smoke = []
        this.embers = []
        this.bubbles = []
        this.volume = 0
        this.turbidity = 0
        this.condensation = 0
        this.gasMoles = 0
        this.flash = 0
        this.endFlash = 0
        this.activeFlame = 0
        this.flameCapable = false
        this.smokeDebt = 0
        this.lastGas.clear()
      }
    }
  }

  update(dt: number, state: EngineState) {
    this.time += dt

    this.volume += (state.volumeMl - this.volume) * Math.min(1, dt * 5.5)
    if (Math.abs(state.volumeMl - this.volume) < 0.02) this.volume = state.volumeMl
    this.color = this.mix(this.color, state.solutionColor, Math.min(1, dt * 4.2))
    this.turbidity += (state.turbidity - this.turbidity) * Math.min(1, dt * 3.2)
    this.turbidityColor = this.mix(
      this.turbidityColor,
      state.turbidityColor,
      Math.min(1, dt * 2.6),
    )
    this.temperature += (state.temperatureC - this.temperature) * Math.min(1, dt * 3)
    this.ph += (state.ph - this.ph) * Math.min(1, dt * 4)
    this.flash = Math.max(0, this.flash - dt * 1.5)
    this.endFlash = Math.max(0, this.endFlash - dt * 1.1)

    // 燃烧中的火焰要一直烧到反应结束，而不是闪一下就消失
    const burning = Boolean(state.active?.reaction.effects?.flame)
    this.activeFlame += ((burning ? 1 : 0) - this.activeFlame) * Math.min(1, dt * 5)

    // 箱内气体：总量与主色
    let gasMoles = 0
    let dominant: Species | null = null
    for (const [speciesId, moles] of state.amounts) {
      const species = getSpecies(speciesId)
      if (species.phase !== 'g' || moles <= 1e-8) continue
      gasMoles += moles
      if (!dominant || moles > (state.amounts.get(dominant.id) ?? 0)) dominant = species
    }
    this.gasMoles += (gasMoles - this.gasMoles) * Math.min(1, dt * 3.2)
    if (dominant) {
      this.gasColor = this.mix(this.gasColor, dominant.color, Math.min(1, dt * 2))
    }

    // 箱壁水雾：由“生成水”的反应点亮，之后缓慢消退
    const water = state.compounds.get('H2O')
    const hasWater = Boolean(water && water.moles > 1e-5 && water.origin === 'product')
    const waterTarget = hasWater ? 1 : 0
    const waterRate = hasWater ? 1.6 : 0.035
    this.condensation = clamp(
      this.condensation + (waterTarget - this.condensation) * Math.min(1, dt * waterRate),
      0,
      1,
    )

    for (const mote of this.motes) {
      mote.phase += dt * 0.9
      mote.x += (mote.vx + Math.sin(mote.phase) * 4) * dt
      mote.y += (mote.vy + Math.cos(mote.phase * 1.3) * 3) * dt
      this.keepInsideCube(mote, 12)
    }

    // 白烟：沉淀/烟状产物持续生成细小颗粒
    let suspended = 0
    for (const speciesId of state.suspended.keys()) {
      const species = getSpecies(speciesId)
      if (species.isPrecipitate) suspended += state.suspended.get(speciesId) ?? 0
    }
    if (suspended > 1e-6) {
      this.smokeDebt += dt * 34
      while (this.smokeDebt >= 1) {
        this.smokeDebt -= 1
        this.spawnSmoke()
      }
    } else {
      this.smokeDebt = 0
    }
    this.smoke = this.smoke.filter((item) => {
      item.life -= dt
      item.x += item.vx * dt
      item.y += item.vy * dt
      item.vy -= 4 * dt
      item.vx *= 0.99
      // 有液体时烟点不冒到液面以上
      if (this.volume > 1) {
        item.y = Math.max(item.y, this.liquidTop() + 4)
      }
      return item.life > 0
    })

    // 溶液里冒泡（立方体里也能做溶液实验）
    for (const [speciesId, moles] of state.gases) {
      const previous = this.lastGas.get(speciesId) ?? 0
      this.lastGas.set(speciesId, moles)
      if (moles <= previous) continue
      const species = getSpecies(speciesId)
      const count = clamp(Math.round((moles - previous) * 70000), 1, 10)
      for (let i = 0; i < count; i += 1) this.spawnBubble(species)
    }
    const liquidTop = this.liquidTop()
    this.bubbles = this.bubbles.filter((bubble) => {
      bubble.y -= bubble.speed * dt
      bubble.phase += dt * 2.4
      bubble.x += Math.sin(bubble.phase) * 0.3
      const alive = bubble.y > liquidTop + 3 && this.volume > 1
      if (!alive) bubble.alpha -= dt * 3
      return bubble.alpha > 0.02 && bubble.y > liquidTop
    })

    // 火花只属于燃烧：沉淀、中和这类反应只有闪光，不该溅出火星
    if (this.flameCapable && Math.max(this.flash, this.activeFlame) > 0.12) {
      const count = Math.round(Math.max(this.flash, this.activeFlame) * 4)
      for (let i = 0; i < count; i += 1) this.spawnEmber()
    }
    this.embers = this.embers.filter((ember) => {
      ember.life -= dt
      ember.x += ember.vx * dt
      ember.y += ember.vy * dt
      ember.vy -= 10 * dt
      ember.vx *= 0.98
      return ember.life > 0
    })

    this.pours = this.pours.filter((pour) => this.time - pour.start < pour.duration)
  }

  private mix(from: string, to: string, t: number): string {
    const a = hexToRgb(from)
    const b = hexToRgb(to)
    return rgbToHex({
      r: a.r + (b.r - a.r) * t,
      g: a.g + (b.g - a.g) * t,
      b: a.b + (b.b - a.b) * t,
    })
  }

  private keepInsideCube(point: { x: number; y: number }, margin: number) {
    const limit = CUBE.innerHalf - margin
    point.x = clamp(point.x, CUBE.cx - limit, CUBE.cx + limit)
    point.y = clamp(point.y, CUBE.cy - limit, CUBE.cy + limit)
  }

  private spawnSmoke() {
    // 有液体时烟点只出现在液体里（浑浊），没有液体时弥漫整个箱体
    if (this.volume > 1) {
      const top = this.liquidTop() + 5
      const bottom = INNER.bottom - 6
      const span = CUBE.innerHalf - 10
      this.smoke.push({
        x: CUBE.cx + (this.rand() * 2 - 1) * span,
        y: top + this.rand() * Math.max(4, bottom - top),
        vx: (this.rand() - 0.5) * 10,
        // 溶液里的沉淀颗粒要往下沉，不能像气泡那样飘
        vy: 4 + this.rand() * 8,
        r: 1.3 + this.rand() * 2.4,
        life: 1.1 + this.rand() * 1.2,
        maxLife: 2.3,
        color: this.turbidityColor,
      })
      return
    }
    const span = CUBE.innerHalf - 24
    this.smoke.push({
      x: CUBE.cx + (this.rand() * 2 - 1) * span,
      y: CUBE.cy + (this.rand() * 2 - 1) * span,
      vx: (this.rand() - 0.5) * 14,
      vy: (this.rand() - 0.5) * 10,
      r: 2.4 + this.rand() * 5.2,
      life: 1.8 + this.rand() * 1.8,
      maxLife: 3.6,
      color: this.turbidityColor,
    })
  }

  private spawnBubble(species: Species) {
    this.bubbles.push({
      x: CUBE.cx + (this.rand() - 0.5) * (CUBE.innerHalf * 2 - 40),
      y: INNER.bottom - 18 - this.rand() * 40,
      r: 1.8 + this.rand() * 3.6,
      speed: 34 + this.rand() * 46,
      phase: this.rand() * Math.PI * 2,
      alpha: 0.8,
      color: species.color,
    })
  }

  private spawnEmber() {
    const x = CUBE.cx + (this.rand() - 0.5) * 70
    const y = INNER.bottom - 46 - this.rand() * 20
    this.embers.push({
      x,
      y,
      vx: (this.rand() - 0.5) * 46,
      vy: 26 + this.rand() * 52,
      life: 0.5 + this.rand() * 0.9,
      maxLife: 1.4,
      size: 1.2 + this.rand() * 2.2,
      color: shade(this.flameColor, 0.28),
    })
  }

  private get fill(): number {
    return clamp(this.volume / MAX_VOLUME_ML, 0, 1)
  }

  /** 立方体截面是等宽的，液面高度与体积成正比——不需要球缺那种二分 */
  private liquidTop(): number {
    if (this.fill <= 0.002) return INNER.bottom
    return INNER.bottom - this.fill * CUBE.innerHalf * 2
  }

  private clipInner(ctx: CanvasRenderingContext2D) {
    pathInner(ctx)
    ctx.clip()
  }

  draw(ctx: CanvasRenderingContext2D, state: EngineState) {
    this.drawBackdrop(ctx)
    this.drawGlassBack(ctx)
    this.drawGas(ctx)

    ctx.save()
    this.clipInner(ctx)
    this.drawLiquid(ctx)
    this.drawSediment(ctx, state)
    this.drawBulkSolids(ctx, state)
    this.drawSmoke(ctx)
    this.drawBubbles(ctx)
    this.drawCondensation(ctx)
    this.drawFlame(ctx)
    this.drawEmbers(ctx)
    ctx.restore()

    // 右侧面里看得见的液体：在裁剪区之外单独画，液面沿着进深方向斜上去
    this.drawSideLiquid(ctx)
    // 顶面投下来的光落在液面上
    this.drawLiquidSurface(ctx)

    this.drawGlassFront(ctx)
    this.drawHeatSource(ctx, state)
    this.drawElectrodes(ctx, state)
    this.drawPours(ctx)
    this.drawReadouts(ctx, state)

    if (state.amounts.size === 0 && this.volume < 0.5) {
      this.drawEmptyHint(ctx)
    }
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D) {
    const bg = ctx.createLinearGradient(0, 0, SCENE_W * 0.4, SCENE_H)
    bg.addColorStop(0, '#F8F4EB')
    bg.addColorStop(0.55, PALETTE.paper)
    bg.addColorStop(1, PALETTE.paperDeep)
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, SCENE_W, SCENE_H)

    ctx.save()
    ctx.strokeStyle = 'rgba(28,42,35,0.045)'
    ctx.lineWidth = 1
    for (let x = 0; x <= SCENE_W; x += 45) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, SCENE_H)
      ctx.stroke()
    }
    for (let y = 0; y <= SCENE_H; y += 45) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(SCENE_W, y)
      ctx.stroke()
    }
    ctx.restore()

    ctx.save()
    const halo = ctx.createRadialGradient(
      CUBE.cx,
      CUBE.cy - 30,
      40,
      CUBE.cx,
      CUBE.cy,
      CUBE.half * 2.2,
    )
    halo.addColorStop(0, 'rgba(255,255,255,0.85)')
    halo.addColorStop(0.5, 'rgba(255,252,244,0.4)')
    halo.addColorStop(1, 'rgba(255,252,244,0)')
    ctx.fillStyle = halo
    ctx.fillRect(0, 0, SCENE_W, SCENE_H)
    ctx.restore()

    // 落地阴影：立方体是方的，投影也就跟着偏方一点
    ctx.save()
    const shadowCx = CUBE.cx + CUBE.depthX / 2
    const shadow = ctx.createRadialGradient(
      shadowCx,
      CUBE.floorShadowY,
      8,
      shadowCx,
      CUBE.floorShadowY,
      CUBE.half + 44,
    )
    shadow.addColorStop(0, 'rgba(72,92,84,0.2)')
    shadow.addColorStop(0.55, 'rgba(72,92,84,0.09)')
    shadow.addColorStop(1, 'rgba(72,92,84,0)')
    ctx.fillStyle = shadow
    ctx.beginPath()
    ctx.ellipse(shadowCx, CUBE.floorShadowY, CUBE.half + 34, 22, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    ctx.save()
    ctx.fillStyle = 'rgba(28,42,35,0.4)'
    ctx.font = '600 10px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText('CHEMI LAB · CUBE 01', 58, 232)
    ctx.fillStyle = 'rgba(28,42,35,0.22)'
    ctx.font = '500 9px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText('概念容器 / CONCEPT VESSEL', 58, 250)
    ctx.restore()
  }

  private drawGlassBack(ctx: CanvasRenderingContext2D) {
    ctx.save()

    // 顶面：光从上方来，最亮
    const top = ctx.createLinearGradient(0, BACK.top, 0, FRONT.top)
    top.addColorStop(0, 'rgba(255,255,255,0.82)')
    top.addColorStop(0.6, 'rgba(232,243,245,0.6)')
    top.addColorStop(1, 'rgba(214,232,236,0.5)')
    pathTopFace(ctx)
    ctx.fillStyle = top
    ctx.fill()

    // 右侧面：偏一点冷灰，把厚度做出来
    const side = ctx.createLinearGradient(FRONT.right, 0, BACK.right, 0)
    side.addColorStop(0, 'rgba(219,235,239,0.55)')
    side.addColorStop(1, 'rgba(196,220,226,0.68)')
    pathSideFace(ctx)
    ctx.fillStyle = side
    ctx.fill()

    // 前表面：极淡的玻璃底色，让后面的液体颜色吃得准
    const front = ctx.createLinearGradient(0, FRONT.top, 0, FRONT.bottom)
    front.addColorStop(0, 'rgba(255,255,255,0.42)')
    front.addColorStop(0.5, 'rgba(236,246,248,0.28)')
    front.addColorStop(1, 'rgba(206,226,230,0.44)')
    pathFront(ctx)
    ctx.fillStyle = front
    ctx.fill()

    // 内壁的一圈暗角：没有它，白色沉淀/白烟在近白的底色上完全看不出来
    const vignette = ctx.createRadialGradient(
      CUBE.cx,
      CUBE.cy,
      CUBE.innerHalf * 0.45,
      CUBE.cx,
      CUBE.cy,
      CUBE.innerHalf * 1.32,
    )
    vignette.addColorStop(0, 'rgba(96,132,140,0)')
    vignette.addColorStop(0.68, 'rgba(96,132,140,0.05)')
    vignette.addColorStop(1, 'rgba(96,132,140,0.16)')
    ctx.fillStyle = vignette
    pathInner(ctx)
    ctx.fill()

    // 背面两条可见的棱（顶边与右边），内壁边缘浅浅一道
    ctx.lineWidth = 1.2
    ctx.strokeStyle = 'rgba(122,164,172,0.32)'
    ctx.beginPath()
    ctx.moveTo(BACK.left, BACK.top)
    ctx.lineTo(BACK.right, BACK.top)
    ctx.lineTo(BACK.right, BACK.bottom)
    ctx.stroke()

    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(126,166,172,0.22)'
    ctx.beginPath()
    ctx.rect(INNER.left, INNER.top, CUBE.innerHalf * 2, CUBE.innerHalf * 2)
    ctx.stroke()

    ctx.restore()
  }

  private drawGas(ctx: CanvasRenderingContext2D) {
    const density = clamp(this.gasMoles / 0.12, 0, 1)
    if (density < 0.01) return
    const alpha = 0.13 + density * 0.26
    ctx.save()
    ctx.fillStyle = withAlpha(this.gasColor, alpha)
    pathInner(ctx)
    ctx.fill()
    // 右侧面也能看见箱里的气体，透明度略高一点就像透过第二层玻璃
    ctx.fillStyle = withAlpha(this.gasColor, alpha * 0.62)
    pathInnerSide(ctx, INNER.top, INNER.bottom)
    ctx.fill()

    // 气体本身几乎无色，用漂浮的小颗粒表达“箱里充满了气体”
    const moteColor = shade(this.gasColor, 0.24)
    ctx.save()
    this.clipInner(ctx)
    for (const mote of this.motes) {
      ctx.globalAlpha = 0.16 + density * 0.3
      ctx.fillStyle = moteColor
      ctx.beginPath()
      ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
    ctx.restore()
  }

  private drawLiquid(ctx: CanvasRenderingContext2D) {
    if (this.volume < 0.4) return
    const top = this.liquidTop()

    ctx.save()
    const body = ctx.createLinearGradient(0, top, 0, INNER.bottom)
    body.addColorStop(0, withAlpha(this.color, 0.44))
    body.addColorStop(0.5, withAlpha(this.color, 0.6))
    body.addColorStop(1, withAlpha(this.color, 0.76))
    ctx.fillStyle = body
    ctx.fillRect(INNER.left, top, CUBE.innerHalf * 2, INNER.bottom - top)

    if (this.turbidity > 0.02) {
      ctx.globalAlpha = clamp(this.turbidity * 0.72, 0, 0.76)
      ctx.fillStyle = this.turbidityColor
      ctx.fillRect(INNER.left, top, CUBE.innerHalf * 2, INNER.bottom - top)
      ctx.globalAlpha = 1
    }

    // 液体自身的厚度：越靠下越暗一点，浅色浑浊液才不会和空箱壁糊成一片
    const depth = ctx.createLinearGradient(0, top, 0, INNER.bottom)
    depth.addColorStop(0, 'rgba(62,92,98,0)')
    depth.addColorStop(1, 'rgba(62,92,98,0.16)')
    ctx.fillStyle = depth
    ctx.fillRect(INNER.left, top, CUBE.innerHalf * 2, INNER.bottom - top)
    ctx.restore()
  }

  private drawSideLiquid(ctx: CanvasRenderingContext2D) {
    if (this.volume < 0.4) return
    const top = this.liquidTop()
    ctx.save()
    const body = ctx.createLinearGradient(INNER.right, 0, INNER.right + CUBE.depthX, 0)
    body.addColorStop(0, withAlpha(this.color, 0.66))
    body.addColorStop(1, withAlpha(shade(this.color, 0.16), 0.78))
    ctx.fillStyle = body
    pathInnerSide(ctx, top, INNER.bottom)
    ctx.fill()

    if (this.turbidity > 0.02) {
      ctx.globalAlpha = clamp(this.turbidity * 0.7, 0, 0.7)
      ctx.fillStyle = this.turbidityColor
      pathInnerSide(ctx, top, INNER.bottom)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    ctx.restore()
  }

  /** 液面：斜投影下是一个平行四边形，看得见“水面”才有立体感 */
  private drawLiquidSurface(ctx: CanvasRenderingContext2D) {
    if (this.volume < 0.4) return
    const top = this.liquidTop()
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(INNER.left, top)
    ctx.lineTo(INNER.right, top)
    ctx.lineTo(INNER.right + CUBE.depthX, top + CUBE.depthY)
    ctx.lineTo(INNER.left + CUBE.depthX, top + CUBE.depthY)
    ctx.closePath()
    ctx.fillStyle = withAlpha(this.color, 0.18)
    ctx.fill()
    // 水面在 3D 里是一块水平面：前缘实、两侧与后缘虚
    ctx.strokeStyle = 'rgba(62,92,98,0.34)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(INNER.left, top)
    ctx.lineTo(INNER.right, top)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(62,92,98,0.18)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(INNER.left, top)
    ctx.lineTo(INNER.left + CUBE.depthX, top + CUBE.depthY)
    ctx.moveTo(INNER.right, top)
    ctx.lineTo(INNER.right + CUBE.depthX, top + CUBE.depthY)
    ctx.moveTo(INNER.left + CUBE.depthX, top + CUBE.depthY)
    ctx.lineTo(INNER.right + CUBE.depthX, top + CUBE.depthY)
    ctx.stroke()
    // 前缘的一条亮线，压在暗边上面，玻璃才有厚度
    ctx.strokeStyle = 'rgba(255,255,255,0.72)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(INNER.left, top + 1.4)
    ctx.lineTo(INNER.right, top + 1.4)
    ctx.stroke()
    ctx.restore()
  }

  private drawSediment(ctx: CanvasRenderingContext2D, state: EngineState) {
    let total = 0
    for (const [speciesId, moles] of state.sediment) {
      if (moles <= 1e-9) continue
      if (!getSpecies(speciesId).isPrecipitate) continue
      total += moles
    }
    if (total <= 1e-6) return
    const height = clamp(10 + total * 1600, 10, 46)
    const y = INNER.bottom - height

    ctx.save()
    const body = ctx.createLinearGradient(0, y, 0, INNER.bottom)
    body.addColorStop(0, withAlpha(this.turbidityColor, 0.98))
    body.addColorStop(1, withAlpha(shade(this.turbidityColor, 0.22), 0.98))
    ctx.fillStyle = body
    ctx.beginPath()
    ctx.moveTo(INNER.left, y + 3)
    ctx.quadraticCurveTo(CUBE.cx - CUBE.innerHalf * 0.45, y - 7, CUBE.cx, y - 2)
    ctx.quadraticCurveTo(CUBE.cx + CUBE.innerHalf * 0.45, y + 5, INNER.right, y + 2)
    ctx.lineTo(INNER.right, INNER.bottom)
    ctx.lineTo(INNER.left, INNER.bottom)
    ctx.closePath()
    ctx.fill()

    // 沉积层上沿描一道暗边，白色沉淀在白底上也看得出来
    ctx.strokeStyle = withAlpha(shade(this.turbidityColor, 0.5), 0.62)
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(INNER.left, y + 3)
    ctx.quadraticCurveTo(CUBE.cx - CUBE.innerHalf * 0.45, y - 7, CUBE.cx, y - 2)
    ctx.quadraticCurveTo(CUBE.cx + CUBE.innerHalf * 0.45, y + 5, INNER.right, y + 2)
    ctx.stroke()

    // 沉积层上方的一点点阴影，暗示它有厚度
    const shadeGradient = ctx.createLinearGradient(0, y - 16, 0, y)
    shadeGradient.addColorStop(0, 'rgba(60,78,74,0)')
    shadeGradient.addColorStop(1, 'rgba(60,78,74,0.12)')
    ctx.fillStyle = shadeGradient
    ctx.fillRect(INNER.left, y - 16, CUBE.innerHalf * 2, 16)
    ctx.restore()
  }

  private drawBulkSolids(ctx: CanvasRenderingContext2D, state: EngineState) {
    // 固体被灼烧时的红热：酒精灯能到 420 °C，喷灯到 900 °C 左右
    const hot = clamp((this.temperature - 260) / 520, 0, 1)
    if (hot > 0.02) {
      const pileY = INNER.bottom - 14
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      const glow = ctx.createRadialGradient(CUBE.cx, pileY, 2, CUBE.cx, pileY, 76)
      glow.addColorStop(0, `rgba(255,152,72,${0.42 * hot})`)
      glow.addColorStop(0.45, `rgba(255,102,48,${0.18 * hot})`)
      glow.addColorStop(1, 'rgba(255,102,48,0)')
      ctx.fillStyle = glow
      ctx.fillRect(CUBE.cx - 86, pileY - 60, 172, 104)
      ctx.restore()
    }
    for (const [speciesId, moles] of state.amounts) {
      const species = getSpecies(speciesId)
      if (species.phase !== 's' || species.isPrecipitate || moles <= 1e-9) continue
      const chipColor =
        hot > 0.02 ? this.mix(species.color, '#FF6E3C', hot * 0.58) : species.color
      const count = clamp(Math.round(moles * 620), 1, 5)
      const phase = hashString(speciesId) % 628 / 100
      for (let i = 0; i < count; i += 1) {
        const offset = (i - (count - 1) / 2) * 15
        const x = CUBE.cx + offset + Math.sin(phase + i) * 6
        const y = INNER.bottom - 12 - (i % 2) * 4
        const w = 11 + ((hashString(speciesId) >>> (i + 2)) % 5)
        const h = 7 + ((hashString(speciesId) >>> (i + 4)) % 4)
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(Math.sin(phase + i * 2) * 0.4)
        roundRectPath(ctx, -w / 2, -h / 2, w, h, 2.4)
        ctx.fillStyle = withAlpha(chipColor, 0.92)
        ctx.fill()
        ctx.strokeStyle = hot > 0.02 ? 'rgba(120,40,16,0.24)' : 'rgba(28,42,35,0.16)'
        ctx.lineWidth = 0.8
        ctx.stroke()
        ctx.restore()
      }
    }
  }

  private drawSmoke(ctx: CanvasRenderingContext2D) {
    for (const item of this.smoke) {
      const fade = clamp(item.life / item.maxLife, 0, 1)
      ctx.globalAlpha = 0.18 + fade * 0.44
      ctx.fillStyle = item.color
      ctx.beginPath()
      ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawBubbles(ctx: CanvasRenderingContext2D) {
    for (const bubble of this.bubbles) {
      ctx.globalAlpha = clamp(bubble.alpha, 0, 1) * 0.7
      ctx.strokeStyle = withAlpha(bubble.color, 0.9)
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(bubble.x, bubble.y, bubble.r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private drawCondensation(ctx: CanvasRenderingContext2D) {
    if (this.condensation < 0.03) return
    const c = this.condensation
    ctx.save()

    // 贴在箱壁上的一层薄雾：越靠上越白，往下散开
    const mist = ctx.createLinearGradient(0, INNER.top, 0, INNER.top + CUBE.innerHalf)
    mist.addColorStop(0, `rgba(255,255,255,${0.5 * c})`)
    mist.addColorStop(0.45, `rgba(238,249,253,${0.16 * c})`)
    mist.addColorStop(1, 'rgba(238,249,253,0)')
    ctx.fillStyle = mist
    ctx.fillRect(INNER.left, INNER.top, CUBE.innerHalf * 2, CUBE.innerHalf)
    // 顶面也糊一层，水汽是浮在上面的
    ctx.fillStyle = `rgba(255,255,255,${0.34 * c})`
    pathTopFace(ctx)
    ctx.fill()

    // 挂在箱壁上的水珠：一圈暗边 + 亮面 + 高光，才能在浅色玻璃上看得出来
    // 注意：hashString 返回的是 uint32，取位必须用无符号右移（>>>），
    // 否则 h ≥ 2^31 时 >> 会得到负数，% 取余也是负数，水珠半径会变成负值，
    // canvas 的 ellipse 会直接抛 IndexSizeError 并中断整帧绘制。
    const innerSpan = CUBE.innerHalf * 2
    for (let i = 0; i < 110; i += 1) {
      const h = hashString(`condensation-${i}`)
      const along = ((h % 1024) / 1024) * innerSpan
      const inset = 2 + (((h >>> 10) % 7))
      const edge = (h >>> 14) % 3
      let x: number
      let y: number
      if (edge === 0) {
        x = INNER.left + along
        y = INNER.top + inset
      } else if (edge === 1) {
        x = INNER.left + inset
        y = INNER.top + along
      } else {
        x = INNER.right - inset
        y = INNER.top + along
      }
      if (y > CUBE.cy + CUBE.innerHalf * 0.4) continue
      const size = Math.max(0.6, (1.5 + ((h >>> 5) % 5) * 0.62) * c)
      const wobble = 1 + Math.sin(this.time * 1.7 + i) * 0.06
      ctx.globalAlpha = (0.3 + c * 0.55) * (0.5 + ((h >>> 3) % 50) / 100)
      // 暗边：让水珠在浅色玻璃上有轮廓
      ctx.fillStyle = 'rgba(150,192,208,0.85)'
      ctx.beginPath()
      ctx.ellipse(x, y + size * 0.18, size * 1.08, size * 1.5 * wobble, 0, 0, Math.PI * 2)
      ctx.fill()
      // 珠体
      ctx.fillStyle = 'rgba(240,252,255,0.96)'
      ctx.beginPath()
      ctx.ellipse(x, y, size, size * 1.4 * wobble, 0, 0, Math.PI * 2)
      ctx.fill()
      // 高光
      ctx.fillStyle = 'rgba(255,255,255,0.95)'
      ctx.beginPath()
      ctx.ellipse(x - size * 0.3, y - size * 0.42, size * 0.34, size * 0.5, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // 正面玻璃上也挂着零星水珠
    for (let i = 0; i < 45; i += 1) {
      const h = hashString(`condensation-face-${i}`)
      const x = INNER.left + (((h % 1024) / 1024) * innerSpan)
      const y = INNER.top + (((h >>> 10) % 1024) / 1024) * CUBE.innerHalf * 0.9
      const size = Math.max(0.5, (1.1 + ((h >>> 5) % 4) * 0.5) * c)
      ctx.globalAlpha = (0.22 + c * 0.4) * (0.5 + ((h >>> 3) % 50) / 100)
      ctx.fillStyle = 'rgba(150,192,208,0.7)'
      ctx.beginPath()
      ctx.ellipse(x, y + size * 0.16, size * 1.05, size * 1.4, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(246,254,255,0.92)'
      ctx.beginPath()
      ctx.ellipse(x, y, size, size * 1.3, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawFlame(ctx: CanvasRenderingContext2D) {
    if (!this.flameCapable) return
    const intensity = Math.max(this.flash, this.activeFlame, this.endFlash * 0.6)
    if (intensity < 0.02) return
    const x = CUBE.cx
    const y = INNER.bottom - 52
    const color = this.flameColor
    const deep = shade(color, 0.28)
    ctx.save()

    // 立方体里是浅色玻璃，用普通叠加而不是 screen，否则淡蓝色火焰根本看不见
    const glow = ctx.createRadialGradient(x, y, 6, x, y, 150 + intensity * 40)
    glow.addColorStop(0, withAlpha(color, 0.34 * intensity))
    glow.addColorStop(0.45, withAlpha(color, 0.14 * intensity))
    glow.addColorStop(1, withAlpha(color, 0))
    ctx.fillStyle = glow
    ctx.fillRect(x - 240, y - 240, 480, 480)

    const flicker = 0.9 + Math.sin(this.time * 13) * 0.1
    const height = (48 + intensity * 58) * flicker
    const flame = ctx.createLinearGradient(0, y + 10, 0, y - height)
    flame.addColorStop(0, withAlpha(deep, 0.9 * intensity))
    flame.addColorStop(0.35, withAlpha(color, 0.72 * intensity))
    flame.addColorStop(0.75, withAlpha(color, 0.34 * intensity))
    flame.addColorStop(1, withAlpha(color, 0))
    ctx.fillStyle = flame
    ctx.beginPath()
    ctx.moveTo(x, y - height)
    ctx.bezierCurveTo(x + 34, y - height * 0.5, x + 30, y + 6, x, y + 10)
    ctx.bezierCurveTo(x - 30, y + 6, x - 34, y - height * 0.5, x, y - height)
    ctx.fill()

    // 焰心
    const core = ctx.createLinearGradient(0, y + 4, 0, y - height * 0.5)
    core.addColorStop(0, `rgba(255,252,240,${0.85 * intensity})`)
    core.addColorStop(1, 'rgba(255,250,235,0)')
    ctx.fillStyle = core
    ctx.beginPath()
    ctx.ellipse(x, y - 16, 12, height * 0.3, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  private drawEmbers(ctx: CanvasRenderingContext2D) {
    if (this.embers.length === 0) return
    ctx.save()
    for (const ember of this.embers) {
      ctx.globalAlpha = clamp(ember.life / ember.maxLife, 0, 1) * 0.7
      ctx.fillStyle = ember.color
      ctx.beginPath()
      ctx.arc(ember.x, ember.y, ember.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawGlassFront(ctx: CanvasRenderingContext2D) {
    ctx.save()

    // 前表面四条棱
    ctx.lineWidth = 2.6
    ctx.strokeStyle = 'rgba(122,164,172,0.6)'
    pathFront(ctx)
    ctx.stroke()

    // 内壁的一圈细亮线
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(255,255,255,0.72)'
    pathInner(ctx)
    ctx.stroke()

    // 从前表面四个角退到背面的棱（左下角被挡住，所以只画三条）
    ctx.lineWidth = 1.5
    ctx.strokeStyle = 'rgba(122,164,172,0.48)'
    ctx.beginPath()
    ctx.moveTo(FRONT.left, FRONT.top)
    ctx.lineTo(BACK.left, BACK.top)
    ctx.moveTo(FRONT.right, FRONT.top)
    ctx.lineTo(BACK.right, BACK.top)
    ctx.moveTo(FRONT.right, FRONT.bottom)
    ctx.lineTo(BACK.right, BACK.bottom)
    ctx.stroke()

    // 玻璃反光：斜向的一道亮带 + 左上角的小高光
    ctx.save()
    pathFront(ctx)
    ctx.clip()
    const streak = ctx.createLinearGradient(
      FRONT.left,
      FRONT.top,
      FRONT.left + 300,
      FRONT.bottom,
    )
    streak.addColorStop(0, 'rgba(255,255,255,0.5)')
    streak.addColorStop(0.34, 'rgba(255,255,255,0.14)')
    streak.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = streak
    ctx.fillRect(FRONT.left, FRONT.top, CUBE.half * 2, CUBE.half * 2)
    ctx.restore()

    // 左壁上的一道竖向反光：两头淡出，别画成一根生硬的白棍
    const stripe = ctx.createLinearGradient(0, FRONT.top, 0, FRONT.bottom)
    stripe.addColorStop(0, 'rgba(255,255,255,0)')
    stripe.addColorStop(0.22, 'rgba(255,255,255,0.6)')
    stripe.addColorStop(0.72, 'rgba(255,255,255,0.5)')
    stripe.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.strokeStyle = stripe
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(FRONT.left + 20, FRONT.bottom - 12)
    ctx.lineTo(FRONT.left + 20, FRONT.top + 12)
    ctx.stroke()

    const highlight = ctx.createRadialGradient(
      FRONT.left + 74,
      FRONT.top + 42,
      2,
      FRONT.left + 74,
      FRONT.top + 42,
      40,
    )
    highlight.addColorStop(0, 'rgba(255,255,255,0.6)')
    highlight.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = highlight
    ctx.beginPath()
    ctx.ellipse(FRONT.left + 74, FRONT.top + 42, 40, 26, -0.5, 0, Math.PI * 2)
    ctx.fill()

    // 顶面上标一句 SEALED：这是个密闭的箱子，没有瓶口
    ctx.fillStyle = 'rgba(28,42,35,0.24)'
    ctx.font = '600 9px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('SEALED · 密闭', CUBE.cx + CUBE.depthX / 2, FRONT.top + CUBE.depthY / 2 + 3)
    ctx.restore()
  }

  private drawHeatSource(ctx: CanvasRenderingContext2D, state: EngineState) {
    if (!isHeating(state.operations)) return
    // 酒精灯与酒精喷灯的区别：火焰更宽更高、焰心偏蓝、底部多一圈喷口
    const high = state.operations.has('highHeat')
    // 火焰放在箱子下方，只让焰尖舔到箱底，避免挡住箱里的固体
    const baseY = FRONT.bottom + 40
    const flicker = 0.9 + Math.sin(this.time * 9.3) * 0.08 + Math.sin(this.time * 21.7) * 0.05
    const height = (high ? 46 : 32) * flicker
    const halfWidth = high ? 27 : 21
    const glowRadius = high ? 116 : 88
    const glowAlpha = high ? 0.42 : 0.32
    ctx.save()

    const glow = ctx.createRadialGradient(CUBE.cx, baseY, 4, CUBE.cx, baseY, glowRadius)
    glow.addColorStop(0, `rgba(255,168,84,${glowAlpha})`)
    glow.addColorStop(0.55, `rgba(255,168,84,${glowAlpha * 0.32})`)
    glow.addColorStop(1, 'rgba(255,168,84,0)')
    ctx.globalCompositeOperation = 'screen'
    ctx.fillStyle = glow
    ctx.fillRect(
      CUBE.cx - glowRadius - 40,
      baseY - glowRadius - 30,
      (glowRadius + 40) * 2,
      glowRadius + 60,
    )
    ctx.globalCompositeOperation = 'source-over'

    const outer = ctx.createLinearGradient(0, baseY, 0, baseY - height)
    outer.addColorStop(0, high ? 'rgba(255,140,52,0.95)' : 'rgba(255,154,64,0.9)')
    outer.addColorStop(0.55, high ? 'rgba(255,214,120,0.78)' : 'rgba(255,190,96,0.7)')
    outer.addColorStop(1, 'rgba(255,236,180,0.05)')
    ctx.fillStyle = outer
    ctx.beginPath()
    ctx.moveTo(CUBE.cx, baseY - height)
    ctx.bezierCurveTo(
      CUBE.cx + halfWidth,
      baseY - height * 0.55,
      CUBE.cx + halfWidth * 0.82,
      baseY - 6,
      CUBE.cx,
      baseY,
    )
    ctx.bezierCurveTo(
      CUBE.cx - halfWidth * 0.82,
      baseY - 6,
      CUBE.cx - halfWidth,
      baseY - height * 0.55,
      CUBE.cx,
      baseY - height,
    )
    ctx.fill()

    // 焰心：喷灯的焰心偏蓝白，说明温度更高
    const core = ctx.createLinearGradient(0, baseY - height * 0.7, 0, baseY)
    core.addColorStop(0, high ? 'rgba(196,226,255,0.9)' : 'rgba(255,246,214,0.85)')
    core.addColorStop(1, high ? 'rgba(120,170,255,0.35)' : 'rgba(255,236,180,0.4)')
    ctx.fillStyle = core
    ctx.beginPath()
    ctx.moveTo(CUBE.cx, baseY - height * 0.62)
    ctx.bezierCurveTo(
      CUBE.cx + halfWidth * 0.36,
      baseY - height * 0.34,
      CUBE.cx + halfWidth * 0.3,
      baseY - 4,
      CUBE.cx,
      baseY - 1,
    )
    ctx.bezierCurveTo(
      CUBE.cx - halfWidth * 0.3,
      baseY - 4,
      CUBE.cx - halfWidth * 0.36,
      baseY - height * 0.34,
      CUBE.cx,
      baseY - height * 0.62,
    )
    ctx.fill()

    if (high) {
      // 喷灯口：一圈深色金属，火焰从里面喷出来
      ctx.fillStyle = 'rgba(56,62,66,0.9)'
      roundRectPath(ctx, CUBE.cx - 17, baseY - 3, 34, 9, 3)
      ctx.fill()
      ctx.fillStyle = 'rgba(120,130,136,0.85)'
      ctx.fillRect(CUBE.cx - 12, baseY - 3, 24, 2)
    }
    ctx.restore()
  }

  private drawElectrodes(ctx: CanvasRenderingContext2D, state: EngineState) {
    if (!state.operations.has('electrolysis')) return
    // 电极从箱顶穿进去——密闭容器通不出导线，这里按“接线柱穿过顶面”处理
    const top = FRONT.top - 54
    const bottom = CUBE.cy + 96
    ctx.save()
    for (const [index, x] of [CUBE.cx - 62, CUBE.cx + 62].entries()) {
      ctx.strokeStyle = 'rgba(46,58,54,0.85)'
      ctx.lineWidth = 7
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x, bottom)
      ctx.stroke()
      ctx.strokeStyle = index === 0 ? 'rgba(226,92,72,0.9)' : 'rgba(58,72,68,0.9)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, top + 18)
      ctx.lineTo(x, bottom - 14)
      ctx.stroke()
    }
    roundRectPath(ctx, CUBE.cx - 26, FRONT.top - 88, 52, 26, 6)
    ctx.fillStyle = '#2B3733'
    ctx.fill()
    ctx.fillStyle = 'rgba(184,255,231,0.85)'
    ctx.font = '600 11px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('＋ −', CUBE.cx, FRONT.top - 70)
    ctx.restore()
  }

  private drawPours(ctx: CanvasRenderingContext2D) {
    for (const pour of this.pours) {
      const raw = clamp((this.time - pour.start) / pour.duration, 0, 1)
      const enter = easeOutCubic(Math.min(1, raw / 0.24))
      const leave = raw > 0.8 ? 1 - (raw - 0.8) / 0.2 : 1
      const alpha = clamp(leave, 0, 1) * enter
      if (alpha <= 0.01) continue

      ctx.save()
      ctx.globalAlpha = alpha
      if (pour.kind === 'gas') {
        this.drawGasJet(ctx, pour, raw)
      } else if (pour.kind === 'solid') {
        this.drawSolidDrop(ctx, pour, raw)
      } else if (pour.kind === 'drop') {
        this.drawDropper(ctx, pour.color)
      } else {
        this.drawBottlePour(ctx, pour, raw)
      }
      ctx.restore()
    }
  }

  private drawBottlePour(ctx: CanvasRenderingContext2D, pour: Pour, raw: number) {
    const enter = easeOutCubic(Math.min(1, raw / 0.24))
    const x = CUBE.cx - 96 + 22 * (1 - enter)
    const y = FRONT.top - 74
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-0.42 * enter)
    roundRectPath(ctx, -20, -24, 40, 70, 11)
    const bottle = ctx.createLinearGradient(-20, 0, 20, 0)
    bottle.addColorStop(0, withAlpha(pour.color, 0.5))
    bottle.addColorStop(0.45, withAlpha(pour.color, 0.24))
    bottle.addColorStop(1, withAlpha(pour.color, 0.5))
    ctx.fillStyle = bottle
    ctx.fill()
    ctx.strokeStyle = 'rgba(96,126,132,0.5)'
    ctx.lineWidth = 1.4
    ctx.stroke()
    roundRectPath(ctx, -15, 6, 30, 32, 5)
    ctx.fillStyle = withAlpha(pour.color, 0.75)
    ctx.fill()
    roundRectPath(ctx, -9, -34, 18, 12, 3)
    ctx.fillStyle = 'rgba(238,246,247,0.9)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(96,126,132,0.45)'
    ctx.stroke()
    ctx.restore()

    // 液流：从瓶口落到箱顶，再顺着顶面流进去
    if (raw > 0.16) {
      const streamX = CUBE.cx - 22 + 6 * (1 - enter)
      ctx.save()
      ctx.strokeStyle = withAlpha(pour.color, 0.55)
      ctx.lineWidth = 4
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(streamX, FRONT.top - 16)
      ctx.quadraticCurveTo(streamX + 8, FRONT.top + 18, CUBE.cx, FRONT.top + 34)
      ctx.stroke()
      ctx.restore()
    }
  }

  private drawSolidDrop(ctx: CanvasRenderingContext2D, pour: Pour, raw: number) {
    const drop = clamp((raw - 0.1) / 0.55, 0, 1)
    const x = CUBE.cx + Math.sin(pour.seed % 7) * 16
    const startY = FRONT.top - 26
    const endY = INNER.bottom - 30
    const y = startY + (endY - startY) * easeOutCubic(drop)
    ctx.save()
    ctx.fillStyle = withAlpha(pour.color, 0.95)
    ctx.beginPath()
    ctx.ellipse(x, y, 7, 5, 0.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(28,42,35,0.2)'
    ctx.lineWidth = 0.8
    ctx.stroke()

    // 药匙
    ctx.globalAlpha *= 0.9
    ctx.strokeStyle = 'rgba(150,162,158,0.9)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x + 26, FRONT.top - 62)
    ctx.lineTo(x + 4, startY - 4)
    ctx.stroke()
    ctx.fillStyle = 'rgba(214,222,220,0.95)'
    ctx.beginPath()
    ctx.ellipse(x + 2, startY - 2, 11, 6, 0.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  private drawDropper(ctx: CanvasRenderingContext2D, color: string) {
    const x = CUBE.cx + 6
    const top = FRONT.top
    ctx.save()
    roundRectPath(ctx, x - 5, top - 96, 10, 44, 5)
    ctx.fillStyle = 'rgba(238,246,247,0.92)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(96,126,132,0.45)'
    ctx.lineWidth = 1.2
    ctx.stroke()
    roundRectPath(ctx, x - 9, top - 66, 18, 18, 6)
    ctx.fillStyle = 'rgba(140,158,160,0.85)'
    ctx.fill()
    roundRectPath(ctx, x - 2.6, top - 52, 5.2, 18, 2)
    ctx.fillStyle = withAlpha(color, 0.9)
    ctx.fill()
    ctx.fillStyle = withAlpha(color, 0.85)
    ctx.beginPath()
    ctx.arc(x, top - 26, 3.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  private drawGasJet(ctx: CanvasRenderingContext2D, pour: Pour, raw: number) {
    const x = CUBE.cx + 92
    const y = FRONT.top - 8
    // 气瓶
    ctx.save()
    ctx.translate(x, y)
    roundRectPath(ctx, -15, -56, 30, 58, 12)
    const tank = ctx.createLinearGradient(-15, 0, 15, 0)
    tank.addColorStop(0, 'rgba(160,178,180,0.9)')
    tank.addColorStop(0.4, 'rgba(224,236,238,0.95)')
    tank.addColorStop(1, 'rgba(146,166,168,0.9)')
    ctx.fillStyle = tank
    ctx.fill()
    ctx.strokeStyle = 'rgba(96,126,132,0.5)'
    ctx.lineWidth = 1.3
    ctx.stroke()
    roundRectPath(ctx, -5, -66, 10, 12, 3)
    ctx.fillStyle = 'rgba(120,140,142,0.95)'
    ctx.fill()
    ctx.restore()

    // 气流：从气瓶嘴斜向箱顶的一串小圆
    const progress = clamp((raw - 0.12) / 0.6, 0, 1)
    ctx.save()
    for (let i = 0; i < 16; i += 1) {
      const t = (i / 16 + progress * 0.6) % 1
      const px = x - 18 - t * 62
      const py = y - 44 + t * 34 + Math.sin(t * 6) * 4
      ctx.globalAlpha = (1 - t) * 0.5
      ctx.fillStyle = withAlpha(pour.color, 0.9)
      ctx.beginPath()
      ctx.arc(px, py, 2.4 + (1 - t) * 2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawReadouts(ctx: CanvasRenderingContext2D, state: EngineState) {
    // 读数用引擎里的精确值，而不是渲染用的平滑值，
    // 这样箱侧的仪表和画面底部的读数条永远是同一个数
    const gasMoles = gasMolesOf(state)
    const pressure = pressureKPaOf(state)
    const hasLiquid = state.volumeMl >= 0.5
    ctx.save()
    ctx.textAlign = 'center'
    ctx.fillStyle = 'rgba(28,42,35,0.8)'
    ctx.font = '600 14px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText(
      hasLiquid
        ? `${state.volumeMl.toFixed(0)} mL`
        : state.amounts.size > 0
          ? '干态 · 无液体'
          : '0 mL',
      CUBE.cx,
      CUBE.floorShadowY + 46,
    )
    ctx.fillStyle = 'rgba(28,42,35,0.36)'
    ctx.font = '500 10px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText(
      `立方体容量 ${MAX_VOLUME_ML} mL · 密闭容器`,
      CUBE.cx,
      CUBE.floorShadowY + 62,
    )

    const rows: { label: string; value: string; tone?: string }[] = [
      { label: '温度', value: `${state.temperatureC.toFixed(1)} °C` },
    ]
    if (gasMoles > 1e-4) {
      rows.push({
        label: '箱内气压',
        value: `${pressure.toFixed(0)} kPa`,
        tone: '#2F6B60',
      })
    }
    // 干烧体系没有溶液，pH 读数没有意义，只留温度与气压
    if (hasLiquid) {
      const ph = state.ph
      rows.push({
        label: '酸碱度',
        value: `pH ${ph.toFixed(1)}`,
        tone: ph < 6.5 ? '#C65454' : ph > 7.5 ? '#2C6BA8' : '#2F7A5F',
      })
    } else if (state.temperatureC > 120) {
      // 干烧也要分清是“固体被灼烧”还是“气体在燃烧”，读数才不会误标
      const hasBulkSolid = [...state.amounts].some(([speciesId, moles]) => {
        const species = getSpecies(speciesId)
        return species.phase === 's' && !species.isPrecipitate && moles > 1e-9
      })
      const burning = Boolean(state.active?.reaction.effects?.flame)
      rows.push({
        label: '状态',
        value: hasBulkSolid ? '固体灼烧' : burning ? '气体燃烧' : '高温气相',
        tone: '#B4581F',
      })
    }

    ctx.textAlign = 'left'
    let y = 456
    for (const row of rows) {
      ctx.fillStyle = 'rgba(28,42,35,0.34)'
      ctx.font = '500 9px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.fillText(row.label, 696, y)
      ctx.fillStyle = row.tone ?? 'rgba(28,42,35,0.82)'
      ctx.font = '600 14px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.fillText(row.value, 696, y + 17)
      y += 44
    }
    ctx.restore()
  }

  private drawEmptyHint(ctx: CanvasRenderingContext2D) {
    ctx.save()
    ctx.textAlign = 'center'
    ctx.fillStyle = 'rgba(28,42,35,0.26)'
    ctx.font = '500 13px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText('从左侧加入试剂', CUBE.cx, CUBE.cy - 6)
    ctx.font = '500 11px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText('液体沉在箱底，气体充满整个箱体', CUBE.cx, CUBE.cy + 18)
    ctx.restore()
  }
}
