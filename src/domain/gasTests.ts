import { SPECIES_BY_ID } from './species'

export type GasTestId = 'splint' | 'limewater' | 'ignite'
/** 只需要“伸进去看一眼”的检验；石灰水要往箱里加试剂，不在其列 */
export type ProbeTestId = 'splint' | 'ignite'
/** milky 保留给"变浑浊"这类视觉，但石灰水现在由箱里的反应给出结果，探针不再返回它 */
export type GasTestEffect = 'glow' | 'dim' | 'milky' | 'flame' | 'none'

export interface GasTestOption {
  id: GasTestId
  name: string
  description: string
  /**
   * probe：拿工具探一下，只观察现象，不改变体系；
   * reagent：把试剂加进容器，让反应自己发生——结论由箱里的变化给出。
   */
  kind: 'probe' | 'reagent'
  /** reagent 类检验要加入的试剂 */
  reagentId?: string
  targetGasId?: string
}

export interface GasSample {
  speciesId: string
  moles: number
}

export interface GasTestResult {
  success: boolean
  gasId: string | null
  gasName: string | null
  gasFormula: string | null
  title: string
  detail: string
  effect: GasTestEffect
}

export const GAS_TESTS: GasTestOption[] = [
  {
    id: 'splint',
    name: '带火星木条',
    description: '伸入箱内，观察木条是否复燃',
    kind: 'probe',
    targetGasId: 'o2',
  },
  {
    id: 'limewater',
    name: '澄清石灰水',
    description: '加入 10 mL，观察是否变浑浊',
    kind: 'reagent',
    reagentId: 'caoh2',
    targetGasId: 'co2',
  },
  {
    id: 'ignite',
    name: '点燃',
    description: '在瓶口点燃，观察火焰与声音',
    kind: 'probe',
  },
]

/** 木条能复燃所需的最低氧气量：约等于一整瓶氧气（40 mmol）的十分之一 */
export const O2_RELIGHT_MOLES = 0.004
const EPS = 1e-6

const FAILURE_DETAIL: Record<ProbeTestId, string> = {
  splint: '带火星的木条没有复燃，说明箱里没有足够的氧气。',
  ignite: '气体没有被点燃，也没有出现特征火焰。',
}

function molesOf(gases: GasSample[], speciesId: string): number {
  return gases.find((gas) => gas.speciesId === speciesId)?.moles ?? 0
}

/**
 * 探针类检验：只看箱里实际存在的气体，不读“生成过什么”的历史账本。
 * 充进去的氧气、燃烧剩下的氧气、反应生成的二氧化碳，在这里一视同仁。
 */
export function runGasTest(testId: ProbeTestId, gases: GasSample[]): GasTestResult {
  if (gases.length === 0) {
    return {
      success: false,
      gasId: null,
      gasName: null,
      gasFormula: null,
      title: '箱里没有气体',
      detail: '先在箱里生成气体，或充入气体试剂，再来检验。',
      effect: 'none',
    }
  }

  if (testId === 'splint') {
    const oxygen = molesOf(gases, 'o2')
    const species = SPECIES_BY_ID.o2
    if (oxygen >= O2_RELIGHT_MOLES) {
      return {
        success: true,
        gasId: species.id,
        gasName: species.name,
        gasFormula: species.formula,
        title: '木条复燃了',
        detail: '带火星的木条重新燃烧起来，说明箱里有较充足的氧气（O₂）。',
        effect: 'glow',
      }
    }
    if (oxygen > EPS) {
      return {
        success: false,
        gasId: species.id,
        gasName: species.name,
        gasFormula: species.formula,
        title: '火星亮了一下，没有复燃',
        detail: `箱里只剩约 ${(oxygen * 1000).toFixed(1)} mmol 氧气，浓度太低，木条复燃不起来。`,
        effect: 'dim',
      }
    }
    return {
      success: false,
      gasId: null,
      gasName: null,
      gasFormula: null,
      title: '现象不符',
      detail: FAILURE_DETAIL.splint,
      effect: 'none',
    }
  }

  // 点燃：氢气爆鸣，一氧化碳只安静地烧出淡蓝色火焰
  const hydrogen = molesOf(gases, 'h2')
  if (hydrogen > EPS) {
    const species = SPECIES_BY_ID.h2
    return {
      success: true,
      gasId: species.id,
      gasName: species.name,
      gasFormula: species.formula,
      title: '淡蓝色火焰 + 爆鸣声',
      detail: '点燃时产生淡蓝色火焰并发出爆鸣声，说明箱里是氢气（H₂）。实验前应先验纯。',
      effect: 'flame',
    }
  }

  const monoxide = molesOf(gases, 'co')
  if (monoxide > EPS) {
    const species = SPECIES_BY_ID.co
    return {
      success: true,
      gasId: species.id,
      gasName: species.name,
      gasFormula: species.formula,
      title: '淡蓝色火焰',
      detail:
        '气体安静地燃烧，发出淡蓝色火焰、没有爆鸣声，说明箱里是一氧化碳（CO）。CO 无色无味但有毒，检验时要保持通风。',
      effect: 'flame',
    }
  }

  return {
    success: false,
    gasId: null,
    gasName: null,
    gasFormula: null,
    title: '现象不符',
    detail: `${FAILURE_DETAIL.ignite}换一种检验方法试试。`,
    effect: 'none',
  }
}
