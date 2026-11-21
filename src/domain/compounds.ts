import { SPECIES } from './species'
import type { EquationPart, Phase, Reaction, Reagent } from './types'

/**
 * 分子层面的物质账本工具。
 *
 * 溶液里真实存在的是自由离子，但教学上容器旁更适合按分子方程式展示
 * “CuSO₄ + 2NaOH = Cu(OH)₂↓ + Na₂SO₄”。这里不改变引擎的离子模型，
 * 只为标注维护一份按化学式记账的副本。
 */

export interface CompoundInfo {
  name: string
  color: string
  phase: Phase
}

export interface CompoundTerm {
  key: string
  formula: string
  coeff: number
  state?: 's' | 'g'
}

export interface CompoundEquation {
  left: CompoundTerm[]
  right: CompoundTerm[]
}

/** 化学式里不写空格，统一成同一个键 */
export function normalizeFormula(formula: string): string {
  return formula.replace(/\s+/g, '')
}

const SPECIES_BY_FORMULA = new Map(
  SPECIES.map((species) => [normalizeFormula(species.formula), species]),
)

/** 没有对应物种的分子（主要是旁观盐）在这里补上中文名与外观颜色 */
const COMPOUND_INFO: Record<string, CompoundInfo> = {
  CuSO4: { name: '硫酸铜', color: '#2E7BD6', phase: 'aq' },
  FeCl3: { name: '氯化铁', color: '#C98A2E', phase: 'aq' },
  FeCl2: { name: '氯化亚铁', color: '#6FAE8A', phase: 'aq' },
  FeSO4: { name: '硫酸亚铁', color: '#8FC4A6', phase: 'aq' },
  MgSO4: { name: '硫酸镁', color: '#C9D6D8', phase: 'aq' },
  AgNO3: { name: '硝酸银', color: '#C9D6D8', phase: 'aq' },
  'Pb(NO3)2': { name: '硝酸铅', color: '#C9D6D8', phase: 'aq' },
  NaCl: { name: '氯化钠', color: '#C9D6D8', phase: 'aq' },
  BaCl2: { name: '氯化钡', color: '#C9D6D8', phase: 'aq' },
  Na2SO4: { name: '硫酸钠', color: '#C6D3D6', phase: 'aq' },
  Na2CO3: { name: '碳酸钠', color: '#C9D6D8', phase: 'aq' },
  NaHCO3: { name: '碳酸氢钠', color: '#C9D6D8', phase: 'aq' },
  NaNO3: { name: '硝酸钠', color: '#C9D6D8', phase: 'aq' },
  KNO3: { name: '硝酸钾', color: '#C9D6D8', phase: 'aq' },
  KCl: { name: '氯化钾', color: '#C9D6D8', phase: 'aq' },
  KI: { name: '碘化钾', color: '#C9D6D8', phase: 'aq' },
  KSCN: { name: '硫氰化钾', color: '#C9D6D8', phase: 'aq' },
  HCl: { name: '盐酸', color: '#C9D6D8', phase: 'aq' },
  H2SO4: { name: '硫酸', color: '#C9D6D8', phase: 'aq' },
  CH3COOH: { name: '醋酸', color: '#8B9A8A', phase: 'aq' },
  CH3COONa: { name: '醋酸钠', color: '#C9D6D8', phase: 'aq' },
  NaOH: { name: '氢氧化钠', color: '#C9D6D8', phase: 'aq' },
  'Ca(OH)2': { name: '氢氧化钙', color: '#C9D6D8', phase: 'aq' },
  'NH3·H2O': { name: '氨水', color: '#7FA39A', phase: 'aq' },
  NH4Cl: { name: '氯化铵', color: '#C9D6D8', phase: 'aq' },
  ZnCl2: { name: '氯化锌', color: '#C9D6D8', phase: 'aq' },
  MgCl2: { name: '氯化镁', color: '#C9D6D8', phase: 'aq' },
  CaCl2: { name: '氯化钙', color: '#C9D6D8', phase: 'aq' },
  CuCl2: { name: '氯化铜', color: '#4C9BB8', phase: 'aq' },
}

export function compoundInfo(formula: string): CompoundInfo {
  const key = normalizeFormula(formula)
  const species = SPECIES_BY_FORMULA.get(key)
  if (species) {
    return { name: species.name, color: species.color, phase: species.phase }
  }
  const known = COMPOUND_INFO[key]
  if (known) return known
  return { name: formula, color: '#C9D6D8', phase: 'aq' }
}

/**
 * 一份试剂对应的“分子式摩尔数”：
 * 化学式中各离子最小的物质的量就是该化合物的物质的量。
 */
export function reagentCompoundMoles(reagent: Reagent): number {
  if (reagent.composition.length === 0) return 0
  return Math.min(...reagent.composition.map((entry) => entry.moles))
}

function toTerm(part: EquationPart): CompoundTerm {
  return {
    key: normalizeFormula(part.formula),
    formula: part.formula,
    coeff: part.coeff,
    state: part.state,
  }
}

const TERM_CACHE = new Map<string, CompoundEquation>()

/** 分子方程式拆成可记账的反应物 / 生成物条目 */
export function compoundEquation(reaction: Reaction): CompoundEquation {
  const cached = TERM_CACHE.get(reaction.id)
  if (cached) return cached
  const equation: CompoundEquation = {
    left: reaction.display.molecular.left.map(toTerm),
    right: reaction.display.molecular.right.map(toTerm),
  }
  TERM_CACHE.set(reaction.id, equation)
  return equation
}

/** 反应式中作为条件写在箭头上的催化剂化学式（例如 MnO₂） */
export function catalystFormula(reaction: Reaction): string | null {
  if (!reaction.catalyst) return null
  const species = SPECIES.find((entry) => entry.id === reaction.catalyst)
  return species ? normalizeFormula(species.formula) : null
}
