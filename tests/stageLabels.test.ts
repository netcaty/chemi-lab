import { describe, expect, it } from 'vitest'
import { LabEngine } from '../src/domain/engine'
import { buildStageLabels, formatMoles, type StageLabel } from '../src/domain/stageLabels'
import type { LabSnapshot } from '../src/domain/types'

function run(engine: LabEngine, seconds: number, dt = 0.05) {
  const steps = Math.ceil(seconds / dt)
  for (let i = 0; i < steps; i += 1) {
    engine.tick(dt)
  }
}

function formulas(labels: StageLabel[]): string[] {
  return labels.map((label) => label.formula)
}

function labelsOf(snapshot: LabSnapshot) {
  return buildStageLabels(snapshot)
}

describe('容器旁的反应物 / 生成物标注（分子维度）', () => {
  it('加入试剂后按化学式标注，而不是按离子标注', () => {
    const engine = new LabEngine()
    engine.addReagent('cuso4')

    const groups = labelsOf(engine.getSnapshot())
    expect(formulas(groups.reactants)).toEqual(['CuSO4'])
    expect(groups.products).toHaveLength(0)
    expect(groups.reactants[0].moles).toBeCloseTo(0.005, 6)
    expect(groups.reactants[0].role).toBe('reactant')
  })

  it('水与指示剂不进入标注', () => {
    const engine = new LabEngine()
    engine.addReagent('water')
    engine.addReagent('phenolphthalein')

    const groups = labelsOf(engine.getSnapshot())
    expect(groups.reactants).toHaveLength(0)
    expect(groups.products).toHaveLength(0)
  })

  it('沉淀反应按分子方程式给出反应物与生成物', () => {
    const engine = new LabEngine()
    engine.addReagent('cuso4')
    run(engine, 0.2)
    engine.addReagent('naoh')
    run(engine, 8)

    const groups = labelsOf(engine.getSnapshot())
    // CuSO₄ 与 NaOH 恰好完全反应，反应物一侧清空
    expect(groups.reactants).toHaveLength(0)
    expect(formulas(groups.products).sort()).toEqual(['Cu(OH)2', 'Na2SO4'])

    const precipitate = groups.products.find((label) => label.formula === 'Cu(OH)2')
    expect(precipitate?.mark).toBe('↓')
    expect(precipitate?.moles).toBeCloseTo(0.005, 6)
  })

  it('试剂过量时剩余的分子留在反应物一侧', () => {
    const engine = new LabEngine()
    engine.addReagent('naoh')
    engine.addReagent('naoh')
    run(engine, 0.2)
    engine.addReagent('cuso4')
    run(engine, 8)

    const groups = labelsOf(engine.getSnapshot())
    const naoh = groups.reactants.find((label) => label.formula === 'NaOH')
    expect(naoh?.moles).toBeCloseTo(0.01, 6)
    expect(naoh?.moles).toBeLessThan(0.02)
  })

  it('沉淀被消耗时转到反应物一侧，完全溶解后标注消失', () => {
    const engine = new LabEngine()
    engine.addReagent('cuso4')
    engine.addReagent('naoh')
    run(engine, 8)

    engine.addReagent('hcl')
    run(engine, 0.5)

    const dissolving = labelsOf(engine.getSnapshot())
    expect(formulas(dissolving.reactants)).toContain('Cu(OH)2')
    expect(formulas(dissolving.reactants)).toContain('HCl')
    expect(formulas(dissolving.products)).not.toContain('Cu(OH)2')

    run(engine, 8)
    const dissolved = labelsOf(engine.getSnapshot())
    expect(formulas(dissolved.reactants)).not.toContain('Cu(OH)2')
    expect(formulas(dissolved.products)).toContain('CuCl2')
  })

  it('敞口烧杯里气体生成时标注，逸出后标注收回', () => {
    const engine = new LabEngine()
    engine.setVessel('beaker')
    engine.addReagent('na2co3')
    run(engine, 0.2)
    engine.addReagent('hcl')
    run(engine, 0.6)

    const producing = labelsOf(engine.getSnapshot())
    const co2 = producing.products.find((label) => label.formula === 'CO2')
    expect(co2).toBeDefined()
    expect(co2?.mark).toBe('↑')

    run(engine, 8)
    const settled = labelsOf(engine.getSnapshot())
    expect(formulas(settled.products)).not.toContain('CO2')
    expect(formulas(settled.products)).toContain('NaCl')
  })

  it('密封玻璃立方体里气体留在箱内，反应结束后继续标注', () => {
    const engine = new LabEngine()
    expect(engine.state.vessel).toBe('cube')
    engine.addReagent('na2co3')
    run(engine, 0.2)
    engine.addReagent('hcl')
    run(engine, 8)

    const settled = labelsOf(engine.getSnapshot())
    expect(formulas(settled.products)).toContain('CO2')
    expect(engine.getSnapshot().pressureKPa).toBeLessThan(101)
    // 密封箱里的气体跑不出去，不该标“↑”
    const co2 = settled.products.find((label) => label.formula === 'CO2')
    expect(co2?.mark).toBeUndefined()
  })

  it('催化剂按分子标注并打上催化标签，物质的量不变', () => {
    const engine = new LabEngine()
    engine.addReagent('h2o2')
    engine.addReagent('mno2')
    run(engine, 8)

    const groups = labelsOf(engine.getSnapshot())
    const catalyst = groups.reactants.find((label) => label.formula === 'MnO2')
    expect(catalyst?.tag).toBe('催化')
    expect(catalyst?.moles).toBeCloseTo(0.005, 6)
    expect(formulas(groups.reactants)).not.toContain('H2O2')
  })

  it('重置后不残留任何标注', () => {
    const engine = new LabEngine()
    engine.addReagent('cuso4')
    engine.addReagent('naoh')
    run(engine, 4)
    engine.reset()

    const groups = labelsOf(engine.getSnapshot())
    expect(groups.reactants).toHaveLength(0)
    expect(groups.products).toHaveLength(0)
  })

  it('每侧最多展示 6 条，其余计入未列出数量', () => {
    const engine = new LabEngine()
    for (const reagentId of ['cuso4', 'bacl2', 'nacl', 'hcl', 'na2so4', 'ki', 'naoh']) {
      engine.addReagent(reagentId)
    }

    const groups = labelsOf(engine.getSnapshot())
    expect(groups.reactants.length + groups.hiddenReactants).toBeGreaterThan(0)
    expect(groups.reactants.length).toBeLessThanOrEqual(6)
    expect(groups.products.length).toBeLessThanOrEqual(6)
  })
})

describe('装置操作对反应的约束', () => {
  it('没有点燃酒精灯时，氢氧化铜不会分解', () => {
    const engine = new LabEngine()
    engine.addReagent('cuso4')
    engine.addReagent('naoh')
    run(engine, 8)

    const before = labelsOf(engine.getSnapshot())
    expect(formulas(before.products)).toContain('Cu(OH)2')
    expect(engine.getSnapshot().availableOperations).toContain('heat')

    run(engine, 4)
    const still = labelsOf(engine.getSnapshot())
    expect(formulas(still.products)).not.toContain('CuO')
    expect(engine.getSnapshot().lastReactionId).toBe('cu-oh')
  })

  it('点燃酒精灯后蓝色沉淀分解为氧化铜，温度升高', () => {
    const engine = new LabEngine()
    engine.addReagent('cuso4')
    engine.addReagent('naoh')
    run(engine, 8)

    engine.setOperation('heat', true)
    run(engine, 8)

    const snapshot = engine.getSnapshot()
    const groups = labelsOf(snapshot)
    expect(snapshot.lastReactionId).toBe('cuoh2-heat')
    expect(formulas(groups.products)).toContain('CuO')
    expect(formulas(groups.products)).not.toContain('Cu(OH)2')
    expect(snapshot.temperatureC).toBeGreaterThan(30)
    expect(snapshot.operations).toContain('heat')
  })

  it('熄灭酒精灯会停住正在进行的分解反应', () => {
    const engine = new LabEngine()
    engine.addReagent('cuso4')
    engine.addReagent('naoh')
    run(engine, 8)

    engine.setOperation('heat', true)
    run(engine, 0.6)
    engine.setOperation('heat', false)
    run(engine, 4)

    const paused = engine.getSnapshot()
    expect(paused.activeReaction?.reaction.id).toBe('cuoh2-heat')
    expect(paused.activeReaction?.progress).toBeLessThan(1)
  })

  it('通电前水不会电解，通电后产生氢气和氧气', () => {
    const engine = new LabEngine()
    engine.addReagent('water')
    engine.addReagent('h2so4')
    run(engine, 3)

    const idle = engine.getSnapshot()
    expect(idle.gases).toHaveLength(0)
    expect(idle.availableOperations).toContain('electrolysis')

    engine.setOperation('electrolysis', true)
    run(engine, 1.6)

    const producing = engine.getSnapshot()
    const groups = labelsOf(producing)
    expect(producing.activeReaction?.reaction.id).toBe('water-electrolysis')
    expect(formulas(groups.products)).toEqual(expect.arrayContaining(['H2', 'O2']))
    expect(producing.gases.find((gas) => gas.speciesId === 'o2')?.moles).toBeGreaterThan(0)

    run(engine, 8)
    const settled = engine.getSnapshot()
    expect(settled.activeReaction).toBeNull()
    const after = labelsOf(settled)
    // 玻璃立方体是密封的，电解出的氢气留在箱内
    expect(formulas(after.products)).toContain('H2')
    expect(settled.contents.some((entry) => entry.species.id === 'h2')).toBe(true)
  })
})

describe('formatMoles', () => {
  it('按物质的量大小选择精度', () => {
    expect(formatMoles(0.012)).toBe('12 mmol')
    expect(formatMoles(0.0042)).toBe('4.2 mmol')
    expect(formatMoles(0.00035)).toBe('0.35 mmol')
  })
})
