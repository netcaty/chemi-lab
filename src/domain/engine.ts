import { blendHexColors, type ColorWeight } from './color'
import {
  catalystFormula,
  compoundEquation,
  compoundInfo,
  compoundIons,
  normalizeFormula,
  reagentCompoundMoles,
  speciesForFormula,
} from './compounds'
import { EXCLUSIVE_OPERATIONS, OPERATION_META } from './operations'
import { computePH, indicatorAppearance } from './ph'
import { REACTIONS } from './reactions'
import { REAGENTS, REAGENTS_BY_ID } from './reagents'
import { getSpecies, SPECIES_BY_ID } from './species'
import type {
  AddResult,
  BenchItemView,
  CompoundView,
  ContentView,
  EngineEvent,
  ExtractableView,
  LabSnapshot,
  LogEntry,
  OperationKind,
  Phase,
  RatioGate,
  Reaction,
  Species,
  SpeciesOrigin,
  Reagent,
  VesselKind,
} from './types'

export const MAX_VOLUME_ML = 80
/** 玻璃立方体的概念容积：1 L，用来估算箱内气体压强 */
export const SPHERE_GAS_VOLUME_L = 1
const BASE_WATER_COLOR = '#DDEEF0'
const TURBIDITY_FACTOR = 2200
const SETTLE_RATE = 0.34
const AMBIENT_TEMPERATURE = 25
/** 液体加热的上限：水浴沸腾后不会继续升温 */
const HEATED_TEMPERATURE = 92
/** 酒精灯外焰约 500 °C，坩埚里的固体能灼烧到这个量级 */
const SOLID_HEATED_TEMPERATURE = 420
/** 酒精喷灯可以把固体烧到 900 °C 左右 */
const SOLID_HIGH_HEAT_TEMPERATURE = 900
/** 每秒向目标温度收敛的比例：几秒钟就能看到固体烧红 */
const HEAT_RATE = 0.45
/** 燃烧时温度向火焰温度收敛的速度 */
const FLAME_HEAT_RATE = 0.6
/** 燃烧放热把体系带到的量级；不是精确的绝热火焰温度 */
const FLAME_TEMPERATURE = 650
const GAS_CONSTANT = 8.314
const EPS = 1e-9
/**
 * 水的“体积 ↔ 物质的量”换算。0.5 mol 配 10 mL（蒸馏水试剂），
 * 即 20 mL/mol。真实值是 18，这里沿用模型自己的取整，避免两套账漂移。
 */
const WATER_ML_PER_MOL = 20

export interface ActiveReactionState {
  reaction: Reaction
  totalExtent: number
  extent: number
  rate: number
  /** 缺少催化剂时的降速倍率 */
  rateScale: number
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

/** 实验台上的一件物质：从箱里取出来、暂时放在一旁 */
export interface BenchItemState {
  /** 合并键：相态 + 化学式 */
  key: string
  formula: string
  name: string
  color: string
  phase: Phase
  moles: number
  /** 取出的是水时记录毫升数 */
  volumeMl: number
  /** 有独立物种的物质记下来源，放回时直接还原 */
  speciesId?: string
  /** 分子账本里的化学式键 */
  compoundKey: string
}

export interface EngineState {
  /** 容器形态：玻璃立方体（密封，可装气体）或烧杯（敞开） */
  vessel: VesselKind
  amounts: Map<string, number>
  suspended: Map<string, number>
  sediment: Map<string, number>
  gases: Map<string, number>
  /** 记录物种是从试剂加入的还是反应生成的，用于容器旁的标注 */
  origins: Map<string, SpeciesOrigin>
  /** 按化学式记账的分子，用于分子维度的标注 */
  compounds: Map<string, CompoundState>
  /** 实验台：从箱里取出来放到一旁的物质 */
  bench: Map<string, BenchItemState>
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

function createInitialState(vessel: VesselKind = 'cube'): EngineState {
  return {
    vessel,
    amounts: new Map(),
    suspended: new Map(),
    sediment: new Map(),
    gases: new Map(),
    origins: new Map(),
    compounds: new Map(),
    bench: new Map(),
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

function formatMolesText(moles: number): string {
  const mmol = moles * 1000
  if (mmol >= 10) return `${mmol.toFixed(0)} mmol`
  if (mmol >= 1) return `${mmol.toFixed(1)} mmol`
  return `${mmol.toFixed(2)} mmol`
}

/** 箱内气体总物质的量（mol）：气相物种的摩尔数之和 */
export function gasMolesOf(state: EngineState): number {  let total = 0
  for (const [speciesId, moles] of state.amounts) {
    if (SPECIES_BY_ID[speciesId]?.phase === 'g') total += moles
  }
  return total
}

/**
 * 箱内压强（kPa），理想气体 p = nRT/V。
 * 液体占掉的体积会从箱容积里扣掉，所以溶液越多、气相空间越小、压强越高。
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
    // 重置的是箱里的东西，容器形态跟随当前视图保持不变
    const vessel = this.state.vessel
    this.state = createInitialState(vessel)
    this.nextLogId = 1
    this.state.events.push({ type: 'reset', at: 0 })
  }

  /**
   * 切换容器形态。玻璃立方体是密封的概念容器：气体留在箱里，可以继续参与反应；
   * 烧杯敞开：气体产物直接逸出。
   */
  setVessel(vessel: VesselKind): void {
    if (vessel === this.state.vessel) return
    this.state.vessel = vessel
  }

  /** 玻璃立方体是密封的，气体只能在这里加入 */
  private get sealed(): boolean {
    return this.state.vessel === 'cube'
  }

  // ── 取出与放回 ────────────────────────────────────────────────────
  // 概念实验不模拟取样、过滤、移液：点一下就把物质从箱里挪到实验台。
  // 但账要记清楚——离子账、沉淀的两态、气体账本、分子标注账本必须同时动。

  /** 按物种取出（固体、沉淀、气体、催化剂、指示剂） */
  extractSpecies(speciesId: string, moles = Number.POSITIVE_INFINITY): AddResult {
    const species = SPECIES_BY_ID[speciesId]
    if (!species) return { ok: false, message: '没有这种物质' }
    const available = this.state.amounts.get(speciesId) ?? 0
    const actual = Math.min(available, Math.max(0, moles))
    if (actual <= 1e-9) return { ok: false, message: '箱里没有这种物质' }

    this.consumeSpecies(speciesId, actual)
    this.deductCompound(species.formula, actual)
    this.pushBench(species, actual, 0)
    this.afterExtract(`${species.name} ${formatMolesText(actual)}`)
    return { ok: true, message: `已取出${species.name}` }
  }

  /**
   * 按化学式取出。有独立物种的走物种（Cu 扣铜单质而不是铜离子），
   * 只存在于溶液里的可溶盐按化学计量扣离子。
   */
  extractCompound(formulaKey: string, moles = Number.POSITIVE_INFINITY): AddResult {
    const key = normalizeFormula(formulaKey)
    const entry = this.state.compounds.get(key)
    if (!entry) return { ok: false, message: '箱里没有这种物质' }
    const limit = this.extractableLimit(key)
    if (limit <= 1e-9) return { ok: false, message: '这件物质现在还取不出来' }
    const actual = Math.min(limit, Math.max(0, moles))
    if (actual <= 1e-9) return { ok: false, message: '取出量必须大于 0' }

    const speciesList = speciesForFormula(key).filter((item) => item.kind !== 'ion')
    if (speciesList.length > 0) {
      let left = actual
      let chosen: Species | null = null
      let chosenMoles = 0
      for (const species of speciesList) {
        if (left <= 1e-9) break
        const available = this.state.amounts.get(species.id) ?? 0
        const take = Math.min(available, left)
        if (take <= 1e-9) continue
        this.consumeSpecies(species.id, take)
        if (take > chosenMoles) {
          chosen = species
          chosenMoles = take
        }
        left -= take
      }
      if (chosen) this.pushBench(chosen, actual, 0, key)
    } else {
      const ions = compoundIons(key)
      if (!ions) return { ok: false, message: '这种物质取不出来' }
      for (const ion of ions) {
        this.consumeSpecies(ion.speciesId, ion.count * actual)
      }
      this.pushBenchLike(entry, actual, key)
    }

    entry.moles = Math.max(0, entry.moles - actual)
    if (entry.moles <= 1e-9) this.state.compounds.delete(key)
    this.afterExtract(`${entry.name} ${formatMolesText(actual)}`)
    return { ok: true, message: `已取出${entry.name}` }
  }

  /** 按毫升取水：扣体积，同时按 20 mL/mol 扣水的物质的量 */
  extractWater(ml: number): AddResult {
    const actual = Math.min(this.state.volumeMl, Math.max(0, ml))
    if (actual <= 1e-6) return { ok: false, message: '箱里没有水' }
    this.state.volumeMl = Math.max(0, this.state.volumeMl - actual)

    const moles = actual / WATER_ML_PER_MOL
    const recorded = this.state.amounts.get('h2o') ?? 0
    if (recorded > 0) {
      this.state.amounts.set('h2o', Math.max(0, recorded - moles))
      if ((this.state.amounts.get('h2o') ?? 0) <= EPS) this.state.amounts.delete('h2o')
    }

    this.pushBench(SPECIES_BY_ID.h2o, moles, actual, 'H2O')
    this.afterExtract(`水 ${actual.toFixed(1)} mL`)
    return { ok: true, message: '已取出水' }
  }

  /** 把实验台上的东西放回箱里 */
  returnBenchItem(benchKey: string, moles = Number.POSITIVE_INFINITY): AddResult {
    const item = this.state.bench.get(benchKey)
    if (!item) return { ok: false, message: '实验台上没有这件物质' }
    const take = Math.min(item.moles, Math.max(0, moles))
    if (take <= 1e-9) return { ok: false, message: '放回量必须大于 0' }

    const isWater = item.compoundKey === 'H2O'
    if (isWater) {
      const ml = take * WATER_ML_PER_MOL
      if (this.state.volumeMl + ml > MAX_VOLUME_ML + EPS) {
        return { ok: false, message: '箱里装不下这么多水' }
      }
      this.state.volumeMl += ml
      this.state.amounts.set('h2o', (this.state.amounts.get('h2o') ?? 0) + take)
    } else if (item.speciesId) {
      const species = SPECIES_BY_ID[item.speciesId]
      if (species.phase === 'g' && !this.sealed) {
        return { ok: false, message: '敞口烧杯里放回气体，它会立刻逸出' }
      }
      this.addSpeciesBack(species, take)
    } else {
      const ions = compoundIons(item.compoundKey)
      if (!ions) return { ok: false, message: '这件物质放不回去' }
      for (const ion of ions) {
        this.state.amounts.set(
          ion.speciesId,
          (this.state.amounts.get(ion.speciesId) ?? 0) + ion.count * take,
        )
      }
    }

    if (!isWater) {
      const existing = this.state.compounds.get(item.compoundKey)
      if (existing) {
        existing.moles += take
        // 放回来的东西是“投进容器的物质”，不是这次反应的生成物：
        // 标注要回到反应物一侧，否则取出再放回会被当成产物。
        existing.origin = 'reagent'
      } else {
        this.state.compounds.set(item.compoundKey, {
          key: item.compoundKey,
          formula: item.formula,
          name: item.name,
          color: item.color,
          phase: item.phase,
          moles: take,
          origin: 'reagent',
        })
      }
    }

    item.moles -= take
    item.volumeMl = isWater ? item.moles * WATER_ML_PER_MOL : 0
    if (item.moles <= 1e-9) this.state.bench.delete(benchKey)

    this.recomputeDerived()
    this.log(`放回 ${item.name}`, 'info')
    return { ok: true, message: `已放回${item.name}` }
  }

  /** 这件物质最多能取出多少：分子账本与真实存量取小 */
  private extractableLimit(key: string): number {
    const ledger = this.state.compounds.get(key)?.moles ?? 0
    if (ledger <= 0) return 0
    const speciesList = speciesForFormula(key).filter((item) => item.kind !== 'ion')
    if (speciesList.length > 0) {
      const chemical = speciesList.reduce(
        (sum, species) => sum + (this.state.amounts.get(species.id) ?? 0),
        0,
      )
      return Math.max(0, Math.min(ledger, chemical))
    }
    const ions = compoundIons(key)
    if (!ions || ions.length === 0) return 0
    const chemical = Math.min(
      ...ions.map((ion) => (this.state.amounts.get(ion.speciesId) ?? 0) / ion.count),
    )
    return Math.max(0, Math.min(ledger, chemical))
  }

  private deductCompound(formula: string, moles: number): void {
    const key = normalizeFormula(formula)
    const entry = this.state.compounds.get(key)
    if (!entry) return
    entry.moles = Math.max(0, entry.moles - moles)
    if (entry.moles <= 1e-9) this.state.compounds.delete(key)
  }

  private pushBench(
    species: Species,
    moles: number,
    volumeMl: number,
    compoundKey?: string,
  ): void {
    this.pushBenchLike(
      {
        formula: species.formula,
        name: species.name,
        color: species.color,
        phase: species.phase,
      },
      moles,
      compoundKey ?? normalizeFormula(species.formula),
      species.id,
      volumeMl,
    )
  }

  /** 同一化学式同一相态合并成一条，显示累计量 */
  private pushBenchLike(
    info: { formula: string; name: string; color: string; phase: Phase },
    moles: number,
    compoundKey: string,
    speciesId?: string,
    volumeMl = 0,
  ): void {
    const benchKey = `${info.phase}|${normalizeFormula(info.formula)}`
    const existing = this.state.bench.get(benchKey)
    if (existing) {
      existing.moles += moles
      existing.volumeMl += volumeMl
      existing.compoundKey = compoundKey
      return
    }
    this.state.bench.set(benchKey, {
      key: benchKey,
      formula: info.formula,
      name: info.name,
      color: info.color,
      phase: info.phase,
      moles,
      volumeMl,
      speciesId,
      compoundKey,
    })
  }

  private addSpeciesBack(species: Species, moles: number): void {
    this.state.amounts.set(species.id, (this.state.amounts.get(species.id) ?? 0) + moles)
    if (species.isPrecipitate) {
      this.state.suspended.set(species.id, (this.state.suspended.get(species.id) ?? 0) + moles)
    }
    if (species.phase === 'g') {
      this.state.gases.set(species.id, (this.state.gases.get(species.id) ?? 0) + moles)
    }
    // 从实验台放回的物质按“加入的试剂”记账，标注回到反应物一侧。
    // 产物水雾之类的视觉效果只认 origin === 'product'，放回的水不该再冒水雾。
    this.state.origins.set(species.id, 'reagent')
  }

  /** 取出后统一重算；如果当前反应的反应物被拿走，反应就此中止 */
  private afterExtract(label: string): void {
    this.recomputeDerived()
    this.log(`取出 ${label}`, 'info')
    const active = this.state.active
    if (!active) return
    const stillEnough = active.reaction.reactants.every((entry) =>
      this.hasEnough(entry.speciesId, entry.coeff),
    )
    if (!stillEnough) {
      this.abortActive('反应中止：反应物被取出')
    }
  }

  /** 中止反应：已经生成的部分保留，不倒退，也不写“反应完成” */
  private abortActive(reason: string): void {
    const active = this.state.active
    if (!active) return
    this.state.active = null
    this.state.lastReactionId = active.reaction.id
    this.log(reason, 'warn')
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
      // 四个条件互斥：点上酒精喷灯，就不该同时“燃着酒精灯”
      for (const other of EXCLUSIVE_OPERATIONS) {
        if (other !== kind) this.state.operations.delete(other)
      }
      this.state.operations.add(kind)
    } else {
      this.state.operations.delete(kind)
    }
    this.log(`${on ? '开启' : '关闭'}${OPERATION_META[kind].label}`, 'info')
  }

  canAddReagent(reagentId: string): boolean {
    const reagent = REAGENTS_BY_ID[reagentId]
    if (!reagent) return false
    // 气体只能充进密闭的玻璃立方体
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
        message: '气体试剂只能充入玻璃立方体，请切换到「关注反应」视图。',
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
    const burning = Boolean(this.state.active?.reaction.effects?.flame)
    const target = this.temperatureTarget(burning)
    if (target === null) {
      // 牛顿冷却：温差越大掉得越快，灼烧结束后能明显看到温度回落
      const delta = this.state.temperatureC - AMBIENT_TEMPERATURE
      const coolRate = 0.015 + Math.abs(delta) * 0.0009
      this.state.temperatureC -= delta * Math.min(0.3, coolRate * dt)
    } else {
      // 有热源（或正在燃烧）时，体系向目标温度收敛
      const rate = burning
        ? FLAME_HEAT_RATE
        : this.state.operations.has('highHeat')
          ? HEAT_RATE * 1.2
          : HEAT_RATE
      this.state.temperatureC += (target - this.state.temperatureC) * Math.min(0.25, rate * dt)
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

  /**
   * 受热体系的目标温度。
   * 有液体时受沸点限制（92 °C）；固体干烧能到酒精灯外焰的温度，
   * 换酒精喷灯再往上提一个档。
   * 正在燃烧的反应自身就是热源，温度直接到火焰的量级。
   */
  private temperatureTarget(burning: boolean): number | null {
    const candidates: number[] = []
    const hasLiquid = this.state.volumeMl > 0
    if (this.state.operations.has('highHeat')) {
      candidates.push(hasLiquid ? 100 : SOLID_HIGH_HEAT_TEMPERATURE)
    } else if (this.state.operations.has('heat')) {
      candidates.push(hasLiquid ? HEATED_TEMPERATURE : SOLID_HEATED_TEMPERATURE)
    }
    if (burning) candidates.push(FLAME_TEMPERATURE)
    if (candidates.length === 0) return null
    return Math.max(...candidates)
  }

  private settle(dt: number): void {
    for (const [speciesId, moles] of this.state.suspended) {
      const species = SPECIES_BY_ID[speciesId]
      if (!species?.isPrecipitate || moles <= EPS) continue
      const transfer = Math.min(
        moles,
        moles * SETTLE_RATE * (species.settleScale ?? 1) * dt,
      )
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
      // 氧化剂与可燃物的比例不对，这条路径就不成立（例如氧气不足时不走完全氧化）
      if (!this.passesRatioGate(reaction.ratioGate)) return false
      // 没有催化剂：允许降速进行的（如氯酸钾）继续，其余直接不反应
      if (!this.hasEnough(reaction.catalyst, 1) && !reaction.slowWithoutCatalyst) return false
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

    const hasCatalyst = this.hasEnough(reaction.catalyst, 1)
    const durationSec = Math.max(0.1, reaction.durationMs / 1000)
    this.state.active = {
      reaction,
      totalExtent: extent,
      extent: 0,
      rate: extent / durationSec,
      rateScale: hasCatalyst ? 1 : (reaction.slowWithoutCatalyst ?? 1),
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

    let step = Math.min(remaining, active.rate * active.rateScale * dt)
    for (const entry of active.reaction.reactants) {
      const available = this.state.amounts.get(entry.speciesId) ?? 0
      step = Math.min(step, available / entry.coeff)
    }

    if (step <= EPS) {
      // 反应物被取走一类的意外中断：不能记成“反应完成”
      this.abortActive('反应中止：反应物不足')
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
        // 密闭的玻璃立方体：气体留在箱内，可以继续参与下一步反应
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
      // 溶液体系受沸点限制；干烧的固体可以烧到很高的温度
      const cap = this.state.volumeMl > 0 ? 100 : 1200
      this.state.temperatureC = Math.min(
        cap,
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
    // 敞口容器里气体产物会逸出，标注随之收回；密闭的玻璃立方体里气体留在箱内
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

    // 气体账本用于“已收集气体”与气体检验，被后续反应消耗时要同步扣减；
    // 否则烧光氧气以后，带火星木条还会报告“复燃”。
    if (species.phase === 'g') {
      const recorded = this.state.gases.get(speciesId) ?? 0
      if (recorded > 0) {
        const left = Math.max(0, recorded - actual)
        if (left <= 1e-9) {
          this.state.gases.delete(speciesId)
        } else {
          this.state.gases.set(speciesId, left)
        }
      }
    }

    return actual
  }

  private hasEnough(speciesId: string | undefined, coeff = 1): boolean {
    if (!speciesId) return true
    return (this.state.amounts.get(speciesId) ?? 0) > EPS * coeff
  }

  /**
   * 配比门控：用箱内的物质的量算氧化剂 / 可燃物的摩尔比。
   * 边界（例如恰好 O₂ : C = 1 : 1）两条路径都成立，交给 priority 决定。
   */
  private passesRatioGate(gate: RatioGate | undefined): boolean {
    if (!gate) return true
    const fuel = this.state.amounts.get(gate.fuel) ?? 0
    const oxidizer = this.state.amounts.get(gate.oxidizer) ?? 0
    if (fuel <= EPS || oxidizer <= EPS) return false
    const ratio = oxidizer / fuel
    if (gate.min !== undefined && ratio < gate.min - 1e-9) return false
    if (gate.max !== undefined && ratio > gate.max + 1e-9) return false
    return true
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

    // 实验台：已经取出来、放在一旁的物质
    const bench: BenchItemView[] = [...this.state.bench.values()]
      .filter((item) => item.moles > 1e-7)
      .map((item) => ({
        key: item.key,
        formula: item.formula,
        name: item.name,
        color: item.color,
        phase: item.phase,
        moles: item.moles,
        volumeMl: item.volumeMl,
        speciesId: item.speciesId,
        compoundKey: item.compoundKey,
      }))
    bench.sort((a, b) => b.moles - a.moles)

    // 箱里能取出的物质：分子账本逐条判断上限，水单列
    const extractable: ExtractableView[] = []
    for (const entry of this.state.compounds.values()) {
      if (entry.moles <= 1e-7) continue
      const limit = this.extractableLimit(entry.key)
      if (limit <= 1e-7) continue
      extractable.push({
        key: entry.key,
        formula: entry.formula,
        name: entry.name,
        color: entry.color,
        phase: entry.phase,
        maxMoles: limit,
        unit: 'mmol',
        ions: compoundIons(entry.key),
        dissolved: entry.phase === 'aq',
      })
    }
    if (this.state.volumeMl > 0.5) {
      extractable.push({
        key: 'H2O',
        formula: 'H2O',
        name: '水',
        color: '#CFE8F0',
        phase: 'l',
        maxMoles: this.state.volumeMl / WATER_ML_PER_MOL,
        unit: 'mL',
        maxMl: this.state.volumeMl,
        dissolved: false,
      })
    }
    extractable.sort((a, b) => b.maxMoles - a.maxMoles)

    // 箱里此刻真正存在的气体：充入的 O₂、燃烧后剩下的 O₂、生成的 CO₂ 都在这里。
    // 检验必须读这份，而不是“生成过什么”的 gases 账本。
    const vesselGases: { speciesId: string; moles: number }[] = []
    for (const [speciesId, moles] of this.state.amounts) {
      if (moles <= 1e-7) continue
      if (SPECIES_BY_ID[speciesId]?.phase !== 'g') continue
      vesselGases.push({ speciesId, moles })
    }
    vesselGases.sort((a, b) => b.moles - a.moles)

    return {
      contents,
      compounds,
      bench,
      extractable,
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
      vesselGases,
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
