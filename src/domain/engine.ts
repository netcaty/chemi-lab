import { blendHexColors, type ColorWeight } from './color'
import {
  catalystFormula,
  compoundEquation,
  compoundInfo,
  normalizeFormula,
  reagentCompoundMoles,
} from './compounds'
import { OPERATION_META } from './operations'
import { computePH, indicatorAppearance } from './ph'
import { REACTIONS } from './reactions'
import { REAGENTS, REAGENTS_BY_ID } from './reagents'
import { getSpecies, SPECIES_BY_ID } from './species'
import type {
  AddResult,
  CompoundView,
  ContentView,
  EngineEvent,
  LabSnapshot,
  LogEntry,
  OperationKind,
  Phase,
  Reaction,
  Species,
  SpeciesOrigin,
  Reagent,
  VesselKind,
} from './types'

export const MAX_VOLUME_ML = 80
/** 球形瓶的概念容积：1 L，用来估算瓶内气体压强 */
export const SPHERE_GAS_VOLUME_L = 1
const BASE_WATER_COLOR = '#DDEEF0'
const TURBIDITY_FACTOR = 2200
const SETTLE_RATE = 0.34
const AMBIENT_TEMPERATURE = 25
const HEATED_TEMPERATURE = 92
const HEAT_RATE = 0.06
const GAS_CONSTANT = 8.314
const EPS = 1e-9

export interface ActiveReactionState {
  reaction: Reaction
  totalExtent: number
  extent: number
  rate: number
  startedAt: number
}

/** 容器旁标注用的分子账目 */
interface CompoundState {
  key: string
  formula: string
  name: string
  color: string
  phase: Phase
  state?: 's' | 'g'
  moles: number
  origin: SpeciesOrigin
}

export interface EngineState {
  /** 容器形态：球形瓶（密封，可装气体）或烧杯（敞开） */
  vessel: VesselKind
  amounts: Map<string, number>
  suspended: Map<string, number>
  sediment: Map<string, number>
  gases: Map<string, number>
  /** 记录物种是从试剂加入的还是反应生成的，用于容器旁的标注 */
  origins: Map<string, SpeciesOrigin>
  /** 按化学式记账的分子，用于分子维度的标注 */
  compounds: Map<string, CompoundState>
  /** 已开启的装置操作：加热 / 通电 / 点燃 */
  operations: Set<OperationKind>
  /** 只演示一次的反应，记录已完成的 id */
  completed: Set<string>
  volumeMl: number
  temperatureC: number
  ph: number
  solutionColor: string
  turbidity: number
  turbidityColor: string
  active: ActiveReactionState | null
  lastReactionId: string | null
  indicators: Set<string>
  log: LogEntry[]
  timeSec: number
  speed: number
  paused: boolean
  events: EngineEvent[]
}

function createInitialState(vessel: VesselKind = 'sphere'): EngineState {
  return {
    vessel,
    amounts: new Map(),
    suspended: new Map(),
    sediment: new Map(),
    gases: new Map(),
    origins: new Map(),
    compounds: new Map(),
    operations: new Set(),
    completed: new Set(),
    volumeMl: 0,
    temperatureC: AMBIENT_TEMPERATURE,
    ph: 7,
    solutionColor: BASE_WATER_COLOR,
    turbidity: 0,
    turbidityColor: '#F2F0E8',
    active: null,
    lastReactionId: null,
    indicators: new Set(),
    log: [],
    timeSec: 0,
    speed: 1,
    paused: false,
    events: [],
  }
}

/** 瓶内气体总物质的量（mol）：气相物种的摩尔数之和 */
export function gasMolesOf(state: EngineState): number {
  let total = 0
  for (const [speciesId, moles] of state.amounts) {
    if (SPECIES_BY_ID[speciesId]?.phase === 'g') total += moles
  }
  return total
}

/**
 * 瓶内压强（kPa），理想气体 p = nRT/V。
 * 液体占掉的体积会从瓶容积里扣掉，所以溶液越多、气相空间越小、压强越高。
 */
export function pressureKPaOf(state: EngineState): number {
  const gasVolumeL = Math.max(0.05, SPHERE_GAS_VOLUME_L - state.volumeMl / 1000)
  return (
    (gasMolesOf(state) * GAS_CONSTANT * (state.temperatureC + 273.15)) /
    (gasVolumeL / 1000) /
    1000
  )
}

export class LabEngine {
  state: EngineState = createInitialState()
  private nextLogId = 1

  reset(): void {
    // 重置的是瓶里的东西，容器形态跟随当前视图保持不变
    const vessel = this.state.vessel
    this.state = createInitialState(vessel)
    this.nextLogId = 1
    this.state.events.push({ type: 'reset', at: 0 })
  }

  /**
   * 切换容器形态。球形瓶是密封的概念容器：气体留在瓶里，可以继续参与反应；
   * 烧杯敞开：气体产物直接逸出。
   */
  setVessel(vessel: VesselKind): void {
    if (vessel === this.state.vessel) return
    this.state.vessel = vessel
  }

  /** 球形瓶是密封的，气体只能在这里加入 */
  private get sealed(): boolean {
    return this.state.vessel === 'sphere'
  }

  setSpeed(speed: number): void {
    this.state.speed = Math.min(3, Math.max(0.25, speed))
  }

  setPaused(paused: boolean): void {
    this.state.paused = paused
  }

  /** 开启 / 关闭装置操作（加热、通电等） */
  setOperation(kind: OperationKind, on: boolean): void {
    if (on === this.state.operations.has(kind)) return
    if (on) {
      this.state.operations.add(kind)
    } else {
      this.state.operations.delete(kind)
    }
    this.log(`${on ? '开启' : '关闭'}${OPERATION_META[kind].label}`, 'info')
  }

  canAddReagent(reagentId: string): boolean {
    const reagent = REAGENTS_BY_ID[reagentId]
    if (!reagent) return false
    // 气体只能充进密封的球形瓶
    if (reagent.addAnimation === 'gas') return this.sealed
    if (reagent.volumeMl <= 0) return true
    return this.state.volumeMl + reagent.volumeMl <= MAX_VOLUME_ML + EPS
  }

  addReagent(reagentId: string): AddResult {
    const reagent = REAGENTS_BY_ID[reagentId]
    if (!reagent) {
      return { ok: false, message: '未知试剂' }
    }
    if (reagent.addAnimation === 'gas' && !this.sealed) {
      return {
        ok: false,
        message: '气体试剂只能充入球形瓶，请切换到「关注反应」视图。',
      }
    }
    if (!this.canAddReagent(reagentId)) {
      return {
        ok: false,
        message: `烧杯最多容纳 ${MAX_VOLUME_ML} mL 液体，请先重置实验。`,
      }
    }

    this.state.volumeMl += reagent.volumeMl
    // 重新加入试剂后，允许“只演示一次”的反应再次进行
    this.state.completed.clear()
    for (const entry of reagent.composition) {
      const species = SPECIES_BY_ID[entry.speciesId]
      if (!species) continue
      this.state.amounts.set(
        entry.speciesId,
        (this.state.amounts.get(entry.speciesId) ?? 0) + entry.moles,
      )
      if (!this.state.origins.has(entry.speciesId)) {
        this.state.origins.set(entry.speciesId, 'reagent')
      }
      if (species.kind === 'indicator') {
        this.state.indicators.add(entry.speciesId)
      }
    }

    const amountText = reagent.volumeMl > 0 ? `${reagent.volumeMl} mL ` : ''
    this.recordCompound(reagent)
    this.log(`加入 ${amountText}${reagent.name}`, 'info')
    this.state.events.push({ type: 'add', reagentId, at: this.state.timeSec })
    this.recomputeDerived()
    return { ok: true, message: `已加入${reagent.name}` }
  }

  /** 把加入的试剂按分子式记账，供容器旁标注使用；水与指示剂不计入 */
  private recordCompound(reagent: Reagent): void {
    const key = normalizeFormula(reagent.formula)
    if (key === 'H2O' || reagent.category === '指示剂') return
    const moles = reagentCompoundMoles(reagent)
    if (moles <= 0) return
    const existing = this.state.compounds.get(key)
    if (existing) {
      existing.moles += moles
      return
    }
    const info = compoundInfo(reagent.formula)
    this.state.compounds.set(key, {
      key,
      formula: reagent.formula,
      name: info.name,
      color: reagent.color,
      phase: info.phase,
      moles,
      origin: 'reagent',
    })
  }

  tick(rawDt: number): void {
    if (this.state.paused) return
    const dt = Math.min(0.1, Math.max(0, rawDt)) * this.state.speed
    if (dt <= 0) return

    this.state.timeSec += dt
    this.state.temperatureC +=
      (AMBIENT_TEMPERATURE - this.state.temperatureC) * Math.min(0.25, 0.04 * dt)
    if (this.state.operations.has('heat') && this.state.volumeMl > 0) {
      this.state.temperatureC +=
        (HEATED_TEMPERATURE - this.state.temperatureC) * Math.min(0.2, HEAT_RATE * dt)
    }

    this.settle(dt)

    if (!this.state.active) {
      this.tryStartReaction()
    }
    if (this.state.active) {
      this.advanceActive(dt)
    }

    this.recomputeDerived()
  }

  private settle(dt: number): void {
    for (const [speciesId, moles] of this.state.suspended) {
      const species = SPECIES_BY_ID[speciesId]
      if (!species?.isPrecipitate || moles <= EPS) continue
      const transfer = Math.min(moles, moles * SETTLE_RATE * dt)
      if (transfer <= 0) continue
      this.state.suspended.set(speciesId, moles - transfer)
      this.state.sediment.set(speciesId, (this.state.sediment.get(speciesId) ?? 0) + transfer)
    }
  }

  private tryStartReaction(): void {
    const candidates = REACTIONS.filter((reaction) => {
      // 需要加热 / 通电的反应必须先完成对应操作
      if (reaction.operation && !this.state.operations.has(reaction.operation)) return false
      if (reaction.once && this.state.completed.has(reaction.id)) return false
      if (!this.hasEnough(reaction.catalyst, 1)) return false
      return reaction.reactants.every((entry) =>
        this.hasEnough(entry.speciesId, entry.coeff),
      )
    }).sort((a, b) => b.priority - a.priority)

    const reaction = candidates[0]
    if (!reaction) return

    let extent = Math.min(
      ...reaction.reactants.map(
        (entry) => (this.state.amounts.get(entry.speciesId) ?? 0) / entry.coeff,
      ),
    )
    if (reaction.maxExtent !== undefined) {
      extent = Math.min(extent, reaction.maxExtent)
    }
    if (extent <= EPS) return

    const durationSec = Math.max(0.1, reaction.durationMs / 1000)
    this.state.active = {
      reaction,
      totalExtent: extent,
      extent: 0,
      rate: extent / durationSec,
      startedAt: this.state.timeSec,
    }
    this.state.lastReactionId = reaction.id
    this.log(`开始反应：${reaction.phenomenon}`, 'reaction')
    this.state.events.push({
      type: 'reaction-start',
      reactionId: reaction.id,
      at: this.state.timeSec,
    })
  }

  private advanceActive(dt: number): void {
    const active = this.state.active
    if (!active) return

    // 关掉酒精灯或电源，正在进行的反应随之停住
    if (active.reaction.operation && !this.state.operations.has(active.reaction.operation)) {
      return
    }

    const remaining = active.totalExtent - active.extent
    if (remaining <= EPS) {
      this.finishActive()
      return
    }

    let step = Math.min(remaining, active.rate * dt)
    for (const entry of active.reaction.reactants) {
      const available = this.state.amounts.get(entry.speciesId) ?? 0
      step = Math.min(step, available / entry.coeff)
    }

    if (step <= EPS) {
      this.finishActive()
      return
    }

    for (const entry of active.reaction.reactants) {
      this.consumeSpecies(entry.speciesId, entry.coeff * step)
    }

    // 分子账本：按分子方程式的系数消耗与生成
    this.consumeCompounds(active.reaction, step)

    for (const entry of active.reaction.products) {
      const species = getSpecies(entry.speciesId)
      const amount = entry.coeff * step
      if (species.id === 'h2o') continue
      this.state.origins.set(species.id, 'product')
      if (species.phase === 'g') {
        this.state.gases.set(species.id, (this.state.gases.get(species.id) ?? 0) + amount)
        this.state.events.push({
          type: 'gas',
          speciesId: species.id,
          moles: amount,
          at: this.state.timeSec,
        })
        // 密封的球形瓶：气体留在瓶内，可以继续参与下一步反应
        if (this.sealed) {
          this.state.amounts.set(species.id, (this.state.amounts.get(species.id) ?? 0) + amount)
        }
        continue
      }

      this.state.amounts.set(species.id, (this.state.amounts.get(species.id) ?? 0) + amount)
      if (species.isPrecipitate) {
        this.state.suspended.set(
          species.id,
          (this.state.suspended.get(species.id) ?? 0) + amount,
        )
      }
    }

    if (active.reaction.deltaH) {
      const heatJ = -active.reaction.deltaH * step * 1000
      const massG = Math.max(this.state.volumeMl, 20)
      this.state.temperatureC = Math.min(
        100,
        Math.max(0, this.state.temperatureC + heatJ / (massG * 4.18)),
      )
    }

    this.produceCompounds(active.reaction, step)

    active.extent += step
    if (active.extent >= active.totalExtent - EPS) {
      this.finishActive()
    }
  }

  private consumeCompounds(reaction: Reaction, step: number): void {
    const catalyst = catalystFormula(reaction)
    for (const term of compoundEquation(reaction).left) {
      if (term.key === 'H2O') continue
      // 催化剂写在箭头上，不随反应消耗
      if (catalyst && term.key === catalyst) continue
      const entry = this.state.compounds.get(term.key)
      if (!entry) continue
      entry.moles = Math.max(0, entry.moles - term.coeff * step)
      if (entry.moles <= 1e-9) {
        this.state.compounds.delete(term.key)
      }
    }
  }

  private produceCompounds(reaction: Reaction, step: number): void {
    for (const term of compoundEquation(reaction).right) {
      // 水是溶剂，一般不单独标注；只有“生成水雾”这类反应才把水算作产物
      if (term.key === 'H2O' && !reaction.effects?.condensation) continue
      const info = compoundInfo(term.formula)
      const phase: Phase =
        term.state === 'g' ? 'g' : term.state === 's' ? 's' : info.phase
      const existing = this.state.compounds.get(term.key)
      if (existing) {
        existing.moles += term.coeff * step
        existing.phase = phase
        existing.state = term.state ?? existing.state
        continue
      }
      this.state.compounds.set(term.key, {
        key: term.key,
        formula: term.formula,
        name: info.name,
        color: info.color,
        phase,
        state: term.state,
        moles: term.coeff * step,
        origin: 'product',
      })
    }
  }

  private finishActive(): void {
    const active = this.state.active
    if (!active) return
    active.extent = active.totalExtent
    this.state.active = null
    this.state.lastReactionId = active.reaction.id
    if (active.reaction.once) {
      this.state.completed.add(active.reaction.id)
    }
    // 敞口容器里气体产物会逸出，标注随之收回；密封的球形瓶里气体留在瓶内
    if (!this.sealed) {
      for (const term of compoundEquation(active.reaction).right) {
        if (term.state === 'g') {
          this.state.compounds.delete(term.key)
        }
      }
    }
    this.log(`反应完成：${active.reaction.phenomenon}`, 'success')
    this.state.events.push({
      type: 'reaction-end',
      reactionId: active.reaction.id,
      at: this.state.timeSec,
    })
  }

  private consumeSpecies(speciesId: string, requested: number): number {
    const species = SPECIES_BY_ID[speciesId]
    if (!species) return 0
    const current = this.state.amounts.get(speciesId) ?? 0
    const actual = Math.max(0, Math.min(current, requested))
    if (actual <= 0) return 0
    this.state.amounts.set(speciesId, current - actual)

    if (species.isPrecipitate) {
      const suspended = this.state.suspended.get(speciesId) ?? 0
      const fromSuspended = Math.min(suspended, actual)
      this.state.suspended.set(speciesId, suspended - fromSuspended)
      const remainder = actual - fromSuspended
      if (remainder > 0) {
        const sediment = this.state.sediment.get(speciesId) ?? 0
        this.state.sediment.set(speciesId, Math.max(0, sediment - remainder))
      }
    }

    return actual
  }

  private hasEnough(speciesId: string | undefined, coeff = 1): boolean {
    if (!speciesId) return true
    return (this.state.amounts.get(speciesId) ?? 0) > EPS * coeff
  }

  private recomputeDerived(): void {
    this.state.ph = computePH(this.state.amounts, this.state.volumeMl)

    const colorEntries: ColorWeight[] = [{ color: BASE_WATER_COLOR, weight: 0.2 }]
    for (const [speciesId, moles] of this.state.amounts) {
      const species = SPECIES_BY_ID[speciesId]
      if (!species || moles <= EPS || species.phase !== 'aq') continue
      if (species.tintStrength > 0) {
        colorEntries.push({ color: species.color, weight: moles * species.tintStrength })
      }
    }
    for (const indicatorId of this.state.indicators) {
      const appearance = indicatorAppearance(indicatorId, this.state.ph)
      if (appearance.alpha > 0) {
        colorEntries.push({ color: appearance.color, weight: appearance.alpha * 4 })
      }
    }
    this.state.solutionColor = blendHexColors(colorEntries, BASE_WATER_COLOR)

    let suspendedTotal = 0
    const turbidityEntries: ColorWeight[] = []
    for (const [speciesId, moles] of this.state.suspended) {
      if (moles <= EPS) continue
      const species = SPECIES_BY_ID[speciesId]
      if (!species?.isPrecipitate) continue
      suspendedTotal += moles
      turbidityEntries.push({ color: species.color, weight: moles })
    }
    this.state.turbidity = Math.min(
      1,
      (suspendedTotal * TURBIDITY_FACTOR) / Math.max(this.state.volumeMl, 10),
    )
    this.state.turbidityColor = blendHexColors(turbidityEntries, '#F2F0E8')
  }

  getSnapshot(): LabSnapshot {
    const contents: ContentView[] = []
    for (const [speciesId, moles] of this.state.amounts) {
      const species = SPECIES_BY_ID[speciesId]
      if (!species) continue
      if (species.id === 'h2o') continue
      if (moles <= 1e-7 && !this.state.indicators.has(speciesId)) continue
      contents.push({
        species,
        moles,
        concentrationM:
          species.phase === 'aq' && this.state.volumeMl > 0
            ? moles / (this.state.volumeMl / 1000)
            : 0,
        suspendedMoles: this.state.suspended.get(speciesId) ?? 0,
        sedimentMoles: this.state.sediment.get(speciesId) ?? 0,
        origin: this.state.origins.get(speciesId) ?? 'reagent',
      })
    }
    contents.sort((a, b) => b.moles - a.moles)

    const active = this.state.active
    const canAdd: Record<string, boolean> = {}
    for (const reagent of REAGENTS) {
      canAdd[reagent.id] = this.canAddReagent(reagent.id)
    }

    const compounds: CompoundView[] = []
    for (const entry of this.state.compounds.values()) {
      if (entry.moles <= 1e-7) continue
      compounds.push({
        key: entry.key,
        formula: entry.formula,
        name: entry.name,
        moles: entry.moles,
        color: entry.color,
        phase: entry.phase,
        state: entry.state,
        origin: entry.origin,
      })
    }

    const availableOperations = new Set<OperationKind>()
    for (const reaction of REACTIONS) {
      if (!reaction.operation) continue
      const ready = reaction.reactants.every((entry) =>
        this.hasEnough(entry.speciesId, entry.coeff),
      )
      if (ready) availableOperations.add(reaction.operation)
    }
    for (const operation of this.state.operations) {
      availableOperations.add(operation)
    }

    const gasMoles = gasMolesOf(this.state)
    const pressureKPa = pressureKPaOf(this.state)

    return {
      contents,
      compounds,
      vessel: this.state.vessel,
      volumeMl: this.state.volumeMl,
      maxVolumeMl: MAX_VOLUME_ML,
      temperatureC: this.state.temperatureC,
      ph: this.state.ph,
      solutionColor: this.state.solutionColor,
      turbidity: this.state.turbidity,
      turbidityColor: this.state.turbidityColor,
      gasMoles,
      pressureKPa,
      activeReaction: active
        ? {
            id: active.reaction.id,
            progress:
              active.totalExtent > 0 ? Math.min(1, active.extent / active.totalExtent) : 0,
            reaction: active.reaction,
          }
        : null,
      lastReactionId: this.state.lastReactionId,
      log: [...this.state.log],
      indicators: [...this.state.indicators],
      gases: [...this.state.gases.entries()].map(([speciesId, moles]) => ({ speciesId, moles })),
      canAdd,
      operations: [...this.state.operations],
      availableOperations: [...availableOperations],
    }
  }

  drainEvents(): EngineEvent[] {
    const events = this.state.events
    this.state.events = []
    return events
  }

  private log(text: string, tone: LogEntry['tone']): void {
    this.state.log.push({
      id: this.nextLogId++,
      time: Date.now(),
      text,
      tone,
    })
    if (this.state.log.length > 80) {
      this.state.log.shift()
    }
  }
}

export function speciesById(speciesId: string): Species {
  return getSpecies(speciesId)
}
