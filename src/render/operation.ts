import { hexToRgb } from '../domain/color'
import { MAX_VOLUME_ML, type EngineState } from '../domain/engine'
import { isHeating } from '../domain/operations'
import type { EngineEvent } from '../domain/types'
import { BEAKER, PALETTE, SCENE_WIDTH, clamp } from './theme'

function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function roundRect(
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

function metalFill(ctx: CanvasRenderingContext2D, x: number, width: number): CanvasGradient {
  const metal = ctx.createLinearGradient(x, 0, x + width, 0)
  metal.addColorStop(0, '#6E7377')
  metal.addColorStop(0.28, '#B9C0C1')
  metal.addColorStop(0.55, '#8B9295')
  metal.addColorStop(0.8, '#C6CCCC')
  metal.addColorStop(1, '#777D80')
  return metal
}

/** 操作视图的固定几何：铁架台在右后侧，酒精灯在杯底，温度计用铁夹固定 */
const RIG = {
  table: 636,
  rodX: 696,
  rodTop: 100,
  ringY: 526,
  gauze: { left: 296, right: 604, top: 512, bottom: 520 },
  lamp: { cx: 450, base: 636, top: 572, halfWidth: 36 },
  thermometerX: 540,
  thermometerTop: 96,
  thermometerBottom: 462,
  bulbY: 468,
  cylinder: { left: 258, right: 290, top: 440, bottom: 636 },
  power: { left: 604, right: 688, top: 566, bottom: 636 },
  electrodeX: [396, 504],
  electrodeTop: 306,
  electrodeBottom: 470,
}

/**
 * 关注操作：按初中 / 高中实验装置的摆放绘制。
 * 容器里的液体仍由 MacroRenderer 绘制，两边共享同一份引擎状态。
 */
export class OperationRenderer {
  private time = 0
  private temperature = 25
  private flame = 0
  private stir = 0

  handleEvents(events: EngineEvent[]) {
    for (const event of events) {
      if (event.type === 'add' || event.type === 'reaction-start') {
        this.stir = 1
      }
    }
  }

  update(dt: number, state: EngineState) {
    this.time += dt
    this.temperature += (state.temperatureC - this.temperature) * Math.min(1, dt * 3.4)
    const target = isHeating(state.operations) ? 1 : 0
    this.flame += (target - this.flame) * Math.min(1, dt * 5.4)
    if (Math.abs(target - this.flame) < 0.002) this.flame = target
    this.stir = Math.max(0, this.stir - dt * 0.55)
  }

  private get liquidTop(): number {
    return BEAKER.innerBottom - clamp(this.volumeRatio, 0, 1) * (BEAKER.innerBottom - BEAKER.innerTop)
  }

  private volumeRatio = 0

  drawBack(ctx: CanvasRenderingContext2D, state: EngineState) {
    this.volumeRatio = (state.volumeMl ?? 0) / MAX_VOLUME_ML
    this.drawBackground(ctx)
    this.drawStand(ctx)
    this.drawGauze(ctx)
    this.drawLamp(ctx)
    if (state.operations.has('electrolysis')) this.drawPowerBox(ctx)
    this.drawCylinder(ctx)
  }

  drawFront(ctx: CanvasRenderingContext2D, state: EngineState) {
    this.drawThermometer(ctx)
    this.drawStirRod(ctx, Boolean(state.active))
    if (state.operations.has('electrolysis')) this.drawElectrodes(ctx)
  }

  // ---------- 背景与台面 ----------

  private drawBackground(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = PALETTE.paper
    ctx.fillRect(0, 0, SCENE_WIDTH, 1100)

    const glow = ctx.createRadialGradient(250, 110, 20, 250, 110, 640)
    glow.addColorStop(0, 'rgba(255,255,255,0.6)')
    glow.addColorStop(0.55, 'rgba(255,255,255,0.1)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, SCENE_WIDTH, 1100)

    ctx.save()
    ctx.strokeStyle = 'rgba(28,42,35,0.035)'
    ctx.lineWidth = 1
    for (let x = 40; x < SCENE_WIDTH; x += 40) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, RIG.table)
      ctx.stroke()
    }
    for (let y = 40; y < RIG.table; y += 40) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(SCENE_WIDTH, y)
      ctx.stroke()
    }
    ctx.restore()

    // 台面一直铺到画布外，避免在宽高比不匹配时出现“悬空的木板”
    const table = ctx.createLinearGradient(0, RIG.table, 0, RIG.table + 180)
    table.addColorStop(0, '#E4D3B4')
    table.addColorStop(0.18, '#D9C5A2')
    table.addColorStop(1, '#C6AE86')
    ctx.fillStyle = table
    ctx.fillRect(0, RIG.table, SCENE_WIDTH, 1100 - RIG.table)
    ctx.strokeStyle = 'rgba(104,84,54,0.24)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, RIG.table)
    ctx.lineTo(SCENE_WIDTH, RIG.table)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(255,255,255,0.28)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, RIG.table + 3)
    ctx.lineTo(SCENE_WIDTH, RIG.table + 3)
    ctx.stroke()

    ctx.save()
    const benchShadow = ctx.createLinearGradient(0, RIG.table - 26, 0, RIG.table)
    benchShadow.addColorStop(0, 'rgba(96,78,50,0)')
    benchShadow.addColorStop(1, 'rgba(96,78,50,0.1)')
    ctx.fillStyle = benchShadow
    ctx.fillRect(0, RIG.table - 26, SCENE_WIDTH, 26)
    ctx.restore()

    ctx.save()
    ctx.fillStyle = 'rgba(60,78,64,0.32)'
    ctx.font = '600 11px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText('CHEMI LAB · APPARATUS 02', 58, 62)
    ctx.fillStyle = 'rgba(60,78,64,0.18)'
    ctx.font = '500 10px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText('操 作 视 图 / OPERATION', 58, 82)
    ctx.restore()
  }

  private drawStand(ctx: CanvasRenderingContext2D) {
    ctx.save()
    ctx.fillStyle = 'rgba(92,74,48,0.14)'
    ctx.beginPath()
    ctx.ellipse(710, 638, 74, 6, 0, 0, Math.PI * 2)
    ctx.fill()

    // 底座
    roundRect(ctx, 648, 622, 124, 16, 4)
    ctx.fillStyle = '#4A5254'
    ctx.fill()
    ctx.strokeStyle = 'rgba(30,38,40,0.5)'
    ctx.lineWidth = 1
    ctx.stroke()
    roundRect(ctx, 654, 622, 112, 5, 2)
    ctx.fillStyle = 'rgba(214,222,222,0.22)'
    ctx.fill()

    // 立杆
    ctx.fillStyle = metalFill(ctx, RIG.rodX - 4, 8)
    roundRect(ctx, RIG.rodX - 4, RIG.rodTop, 8, 526, 3)
    ctx.fill()
    ctx.strokeStyle = 'rgba(60,68,70,0.35)'
    ctx.lineWidth = 1
    ctx.stroke()

    // 铁圈：夹块 + 横臂 + 圆环
    roundRect(ctx, RIG.rodX - 9, RIG.ringY - 10, 18, 20, 4)
    ctx.fillStyle = '#5C6467'
    ctx.fill()
    ctx.strokeStyle = 'rgba(30,38,40,0.4)'
    ctx.stroke()

    ctx.fillStyle = metalFill(ctx, 528, RIG.rodX - 528)
    roundRect(ctx, 528, RIG.ringY - 4, RIG.rodX - 528, 7, 3)
    ctx.fill()
    ctx.strokeStyle = 'rgba(60,68,70,0.3)'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.strokeStyle = '#8A9194'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.ellipse(450, RIG.ringY, 104, 11, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(238,244,244,0.5)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.ellipse(450, RIG.ringY - 1, 104, 10, 0, Math.PI * 1.15, Math.PI * 1.85)
    ctx.stroke()

    // 铁夹：夹块 + 横臂 + 夹口
    roundRect(ctx, RIG.rodX - 9, 102, 18, 18, 4)
    ctx.fillStyle = '#5C6467'
    ctx.fill()
    ctx.strokeStyle = 'rgba(30,38,40,0.4)'
    ctx.stroke()

    ctx.fillStyle = metalFill(ctx, 546, RIG.rodX - 546)
    roundRect(ctx, 546, 106, RIG.rodX - 546, 7, 3)
    ctx.fill()
    ctx.strokeStyle = 'rgba(60,68,70,0.3)'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.strokeStyle = '#596164'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(532, 100)
    ctx.lineTo(532, 124)
    ctx.moveTo(548, 100)
    ctx.lineTo(548, 124)
    ctx.stroke()
    ctx.restore()
  }

  private drawGauze(ctx: CanvasRenderingContext2D) {
    const { left, right, top, bottom } = RIG.gauze
    ctx.save()
    roundRect(ctx, left, top, right - left, bottom - top, 2)
    ctx.fillStyle = '#D8D1C1'
    ctx.fill()
    ctx.strokeStyle = 'rgba(120,104,78,0.55)'
    ctx.lineWidth = 1.4
    ctx.stroke()

    ctx.save()
    ctx.beginPath()
    ctx.rect(left + 2, top + 1, right - left - 4, bottom - top - 2)
    ctx.clip()
    ctx.strokeStyle = 'rgba(108,96,76,0.35)'
    ctx.lineWidth = 0.8
    for (let x = left + 8; x < right; x += 9) {
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x - 4, bottom)
      ctx.stroke()
    }
    for (let y = top + 3; y < bottom; y += 4) {
      ctx.beginPath()
      ctx.moveTo(left, y)
      ctx.lineTo(right, y)
      ctx.stroke()
    }
    ctx.restore()

    // 石棉网中间的耐火圆片
    ctx.beginPath()
    ctx.ellipse(450, (top + bottom) / 2, 46, 6, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(196,188,172,0.9)'
    ctx.fill()
    ctx.restore()
  }

  // ---------- 酒精灯 ----------

  private drawLamp(ctx: CanvasRenderingContext2D) {
    const { cx, base, top, halfWidth } = RIG.lamp
    ctx.save()

    if (this.flame > 0.01) {
      const intensity = this.flame
      const flicker = 0.94 + Math.sin(this.time * 8.7) * 0.06 + Math.sin(this.time * 19.3) * 0.03
      const baseY = 556
      const height = 44 * flicker
      const glow = ctx.createRadialGradient(cx, baseY - 12, 4, cx, baseY - 12, 110)
      glow.addColorStop(0, `rgba(255,176,86,${0.32 * intensity})`)
      glow.addColorStop(0.5, `rgba(255,176,86,${0.11 * intensity})`)
      glow.addColorStop(1, 'rgba(255,176,86,0)')
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      ctx.fillStyle = glow
      ctx.fillRect(cx - 116, baseY - 130, 232, 150)
      ctx.restore()

      // 外焰
      ctx.globalAlpha = intensity
      const outer = ctx.createLinearGradient(0, baseY, 0, baseY - height)
      outer.addColorStop(0, 'rgba(255,150,58,0.94)')
      outer.addColorStop(0.55, 'rgba(255,190,96,0.8)')
      outer.addColorStop(1, 'rgba(255,236,178,0.3)')
      ctx.fillStyle = outer
      ctx.beginPath()
      ctx.moveTo(cx, baseY - height)
      ctx.bezierCurveTo(cx + 17, baseY - height * 0.5, cx + 20, baseY - 4, cx, baseY)
      ctx.bezierCurveTo(cx - 20, baseY - 4, cx - 17, baseY - height * 0.5, cx, baseY - height)
      ctx.fill()

      // 内焰
      const inner = ctx.createLinearGradient(0, baseY, 0, baseY - height * 0.6)
      inner.addColorStop(0, 'rgba(255,232,154,0.95)')
      inner.addColorStop(0.6, 'rgba(255,244,200,0.6)')
      inner.addColorStop(1, 'rgba(255,250,222,0.18)')
      ctx.fillStyle = inner
      ctx.beginPath()
      ctx.moveTo(cx, baseY - height * 0.6)
      ctx.bezierCurveTo(cx + 9, baseY - height * 0.28, cx + 11, baseY - 3, cx, baseY)
      ctx.bezierCurveTo(cx - 11, baseY - 3, cx - 9, baseY - height * 0.28, cx, baseY - height * 0.6)
      ctx.fill()

      // 焰心
      ctx.fillStyle = 'rgba(126,196,232,0.5)'
      ctx.beginPath()
      ctx.ellipse(cx, baseY - 8, 6, 10, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
    }

    // 接地阴影
    ctx.save()
    ctx.fillStyle = 'rgba(92,74,48,0.16)'
    ctx.beginPath()
    ctx.ellipse(cx, base + 1, halfWidth + 14, 5, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // 灯身：下宽上窄，带圆肩
    ctx.beginPath()
    ctx.moveTo(cx - halfWidth, top + 20)
    ctx.quadraticCurveTo(cx - halfWidth * 0.7, top + 2, cx - 20, top)
    ctx.lineTo(cx + 20, top)
    ctx.quadraticCurveTo(cx + halfWidth * 0.7, top + 2, cx + halfWidth, top + 20)
    ctx.lineTo(cx + halfWidth, base - 8)
    ctx.quadraticCurveTo(cx + halfWidth, base, cx + halfWidth - 8, base)
    ctx.lineTo(cx - halfWidth + 8, base)
    ctx.quadraticCurveTo(cx - halfWidth, base, cx - halfWidth, base - 8)
    ctx.closePath()
    const glass = ctx.createLinearGradient(cx - halfWidth, 0, cx + halfWidth, 0)
    glass.addColorStop(0, 'rgba(226,240,240,0.95)')
    glass.addColorStop(0.4, 'rgba(246,252,251,0.82)')
    glass.addColorStop(1, 'rgba(210,228,229,0.95)')
    ctx.fillStyle = glass
    ctx.fill()
    ctx.strokeStyle = 'rgba(96,128,132,0.65)'
    ctx.lineWidth = 1.6
    ctx.stroke()

    // 灯内酒精
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(cx - halfWidth, top + 20)
    ctx.quadraticCurveTo(cx - halfWidth * 0.7, top + 2, cx - 20, top)
    ctx.lineTo(cx + 20, top)
    ctx.quadraticCurveTo(cx + halfWidth * 0.7, top + 2, cx + halfWidth, top + 20)
    ctx.lineTo(cx + halfWidth, base)
    ctx.lineTo(cx - halfWidth, base)
    ctx.closePath()
    ctx.clip()
    const spirit = ctx.createLinearGradient(0, base - 20, 0, base)
    spirit.addColorStop(0, 'rgba(226,196,142,0.55)')
    spirit.addColorStop(1, 'rgba(206,172,112,0.65)')
    ctx.fillStyle = spirit
    ctx.fillRect(cx - halfWidth, base - 20, halfWidth * 2, 20)
    ctx.restore()

    // 瓶颈与灯芯
    roundRect(ctx, cx - 11, 560, 22, 14, 3)
    ctx.fillStyle = 'rgba(238,247,246,0.95)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(96,128,132,0.6)'
    ctx.lineWidth = 1.3
    ctx.stroke()

    roundRect(ctx, cx - 6, 552, 12, 11, 2)
    ctx.fillStyle = this.flame > 0.4 ? '#3B3330' : '#6E6258'
    ctx.fill()
    ctx.strokeStyle = 'rgba(40,32,28,0.5)'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.restore()
  }

  // ---------- 温度计与玻璃棒 ----------

  private drawThermometer(ctx: CanvasRenderingContext2D) {
    const x = RIG.thermometerX
    const top = RIG.thermometerTop
    const bottom = RIG.thermometerBottom
    const temp = clamp(this.temperature, 0, 100)
    const fillTop = bottom - ((bottom - top) * temp) / 100

    ctx.save()
    roundRect(ctx, x - 8, top, 16, bottom - top, 8)
    ctx.fillStyle = 'rgba(246,252,252,0.6)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(96,126,132,0.55)'
    ctx.lineWidth = 1.4
    ctx.stroke()

    const mercury = ctx.createLinearGradient(0, fillTop, 0, bottom)
    mercury.addColorStop(0, '#E87460')
    mercury.addColorStop(1, '#C84332')
    ctx.fillStyle = mercury
    ctx.beginPath()
    ctx.arc(x, RIG.bulbY, 8, 0, Math.PI * 2)
    ctx.fill()
    roundRect(ctx, x - 3.6, fillTop, 7.2, bottom - fillTop, 3.6)
    ctx.fill()

    ctx.strokeStyle = 'rgba(255,255,255,0.5)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x - 1.4, fillTop + 5)
    ctx.lineTo(x - 1.4, bottom - 4)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(68,103,108,0.42)'
    ctx.lineWidth = 1
    for (let value = 0; value <= 100; value += 10) {
      const y = bottom - ((bottom - top) * value) / 100
      const major = value % 20 === 0
      ctx.beginPath()
      ctx.moveTo(x + 8, y)
      ctx.lineTo(x + (major ? 14 : 11), y)
      ctx.stroke()
    }
    ctx.fillStyle = 'rgba(68,103,108,0.55)'
    ctx.font = '500 8px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText('°C', x + 8, top + 12)

    const deviation = clamp((temp - 25) / 30, -1, 1)
    if (Math.abs(deviation) > 0.05) {
      const glowColor = deviation > 0 ? '#FF9A66' : '#8FC5FF'
      const bulbGlow = ctx.createRadialGradient(x, RIG.bulbY, 2, x, RIG.bulbY, 34)
      bulbGlow.addColorStop(0, withAlpha(glowColor, 0.12 + Math.abs(deviation) * 0.3))
      bulbGlow.addColorStop(1, withAlpha(glowColor, 0))
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      ctx.fillStyle = bulbGlow
      ctx.beginPath()
      ctx.arc(x, RIG.bulbY, 34, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.restore()
  }

  private drawStirRod(ctx: CanvasRenderingContext2D, active: boolean) {
    const sway = active ? Math.sin(this.time * 4.6) * 0.012 * (0.5 + this.stir) : 0
    ctx.save()
    ctx.translate(382, 186)
    ctx.rotate(sway)
    const length = 326
    const angle = Math.atan2(494 - 186, 464 - 382)
    ctx.rotate(angle)

    const rod = ctx.createLinearGradient(0, -3, 0, 3)
    rod.addColorStop(0, 'rgba(255,255,255,0.75)')
    rod.addColorStop(0.45, 'rgba(226,242,244,0.5)')
    rod.addColorStop(1, 'rgba(158,192,198,0.55)')
    ctx.strokeStyle = rod
    ctx.lineWidth = 5.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(2, 0)
    ctx.lineTo(length - 6, 0)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(8, -1.2)
    ctx.lineTo(length - 26, -1.2)
    ctx.stroke()
    ctx.restore()
  }

  // ---------- 量筒与电源 ----------

  private drawCylinder(ctx: CanvasRenderingContext2D) {
    const { left, right, top, bottom } = RIG.cylinder
    ctx.save()
    // 底座
    roundRect(ctx, left - 10, bottom - 6, right - left + 20, 8, 3)
    ctx.fillStyle = 'rgba(232,236,232,0.85)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(96,126,132,0.5)'
    ctx.lineWidth = 1.2
    ctx.stroke()

    roundRect(ctx, left, top, right - left, bottom - top - 4, 4)
    ctx.fillStyle = 'rgba(240,248,248,0.55)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(96,126,132,0.55)'
    ctx.lineWidth = 1.4
    ctx.stroke()

    ctx.strokeStyle = 'rgba(68,103,108,0.4)'
    ctx.fillStyle = 'rgba(68,103,108,0.55)'
    ctx.font = '500 7px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'left'
    for (const value of [0, 4, 8]) {
      const y = bottom - 10 - ((bottom - top - 26) * value) / 10
      ctx.beginPath()
      ctx.moveTo(left + 2, y)
      ctx.lineTo(left + 16, y)
      ctx.stroke()
      ctx.fillText(`${value}`, left + 18, y + 2.5)
    }
    ctx.fillStyle = 'rgba(68,103,108,0.5)'
    ctx.textAlign = 'center'
    ctx.fillText('mL', (left + right) / 2, bottom + 12)
    ctx.restore()
  }

  private drawPowerBox(ctx: CanvasRenderingContext2D) {
    const { left, right, top, bottom } = RIG.power
    ctx.save()
    roundRect(ctx, left, top, right - left, bottom - top, 6)
    const body = ctx.createLinearGradient(0, top, 0, bottom)
    body.addColorStop(0, '#3E4A4C')
    body.addColorStop(1, '#2B3537')
    ctx.fillStyle = body
    ctx.fill()
    ctx.strokeStyle = 'rgba(20,28,30,0.55)'
    ctx.lineWidth = 1.4
    ctx.stroke()

    roundRect(ctx, left + 8, top + 9, right - left - 16, 20, 3)
    ctx.fillStyle = 'rgba(216,232,228,0.14)'
    ctx.fill()

    ctx.fillStyle = 'rgba(226,240,236,0.78)'
    ctx.font = '600 9px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('直流电源', (left + right) / 2, top + 23)

    // 接线柱
    for (const [index, x] of [left + 18, right - 18].entries()) {
      ctx.beginPath()
      ctx.arc(x, top + 1, 5, 0, Math.PI * 2)
      ctx.fillStyle = index === 0 ? '#C65454' : '#3F4550'
      ctx.fill()
      ctx.strokeStyle = 'rgba(20,28,30,0.5)'
      ctx.lineWidth = 1
      ctx.stroke()
    }

    // 开关
    roundRect(ctx, left + 22, top + 38, 40, 10, 5)
    ctx.fillStyle = 'rgba(226,240,236,0.2)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(left + 28, top + 43, 4, 0, Math.PI * 2)
    ctx.fillStyle = '#7FE0B6'
    ctx.fill()
    ctx.restore()
  }

  private drawElectrodes(ctx: CanvasRenderingContext2D) {
    const [leftX, rightX] = RIG.electrodeX
    const top = RIG.electrodeTop
    const bottom = RIG.electrodeBottom

    ctx.save()
    // 导线：从电源绕过杯口再插入溶液
    const redPath: [number, number][] = [
      [RIG.power.left + 18, RIG.power.top - 2],
      [RIG.power.left + 18, 88],
      [leftX, 88],
      [leftX, top + 6],
    ]
    const blackPath: [number, number][] = [
      [RIG.power.right - 18, RIG.power.top - 2],
      [RIG.power.right - 18, 76],
      [rightX, 76],
      [rightX, top + 6],
    ]
    const wires: { path: [number, number][]; color: string }[] = [
      { path: redPath, color: '#C65454' },
      { path: blackPath, color: '#3B4248' },
    ]
    for (const wire of wires) {
      ctx.strokeStyle = wire.color
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      wire.path.forEach(([x, y], index) => {
        if (index === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.stroke()
    }

    // 电极棒
    for (const [index, x] of [leftX, rightX].entries()) {
      const rod = ctx.createLinearGradient(x - 4, 0, x + 4, 0)
      rod.addColorStop(0, '#242A2E')
      rod.addColorStop(0.5, '#586266')
      rod.addColorStop(1, '#1F2529')
      ctx.fillStyle = rod
      roundRect(ctx, x - 3.6, top, 7.2, bottom - top, 2)
      ctx.fill()
      ctx.fillStyle = index === 0 ? '#C65454' : '#3B4248'
      roundRect(ctx, x - 5, top - 4, 10, 7, 2)
      ctx.fill()
    }

    // 电极附近的气泡
    if (this.volumeRatio > 0) {
      const surface = this.liquidTop
      ctx.fillStyle = 'rgba(255,255,255,0.55)'
      for (const x of RIG.electrodeX) {
        for (let i = 0; i < 4; i += 1) {
          const phase = (this.time * 0.5 + i / 4 + x * 0.001) % 1
          const y = bottom - 8 - phase * Math.max(12, bottom - surface - 16)
          ctx.globalAlpha = 0.35 * (1 - phase)
          ctx.beginPath()
          ctx.arc(x + Math.sin(phase * 8 + i) * 3, y, 1.6 + i * 0.4, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
    }
    ctx.restore()
  }
}
