import { catalystFormula, compoundEquation } from './compounds'
import { REACTIONS } from './reactions'
import type { LabSnapshot, Phase } from './types'

export type LabelRole = 'reactant' | 'product'

export interface StageLabel {
  /** 归一化化学式，同一分组内唯一 */
  key: string
  formula: string
  name: string
  /** 物质在本体系中的外观颜色，用作标注上的小圆点 */
  color: string
  moles: number
  phase: Phase
  role: LabelRole
  /** 生成物标注上的 ↓ / ↑ */
  mark?: '↓' | '↑'
  /** 附加说明，例如催化剂 */
  tag?: string
}

export interface StageLabelGroups {
  reactants: StageLabel[]
  products: StageLabel[]
  hiddenReactants: number
  hiddenProducts: number
}

/** 每侧最多展示的标注数量，多余的折叠成一行文字 */
export const MAX_LABELS_PER_GROUP = 6

const MIN_MOLES = 1e-6

/** 数据里所有催化剂（例如 MnO₂），标注时挂一个“催化”小标签 */
const CATALYST_KEYS = new Set(
  REACTIONS.map((reaction) => catalystFormula(reaction)).filter(
    (key): key is string => Boolean(key),
  ),
)

export function formatMoles(moles: number): string {
  const mmol = moles * 1000
  if (mmol >= 10) return `${mmol.toFixed(0)} mmol`
  if (mmol >= 1) return `${mmol.toFixed(1)} mmol`
  return `${mmol.toFixed(2)} mmol`
}

function byMolesDesc(a: StageLabel, b: StageLabel): number {
  return b.moles - a.moles
}

function limit(labels: StageLabel[]): { shown: StageLabel[]; hidden: number } {
  const shown = labels.slice(0, MAX_LABELS_PER_GROUP)
  return { shown, hidden: Math.max(0, labels.length - shown.length) }
}

/**
 * 把当前体系映射成容器旁的两组标注。
 *
 * 标注按分子方程式的“化学式”维度展示（CuSO₄、NaOH、Cu(OH)₂、Na₂SO₄），
 * 而不是溶液中的自由离子。正在参与当前反应的反应物优先算作反应物，
 * 例如沉淀溶解时 Cu(OH)₂ 会从生成物一侧转到反应物一侧；
 * 物质的量归零或气体逸出后，标注自然消失。
 */
export function buildStageLabels(snapshot: LabSnapshot): StageLabelGroups {
  const active = snapshot.activeReaction?.reaction
  const equation = active ? compoundEquation(active) : null
  const activeReactants = new Set(equation?.left.map((term) => term.key) ?? [])
  const activeProducts = new Set(equation?.right.map((term) => term.key) ?? [])

  const reactants: StageLabel[] = []
  const products: StageLabel[] = []

  for (const compound of snapshot.compounds) {
    if (compound.moles <= MIN_MOLES) continue

    // 密闭的玻璃立方体里气体跑不出去，所以不给“↑”；
    // 只有敞口烧杯才用逸出符号。固体沉在球底，仍然标“↓”。
    const escaping = snapshot.vessel === 'beaker'
    const mark =
      compound.state === 's'
        ? '↓'
        : compound.state === 'g' && escaping
          ? '↑'
          : undefined
    const base = {
      key: compound.key,
      formula: compound.formula,
      name: compound.name,
      color: compound.color,
      moles: compound.moles,
      phase: compound.phase,
    }

    if (activeReactants.has(compound.key)) {
      reactants.push({
        ...base,
        role: 'reactant',
        tag: CATALYST_KEYS.has(compound.key) ? '催化' : undefined,
      })
      continue
    }

    if (activeProducts.has(compound.key) || compound.origin === 'product') {
      products.push({ ...base, role: 'product', mark })
      continue
    }

    reactants.push({
      ...base,
      role: 'reactant',
      tag: CATALYST_KEYS.has(compound.key) ? '催化' : undefined,
    })
  }

  reactants.sort(byMolesDesc)
  products.sort(byMolesDesc)

  const reactantPage = limit(reactants)
  const productPage = limit(products)

  return {
    reactants: reactantPage.shown,
    products: productPage.shown,
    hiddenReactants: reactantPage.hidden,
    hiddenProducts: productPage.hidden,
  }
}
