import type { OperationKind } from './types'

/**
 * 预设实验的教材主题分组，面板按这个顺序展示。
 * 顺序刻意按初 → 高中的认知路径排列：先燃烧与氧气，后酸碱盐与离子检验。
 */
export type PresetCategory =
  | '燃烧与氧气'
  | '气体制取'
  | '金属活动性'
  | '酸碱盐与离子检验'
  | '沉淀与颜色'
  | '高温反应'

export const PRESET_CATEGORIES: PresetCategory[] = [
  '燃烧与氧气',
  '气体制取',
  '金属活动性',
  '酸碱盐与离子检验',
  '沉淀与颜色',
  '高温反应',
]

export interface PresetStep {
  reagentId?: string
  /** 需要开启的装置操作 */
  operation?: OperationKind
  /**
   * 把箱里的物质取到实验台。key 是化学式（例如 O2）；
   * 不写 moles 就全部取出，写 ml 则按毫升取水。
   */
  extract?: { key?: string; moles?: number; ml?: number }
  /** 距离上一步的等待时间 */
  delayMs: number
}

export interface Preset {
  id: string
  name: string
  tagline: string
  description: string
  /** 教材主题分组，决定在预设面板里的位置 */
  category: PresetCategory
  steps: PresetStep[]
  /** 演示这个实验应该停在哪个宏观视图；不写则沿用当前视图 */
  view?: 'reaction' | 'operation'
}

export const PRESETS: Preset[] = [
  // ── 燃烧与氧气 ─────────────────────────────────────────────────
  {
    id: 'phosphorus-burn',
    name: '红磷燃烧',
    tagline: '点燃 · 4P + 5O₂ → 2P₂O₅',
    description: '玻璃立方体里充满氧气，红磷点燃后剧烈燃烧产生大量白烟，箱壁上附着白色固体。',
    category: '燃烧与氧气',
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
    description: '细铁丝在氧气中剧烈燃烧，火星四射，箱底留下黑色的四氧化三铁。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'fe_wire', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'sulfur-burn',
    name: '硫燃烧',
    tagline: '点燃 · S + O₂ → SO₂',
    description: '硫粉在氧气中燃烧，发出明亮的蓝紫色火焰，生成有刺激性气味的二氧化硫。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'sulfur', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'charcoal-burn',
    name: '木炭充分燃烧',
    tagline: '点燃 · C + O₂ → CO₂（氧气充足）',
    description:
      '玻璃立方体里先充入一整瓶氧气，木炭剧烈燃烧发出白光，生成的二氧化碳留在箱内，可用澄清石灰水检验。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'charcoal', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'charcoal-partial-burn',
    name: '木炭不充分燃烧',
    tagline: '点燃 · 2C + O₂ → 2CO（氧气不足）',
    description:
      '两份木炭只配少量氧气（O₂ : C = 1 : 2），燃烧不剧烈，生成有毒的一氧化碳；用点燃法检验只看到淡蓝色火焰、没有爆鸣声。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'charcoal', delayMs: 300 },
      { reagentId: 'charcoal', delayMs: 600 },
      { reagentId: 'o2_low', delayMs: 1300 },
      { operation: 'ignite', delayMs: 3000 },
    ],
  },
  {
    id: 'charcoal-co-reburn',
    name: '给 CO 补充氧气',
    tagline: '点燃 · 2CO + O₂ → 2CO₂',
    description:
      '不充分燃烧得到的一氧化碳再充入氧气、保持点燃，CO 继续燃烧生成二氧化碳——说明 CO 本身也是可燃物。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'charcoal', delayMs: 300 },
      { reagentId: 'charcoal', delayMs: 600 },
      { reagentId: 'o2_low', delayMs: 1300 },
      { operation: 'ignite', delayMs: 3000 },
      { reagentId: 'o2_low', delayMs: 6500 },
    ],
  },
  {
    id: 'charcoal-limewater',
    name: '检验木炭燃烧的产物',
    tagline: '加入石灰水 · CO₂ + Ca(OH)₂ → CaCO₃↓ + H₂O',
    description:
      '木炭在氧气中烧完以后，把澄清石灰水直接加进箱里——气体与石灰水反应，箱里立刻变浑浊，这就是检验二氧化碳的方法。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'charcoal', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
      { reagentId: 'caoh2', delayMs: 7000 },
      { reagentId: 'caoh2', delayMs: 3000 },
    ],
  },
  {
    id: 'hydrogen-burn',
    name: '氢气燃烧',
    tagline: '点燃 · 2H₂ + O₂ → 2H₂O',
    description: '氢气在氧气中燃烧，发出爆鸣声与淡蓝色火焰，箱壁上凝结出水雾。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'h2', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'co-burn',
    name: 'CO 燃烧',
    tagline: '点燃 · 2CO + O₂ → 2CO₂',
    description:
      '一氧化碳燃烧发出蓝色火焰，生成二氧化碳。CO 有毒，煤气泄漏时千万不能点火试漏。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'co', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'magnesium-burn',
    name: '镁条燃烧',
    tagline: '点燃 · 2Mg + O₂ → 2MgO',
    description: '镁条在氧气中剧烈燃烧，发出耀眼的白光，生成白色氧化镁。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'mg', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'magnesium-co2',
    name: '镁在 CO₂ 中燃烧',
    tagline: '点燃 · 2Mg + CO₂ → 2MgO + C',
    description:
      '镁条在二氧化碳里继续剧烈燃烧，生成白色氧化镁和黑色碳粒——说明 CO₂ 并非处处都能灭火。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'mg', delayMs: 300 },
      { reagentId: 'co2', delayMs: 1400 },
      { operation: 'ignite', delayMs: 3200 },
    ],
  },
  {
    id: 'copper-heat',
    name: '铜片加热',
    tagline: 'Δ 加热 · 2Cu + O₂ → 2CuO',
    description: '红色的铜片在氧气中受热，表面逐渐变黑，生成黑色的氧化铜。',
    category: '燃烧与氧气',
    view: 'reaction',
    steps: [
      { reagentId: 'cu', delayMs: 300 },
      { reagentId: 'o2', delayMs: 1400 },
      { operation: 'heat', delayMs: 3200 },
    ],
  },

  // ── 气体制取 ──────────────────────────────────────────────────
  {
    id: 'kmno4-oxygen',
    name: '高锰酸钾制氧',
    tagline: 'Δ 加热 · 2KMnO₄ → K₂MnO₄ + MnO₂ + O₂↑',
    description: '紫黑色的高锰酸钾受热分解，放出氧气，同时留下墨绿色的锰酸钾和黑色的二氧化锰。',
    category: '气体制取',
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
    description:
      '氯酸钾与二氧化锰混合加热，迅速放出大量氧气；不加二氧化锰时只是零星冒泡，分解得很慢。',
    category: '气体制取',
    view: 'reaction',
    steps: [
      { reagentId: 'kclo3', delayMs: 300 },
      { reagentId: 'mno2', delayMs: 1400 },
      { operation: 'heat', delayMs: 3000 },
    ],
  },
  {
    id: 'oxygen',
    name: '过氧化氢制氧',
    tagline: 'MnO₂ · 2H₂O₂ → 2H₂O + O₂↑',
    description: '二氧化锰催化过氧化氢分解，产生大量氧气气泡，而催化剂本身不消耗。',
    category: '气体制取',
    view: 'reaction',
    steps: [
      { reagentId: 'h2o2', delayMs: 300 },
      { reagentId: 'mno2', delayMs: 1500 },
    ],
  },
  {
    id: 'oxygen-collect',
    name: '制取氧气并收集',
    tagline: '取出 · 2H₂O₂ → 2H₂O + O₂↑ → 实验台',
    description:
      '过氧化氢在二氧化锰催化下分解放出氧气，把生成的氧气取出来放到实验台——气体不再只能待在箱里，可以单独检验或留作备用。',
    category: '气体制取',
    view: 'reaction',
    steps: [
      { reagentId: 'h2o2', delayMs: 300 },
      { reagentId: 'mno2', delayMs: 1500 },
      { extract: { key: 'O2' }, delayMs: 7200 },
    ],
  },
  {
    id: 'co2-prep',
    name: '制取二氧化碳',
    tagline: 'CaCO₃ + 2HCl → CO₂↑',
    description:
      '石灰石与稀盐酸反应，产生大量气泡，生成的二氧化碳留在箱内，气压上升，可用澄清石灰水检验。',
    category: '气体制取',
    view: 'reaction',
    steps: [
      { reagentId: 'caco3', delayMs: 300 },
      { reagentId: 'hcl', delayMs: 2200 },
    ],
  },
  {
    id: 'h2-prep',
    name: '制取氢气',
    tagline: 'Zn + H₂SO₄ → H₂↑',
    description: '锌粒与稀硫酸反应产生氢气，负极风格验纯后点燃，可见淡蓝色火焰与爆鸣声。',
    category: '气体制取',
    view: 'reaction',
    steps: [
      { reagentId: 'zn', delayMs: 300 },
      { reagentId: 'h2so4', delayMs: 2200 },
    ],
  },
  {
    id: 'electrolysis',
    name: '电解水',
    tagline: '通电 · 2H₂O → 2H₂↑ + O₂↑',
    description: '水中加入少量稀硫酸增强导电性，接通直流电源后两电极产生气泡，负极气体约为正极的两倍。',
    category: '气体制取',
    steps: [
      { reagentId: 'water', delayMs: 300 },
      { reagentId: 'h2so4', delayMs: 900 },
      { operation: 'electrolysis', delayMs: 1800 },
    ],
  },

  // ── 金属活动性 ────────────────────────────────────────────────
  {
    id: 'iron-displacement',
    name: '铁钉置换',
    tagline: 'Fe + Cu²⁺',
    description: '铁钉把铜从硫酸铜溶液中置换出来，蓝色逐渐褪去，表面析出红色的铜。',
    category: '金属活动性',
    steps: [
      { reagentId: 'cuso4', delayMs: 300 },
      { reagentId: 'fe', delayMs: 2000 },
    ],
  },
  {
    id: 'zn-cu',
    name: '锌置换铜',
    tagline: 'Zn + Cu²⁺',
    description: '锌粒把铜从硫酸铜溶液中置换出来，蓝色逐渐褪去，表面析出红色的铜——锌比铜活泼。',
    category: '金属活动性',
    steps: [
      { reagentId: 'cuso4', delayMs: 300 },
      { reagentId: 'zn', delayMs: 2000 },
    ],
  },

  // ── 酸碱盐与离子检验 ──────────────────────────────────────────
  {
    id: 'acid-base-indicator',
    name: '酸碱指示',
    tagline: '酚酞 + NaOH + HCl',
    description: '酚酞在碱性溶液中变粉红，加入盐酸中和后重新褪为无色。',
    category: '酸碱盐与离子检验',
    steps: [
      { reagentId: 'naoh', delayMs: 300 },
      { reagentId: 'phenolphthalein', delayMs: 1200 },
      { reagentId: 'hcl', delayMs: 3000 },
    ],
  },
  {
    id: 'ag-cl',
    name: '氯离子检验',
    tagline: 'Ag⁺ + Cl⁻',
    description: '硝酸银与氯化钠生成白色沉淀氯化银，用于检验溶液中的氯离子。',
    category: '酸碱盐与离子检验',
    steps: [
      { reagentId: 'nacl', delayMs: 300 },
      { reagentId: 'agno3', delayMs: 2200 },
    ],
  },
  {
    id: 'ba-so4',
    name: '硫酸根检验',
    tagline: 'Ba²⁺ + SO₄²⁻',
    description: '氯化钡与硫酸钠生成既不溶于水也不溶于酸的白色沉淀，用于检验硫酸根离子。',
    category: '酸碱盐与离子检验',
    steps: [
      { reagentId: 'na2so4', delayMs: 300 },
      { reagentId: 'bacl2', delayMs: 2200 },
    ],
  },
  {
    id: 'co3-h',
    name: '碳酸盐检验',
    tagline: 'CO₃²⁻ + 2H⁺ → CO₂↑',
    description: '碳酸钠与稀盐酸反应，剧烈冒出气泡，放出使澄清石灰水变浑浊的二氧化碳。',
    category: '酸碱盐与离子检验',
    view: 'reaction',
    steps: [
      { reagentId: 'na2co3', delayMs: 300 },
      { reagentId: 'hcl', delayMs: 2200 },
    ],
  },
  {
    id: 'cuo-h',
    name: '氧化铜与酸',
    tagline: 'CuO + 2H⁺',
    description: '黑色氧化铜与稀盐酸反应逐渐溶解，溶液变成蓝色——酸能溶解金属氧化物，这正是酸除铁锈的原理。',
    category: '酸碱盐与离子检验',
    steps: [
      { reagentId: 'cuo', delayMs: 300 },
      { reagentId: 'hcl', delayMs: 2200 },
    ],
  },
  {
    id: 'fe-fe3',
    name: '铁三角转化',
    tagline: 'Fe + 2Fe³⁺',
    description: '铁钉加入氯化铁溶液，把 Fe³⁺ 还原成 Fe²⁺，黄色溶液逐渐变浅绿——「铁三角」转化的一角。',
    category: '酸碱盐与离子检验',
    steps: [
      { reagentId: 'fecl3', delayMs: 300 },
      { reagentId: 'fe', delayMs: 2200 },
    ],
  },
  {
    id: 'cuoh2-dissolve',
    name: '沉淀溶解于酸',
    tagline: 'Cu(OH)₂ + 2H⁺',
    description: '先制得蓝色氢氧化铜沉淀，再加入稀盐酸，沉淀溶解、溶液重新变蓝——酸碱中和能溶解不溶性碱。',
    category: '酸碱盐与离子检验',
    steps: [
      { reagentId: 'cuso4', delayMs: 300 },
      { reagentId: 'naoh', delayMs: 2200 },
      { reagentId: 'hcl', delayMs: 4200 },
    ],
  },

  // ── 沉淀与颜色 ────────────────────────────────────────────────
  {
    id: 'blue-precipitate',
    name: '蓝色沉淀',
    tagline: 'Cu²⁺ + 2OH⁻',
    description: '硫酸铜与氢氧化钠生成蓝色的氢氧化铜沉淀，随后沉淀缓缓沉降。',
    category: '沉淀与颜色',
    steps: [
      { reagentId: 'cuso4', delayMs: 300 },
      { reagentId: 'naoh', delayMs: 2200 },
    ],
  },
  {
    id: 'fe3-oh',
    name: '红褐色沉淀',
    tagline: 'Fe³⁺ + 3OH⁻',
    description: '氯化铁与氢氧化钠生成红褐色的氢氧化铁沉淀，缓缓沉降。',
    category: '沉淀与颜色',
    steps: [
      { reagentId: 'fecl3', delayMs: 300 },
      { reagentId: 'naoh', delayMs: 2200 },
    ],
  },
  {
    id: 'blood-red',
    name: '血红色检验',
    tagline: 'Fe³⁺ + 3SCN⁻',
    description: '硫氰化钾检验铁离子，溶液迅速变为血红色。',
    category: '沉淀与颜色',
    steps: [
      { reagentId: 'fecl3', delayMs: 300 },
      { reagentId: 'kscn', delayMs: 1600 },
    ],
  },
  {
    id: 'precipitate-heat',
    name: '沉淀受热分解',
    tagline: 'Δ 加热 · Cu(OH)₂ → CuO + H₂O',
    description: '先制得氢氧化铜沉淀，再用酒精灯加热，蓝色沉淀变成黑色的氧化铜。',
    category: '沉淀与颜色',
    steps: [
      { reagentId: 'cuso4', delayMs: 300 },
      { reagentId: 'naoh', delayMs: 2200 },
      { operation: 'heat', delayMs: 5600 },
    ],
  },

  // ── 高温反应 ──────────────────────────────────────────────────
  {
    id: 'caco3-decompose',
    name: '石灰石高温分解',
    tagline: '高温 · CaCO₃ → CaO + CO₂↑',
    description: '碳酸钙在高温下分解，生成白色的生石灰并放出二氧化碳——工业制生石灰的原理。',
    category: '高温反应',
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
    category: '高温反应',
    view: 'reaction',
    steps: [
      { reagentId: 'charcoal', delayMs: 300 },
      { reagentId: 'cuo', delayMs: 1300 },
      { operation: 'highHeat', delayMs: 3200 },
    ],
  },
]

export const PRESETS_BY_ID: Record<string, Preset> = Object.fromEntries(
  PRESETS.map((preset) => [preset.id, preset]),
)
