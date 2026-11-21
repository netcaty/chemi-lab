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
  {
    id: 'oxygen',
    name: '氧气生成',
    tagline: 'H₂O₂ --MnO₂-->',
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
    id: 'precipitate-heat',
    name: '沉淀受热分解',
    tagline: 'Cu(OH)₂ --△--> CuO',
    description: '先制得氢氧化铜沉淀，再垫石棉网用酒精灯加热，蓝色沉淀变成黑色的氧化铜。',
    steps: [
      { reagentId: 'cuso4', delayMs: 300 },
      { reagentId: 'naoh', delayMs: 2200 },
      { operation: 'heat', delayMs: 5600 },
    ],
  },
  {
    id: 'electrolysis',
    name: '电解水',
    tagline: '2H₂O --通电--> 2H₂↑ + O₂↑',
    description: '水中加入少量稀硫酸增强导电性，接通直流电源后两电极产生气泡，负极气体约为正极的两倍。',
    steps: [
      { reagentId: 'water', delayMs: 300 },
      { reagentId: 'h2so4', delayMs: 900 },
      { operation: 'electrolysis', delayMs: 1800 },
    ],
  },
  {
    id: 'phosphorus-burn',
    name: '红磷燃烧',
    tagline: '4P + 5O₂ --点燃--> 2P₂O₅',
    description: '球形瓶里充满氧气，红磷点燃后剧烈燃烧产生大量白烟，瓶壁上附着白色固体。',
    view: 'reaction',
    steps: [
      { reagentId: 'phosphorus', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'hydrogen-burn',
    name: '氢气燃烧',
    tagline: '2H₂ + O₂ --点燃--> 2H₂O',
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
    tagline: '2Mg + CO₂ --点燃--> 2MgO + C',
    description: '镁条在二氧化碳里继续剧烈燃烧，生成白色氧化镁和黑色碳粒——说明 CO₂ 并非处处都能灭火。',
    view: 'reaction',
    steps: [
      { reagentId: 'mg', delayMs: 300 },
      { reagentId: 'co2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
]

export const PRESETS_BY_ID: Record<string, Preset> = Object.fromEntries(
  PRESETS.map((preset) => [preset.id, preset]),
)
