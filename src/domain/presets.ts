import type { OperationKind } from './types'

export interface PresetStep {
  reagentId?: string
  /** 需要开启的装置操作 */
  operation?: OperationKind
  /** 距离上一步的等待时间 */
  delayMs: number
}

export interface Preset {
  id: string
  name: string
  tagline: string
  description: string
  steps: PresetStep[]
  /** 演示这个实验应该停在哪个宏观视图；不写则沿用当前视图 */
  view?: 'reaction' | 'operation'
}

export const PRESETS: Preset[] = [
  // ── 点燃：燃烧类实验，现象最抢眼 ───────────────────────────────
  {
    id: 'phosphorus-burn',
    name: '红磷燃烧',
    tagline: '点燃 · 4P + 5O₂ → 2P₂O₅',
    description: '球形瓶里充满氧气，红磷点燃后剧烈燃烧产生大量白烟，瓶壁上附着白色固体。',
    view: 'reaction',
    steps: [
      { reagentId: 'phosphorus', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'iron-burn',
    name: '铁丝燃烧',
    tagline: '点燃 · 3Fe + 2O₂ → Fe₃O₄',
    description: '细铁丝在氧气中剧烈燃烧，火星四射，瓶底留下黑色的四氧化三铁。',
    view: 'reaction',
    steps: [
      { reagentId: 'fe_wire', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'hydrogen-burn',
    name: '氢气燃烧',
    tagline: '点燃 · 2H₂ + O₂ → 2H₂O',
    description: '氢气在氧气中燃烧，发出爆鸣声与淡蓝色火焰，瓶壁上凝结出水雾。',
    view: 'reaction',
    steps: [
      { reagentId: 'h2', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'magnesium-co2',
    name: '镁在 CO₂ 中燃烧',
    tagline: '点燃 · 2Mg + CO₂ → 2MgO + C',
    description: '镁条在二氧化碳里继续剧烈燃烧，生成白色氧化镁和黑色碳粒——说明 CO₂ 并非处处都能灭火。',
    view: 'reaction',
    steps: [
      { reagentId: 'mg', delayMs: 300 },
      { reagentId: 'co2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },

  // ── 加热：酒精灯能做的实验 ─────────────────────────────────────
  {
    id: 'copper-heat',
    name: '铜片加热',
    tagline: 'Δ 加热 · 2Cu + O₂ → 2CuO',
    description: '红色的铜片在氧气中受热，表面逐渐变黑，生成黑色的氧化铜。',
    view: 'reaction',
    steps: [
      { reagentId: 'cu', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'heat', delayMs: 3200 },
    ],
  },
  {
    id: 'kmno4-oxygen',
    name: '高锰酸钾制氧',
    tagline: 'Δ 加热 · 2KMnO₄ → K₂MnO₄ + MnO₂ + O₂↑',
    description: '紫黑色的高锰酸钾受热分解，放出氧气，同时留下墨绿色的锰酸钾和黑色的二氧化锰。',
    view: 'reaction',
    steps: [
      { reagentId: 'kmno4', delayMs: 300 },
      { operation: 'heat', delayMs: 2400 },
    ],
  },
  {
    id: 'kclo3-oxygen',
    name: '氯酸钾制氧',
    tagline: 'Δ 加热 + MnO₂ · 2KClO₃ → 2KCl + 3O₂↑',
    description: '氯酸钾与二氧化锰混合加热，迅速放出大量氧气；不加二氧化锰时只是零星冒泡，分解得很慢。',
    view: 'reaction',
    steps: [
      { reagentId: 'kclo3', delayMs: 300 },
      { reagentId: 'mno2', delayMs: 1400 },
      { operation: 'heat', delayMs: 3000 },
    ],
  },
  {
    id: 'precipitate-heat',
    name: '沉淀受热分解',
    tagline: 'Δ 加热 · Cu(OH)₂ → CuO + H₂O',
    description: '先制得氢氧化铜沉淀，再用酒精灯加热，蓝色沉淀变成黑色的氧化铜。',
    steps: [
      { reagentId: 'cuso4', delayMs: 300 },
      { reagentId: 'naoh', delayMs: 2200 },
      { operation: 'heat', delayMs: 5600 },
    ],
  },

  // ── 高温：酒精喷灯才够温度 ─────────────────────────────────────
  {
    id: 'caco3-decompose',
    name: '石灰石高温分解',
    tagline: '高温 · CaCO₃ → CaO + CO₂↑',
    description: '碳酸钙在高温下分解，生成白色的生石灰并放出二氧化碳——工业制生石灰的原理。',
    view: 'reaction',
    steps: [
      { reagentId: 'caco3', delayMs: 300 },
      { operation: 'highHeat', delayMs: 2200 },
    ],
  },
  {
    id: 'carbon-reduce-cuo',
    name: '木炭还原氧化铜',
    tagline: '高温 · C + 2CuO → 2Cu + CO₂↑',
    description: '木炭粉与氧化铜混合高温灼烧，黑色粉末变成红色，同时放出使石灰水变浑浊的二氧化碳。',
    view: 'reaction',
    steps: [
      { reagentId: 'charcoal', delayMs: 300 },
      { reagentId: 'cuo', delayMs: 1300 },
      { operation: 'highHeat', delayMs: 3200 },
    ],
  },

  // ── 通电 ──────────────────────────────────────────────────────
  {
    id: 'electrolysis',
    name: '电解水',
    tagline: '通电 · 2H₂O → 2H₂↑ + O₂↑',
    description: '水中加入少量稀硫酸增强导电性，接通直流电源后两电极产生气泡，负极气体约为正极的两倍。',
    steps: [
      { reagentId: 'water', delayMs: 300 },
      { reagentId: 'h2so4', delayMs: 900 },
      { operation: 'electrolysis', delayMs: 1800 },
    ],
  },

  // ── 溶液：不需要外部条件 ───────────────────────────────────────
  {
    id: 'blue-precipitate',
    name: '蓝色沉淀',
    tagline: 'Cu²⁺ + 2OH⁻',
    description: '硫酸铜与氢氧化钠生成蓝色的氢氧化铜沉淀，随后沉淀缓缓沉降。',
    steps: [
      { reagentId: 'cuso4', delayMs: 300 },
      { reagentId: 'naoh', delayMs: 2200 },
    ],
  },
  {
    id: 'golden-rain',
    name: '黄金雨',
    tagline: 'Pb²⁺ + 2I⁻',
    description: '硝酸铅与碘化钾生成金黄色碘化铅沉淀，像一场缓慢落下的金色小雨。',
    steps: [
      { reagentId: 'pbno32', delayMs: 300 },
      { reagentId: 'ki', delayMs: 2200 },
    ],
  },
  {
    id: 'iron-displacement',
    name: '铁钉置换',
    tagline: 'Fe + Cu²⁺',
    description: '铁钉把铜从硫酸铜溶液中置换出来，蓝色逐渐褪去，表面析出红色的铜。',
    steps: [
      { reagentId: 'cuso4', delayMs: 300 },
      { reagentId: 'fe', delayMs: 2000 },
    ],
  },
  {
    id: 'oxygen',
    name: '氧气生成',
    tagline: 'MnO₂ · 2H₂O₂ → 2H₂O + O₂↑',
    description: '二氧化锰催化过氧化氢分解，产生大量氧气气泡，而催化剂本身不消耗。',
    steps: [
      { reagentId: 'h2o2', delayMs: 300 },
      { reagentId: 'mno2', delayMs: 1500 },
    ],
  },
  {
    id: 'blood-red',
    name: '血红色检验',
    tagline: 'Fe³⁺ + 3SCN⁻',
    description: '硫氰化钾检验铁离子，溶液迅速变为血红色。',
    steps: [
      { reagentId: 'fecl3', delayMs: 300 },
      { reagentId: 'kscn', delayMs: 1600 },
    ],
  },
  {
    id: 'acid-base-indicator',
    name: '酸碱指示',
    tagline: '酚酞 + NaOH + HCl',
    description: '酚酞在碱性溶液中变粉红，加入盐酸中和后重新褪为无色。',
    steps: [
      { reagentId: 'naoh', delayMs: 300 },
      { reagentId: 'phenolphthalein', delayMs: 1200 },
      { reagentId: 'hcl', delayMs: 3000 },
    ],
  },
]

export const PRESETS_BY_ID: Record<string, Preset> = Object.fromEntries(
  PRESETS.map((preset) => [preset.id, preset]),
)
