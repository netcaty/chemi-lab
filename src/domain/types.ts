export type Phase = 'aq' | 's' | 'l' | 'g'

export type SpeciesKind = 'ion' | 'molecule' | 'solid' | 'gas' | 'indicator'

export interface Species {
  id: string
  formula: string
  name: string
  kind: SpeciesKind
  phase: Phase
  /** 净电荷，例如 Cu²⁺ 为 +2，SO₄²⁻ 为 -2 */
  charge: number
  /** 在溶液/粒子视图中的颜色 */
  color: string
  /** 对溶液颜色的染色能力，0 表示近无色 */
  tintStrength: number
  /** 以细小悬浮颗粒形式生成的沉淀（区别于锌粒、铁钉等块状固体） */
  isPrecipitate?: boolean
  /**
   * 沉降速度倍率，默认 1。碳酸钙这类细颗粒悬浊液要很久才沉下去，
   * 用一个小于 1 的倍率让“变浑浊”在画面上留得住。
   */
  settleScale?: number
  note?: string
}

export interface CompositionEntry {
  speciesId: string
  moles: number
}

export type ReagentCategory = '溶液' | '酸' | '碱' | '固体' | '气体' | '指示剂' | '其他'

export interface Reagent {
  id: string
  name: string
  formula: string
  category: ReagentCategory
  /** 液体加入量（mL）；固体与气体为 0 */
  volumeMl: number
  concentrationM?: number
  /** 一次加入所对应的物质的量 */
  addedMoles: number
  composition: CompositionEntry[]
  addAnimation: 'pour' | 'solid' | 'drop' | 'gas'
  color: string
  note?: string
}

export interface EquationPart {
  coeff: number
  formula: string
  charge?: number
  /** 只在生成物一侧展示 ↓ / ↑ */
  state?: 's' | 'g'
}

export interface EquationDisplay {
  left: EquationPart[]
  right: EquationPart[]
  arrow: '=' | '→'
  condition?: string
}

export interface ReactionEffects {
  gas?: string
  precipitate?: string
  colorFrom?: string
  colorTo?: string
  thermal?: 'exo' | 'endo'
  /** 燃烧火焰的主色，用于玻璃立方体里的火焰辉光 */
  flame?: 'orange' | 'blue' | 'violet' | 'white'
  /** 产物水在箱壁上凝结成水雾（氢气燃烧这类反应） */
  condensation?: boolean
}

/** 容器形态：玻璃立方体是概念容器（密封），烧杯是真实仪器（敞开） */
export type VesselKind = 'cube' | 'beaker'

/**
 * 反应条件：需要人（学生）动手给出的外部条件，未开启时相关反应不会发生。
 * 四个条件互斥——同一个容器只能处在一种加热状态里。
 */
export type OperationKind = 'ignite' | 'heat' | 'highHeat' | 'electrolysis'

/**
 * 配比门控：箱内氧化剂与可燃物的摩尔比落在 [min, max] 内，反应才可能发生。
 * 用来区分“氧气充足”与“氧气不足”两条燃烧路径——同一个可燃物，
 * 比例不同走不同的反应，而不是靠优先级硬掰。
 */
export interface RatioGate {
  /** 氧化剂（例如 O₂） */
  oxidizer: string
  /** 可燃物（例如 C） */
  fuel: string
  /** oxidizer / fuel 的下限，含边界 */
  min?: number
  /** oxidizer / fuel 的上限，含边界 */
  max?: number
}

export interface Reaction {
  id: string
  reactants: { speciesId: string; coeff: number }[]
  products: { speciesId: string; coeff: number }[]
  /** 需要满足的氧化剂/可燃物比例，未满足时反应不参与匹配 */
  ratioGate?: RatioGate
  catalyst?: string
  /**
   * 没有催化剂时的反应速率倍率。
   * 氯酸钾这类物质不是“没有二氧化锰就不分解”，而是分解得极慢，用这个字段表达。
   */
  slowWithoutCatalyst?: number
  /** 需要的外部条件，例如点燃、加热、高温、通电 */
  operation?: OperationKind
  /** 单次演示允许的最大反应进度（mol），用于电解这类原料过量的场景 */
  maxExtent?: number
  /** 做完一次后不再自动重复，直到重新加入试剂 */
  once?: boolean
  /** 数值越大越优先；用于处理竞争反应 */
  priority: number
  durationMs: number
  /** kJ/mol，负值为放热 */
  deltaH?: number
  display: {
    molecular: EquationDisplay
    /** 气相反应（燃烧等）没有离子方程式 */
    ionic?: EquationDisplay
  }
  phenomenon: string
  effects?: ReactionEffects
}

export interface LogEntry {
  id: number
  time: number
  text: string
  tone: 'info' | 'reaction' | 'warn' | 'success'
}

export interface ActiveReactionView {
  id: string
  progress: number
  reaction: Reaction
}

/** 物种进入烧杯的途径：随试剂加入，或由反应生成 */
export type SpeciesOrigin = 'reagent' | 'product'

export interface ContentView {
  species: Species
  moles: number
  concentrationM: number
  suspendedMoles: number
  sedimentMoles: number
  origin: SpeciesOrigin
}

/**
 * 以“化学式”为单位的物质账目，对应分子方程式里的反应物 / 生成物。
 * 溶液中真实存在的是离子，这里只是把试剂与反应按分子式重新记账，用于容器旁标注。
 */
export interface CompoundView {
  /** 归一化后的化学式，作为唯一键 */
  key: string
  formula: string
  name: string
  moles: number
  color: string
  phase: Phase
  /** 分子方程式中标注的聚集状态，用于 ↓ / ↑ */
  state?: 's' | 'g'
  origin: SpeciesOrigin
}

/** 实验台上已经取出来的物质 */
export interface BenchItemView {
  /** 合并键：相态 + 化学式，同一种物质同一种相态合并成一条 */
  key: string
  formula: string
  name: string
  color: string
  phase: Phase
  moles: number
  /** 取出的是水时记录毫升数，其它物质为 0 */
  volumeMl: number
  /** 单物种物质记下来源物种，放回时直接还原 */
  speciesId?: string
  /** 分子账本里的化学式键 */
  compoundKey: string
}

/**
 * 箱里可以取出的物质，按「化学式」聚合。
 * 溶液中的离子不在这里，可溶盐按化学计量折算成离子取出。
 */
export interface ExtractableView {
  /** 化学式归一化键，作为唯一标识 */
  key: string
  formula: string
  name: string
  color: string
  phase: Phase
  /** 这一行最多能取出多少（mol），受分子账本与离子存量双重限制 */
  maxMoles: number
  /** 水的计量单位按 mL 更直观 */
  unit: 'mmol' | 'mL'
  /** unit 为 mL 时的上限 */
  maxMl?: number
  /** 可溶盐的组成离子，用于在界面上说明“取走它等于取走什么” */
  ions?: { speciesId: string; count: number }[]
  /** 箱里没有独立物种、只存在于溶液中的物质 */
  dissolved: boolean
}

export interface LabSnapshot {
  contents: ContentView[]
  compounds: CompoundView[]
  /** 实验台上已经取出来的物质 */
  bench: BenchItemView[]
  /** 箱里此刻可以取出的物质（按化学式） */
  extractable: ExtractableView[]
  /** 当前容器形态 */
  vessel: VesselKind
  volumeMl: number
  maxVolumeMl: number
  temperatureC: number
  ph: number
  solutionColor: string
  turbidity: number
  turbidityColor: string
  /** 箱内气体总物质的量（mol） */
  gasMoles: number
  /** 箱内气体压强（kPa），玻璃立方体按理想气体估算 */
  pressureKPa: number
  activeReaction: ActiveReactionView | null
  lastReactionId: string | null
  log: LogEntry[]
  indicators: string[]
  /** 箱里实际存在的气体（含充入的与反应生成的），检验以此为准 */
  vesselGases: { speciesId: string; moles: number }[]
  /** 已逸出 / 生成过的气体账本，敞口烧杯用它记录逸出产物 */
  gases: { speciesId: string; moles: number }[]
  canAdd: Record<string, boolean>
  /** 已开启的装置操作 */
  operations: OperationKind[]
  /** 当前体系可以进行的装置操作，用于在界面上给出按钮 */
  availableOperations: OperationKind[]
}

export interface AddResult {
  ok: boolean
  message: string
}

export type EngineEvent =
  | { type: 'add'; reagentId: string; at: number }
  | { type: 'reaction-start'; reactionId: string; at: number }
  | { type: 'reaction-end'; reactionId: string; at: number }
  | { type: 'gas'; speciesId: string; moles: number; at: number }
  | { type: 'reset'; at: number }
