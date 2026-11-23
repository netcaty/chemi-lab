import { describe, expect, it } from 'vitest'
import { LabEngine } from '../src/domain/engine'
import { GAS_TESTS, runGasTest } from '../src/domain/gasTests'
import { buildStageLabels } from '../src/domain/stageLabels'

function run(engine: LabEngine, seconds: number, dt = 0.05) {
  const steps = Math.ceil(seconds / dt)
  for (let i = 0; i < steps; i += 1) {
    engine.tick(dt)
  }
}

function moles(engine: LabEngine, speciesId: string): number {
  return engine.state.amounts.get(speciesId) ?? 0
}

/** 木炭每次 10 mmol，少量氧气每次 10 mmol */
function charge(engine: LabEngine, charcoalClicks: number, oxygen: 'full' | 'low') {
  for (let i = 0; i < charcoalClicks; i += 1) {
    engine.addReagent('charcoal')
  }
  engine.addReagent(oxygen === 'full' ? 'o2' : 'o2_low')
}

describe('碳的完全燃烧与不完全燃烧', () => {
  it('氧气充足时生成二氧化碳', () => {
    const engine = new LabEngine()
    charge(engine, 1, 'full')
    engine.setOperation('ignite', true)
    run(engine, 6)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('c-o2')
    expect(moles(engine, 'co2')).toBeCloseTo(0.01, 5)
    expect(moles(engine, 'co')).toBeCloseTo(0, 6)
    expect(moles(engine, 'c')).toBeCloseTo(0, 6)
    // 40 mmol 氧气只消耗了 10 mmol
    expect(moles(engine, 'o2')).toBeCloseTo(0.03, 5)
    expect(snapshot.gases.map((gas) => gas.speciesId)).toEqual(['co2'])
  })

  it('氧气不足时生成一氧化碳', () => {
    const engine = new LabEngine()
    charge(engine, 2, 'low')
    engine.setOperation('ignite', true)
    run(engine, 6)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('c-o2-co')
    expect(moles(engine, 'co')).toBeCloseTo(0.02, 5)
    expect(moles(engine, 'co2')).toBeCloseTo(0, 6)
    // 2C + O₂：碳和氧气都恰好用完
    expect(moles(engine, 'c')).toBeCloseTo(0, 6)
    expect(moles(engine, 'o2')).toBeCloseTo(0, 6)
    expect(snapshot.gases.map((gas) => gas.speciesId)).toEqual(['co'])
  })

  it('O₂ : C 恰好 1 : 1 时按完全燃烧处理', () => {
    const engine = new LabEngine()
    charge(engine, 1, 'low')
    engine.setOperation('ignite', true)
    run(engine, 6)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('c-o2')
    expect(moles(engine, 'co2')).toBeCloseTo(0.01, 5)
    expect(moles(engine, 'o2')).toBeCloseTo(0, 6)
  })

  it('没有点燃时不发生任何碳的燃烧', () => {
    const engine = new LabEngine()
    charge(engine, 2, 'low')
    run(engine, 4)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBeNull()
    expect(moles(engine, 'c')).toBeCloseTo(0.02, 5)
    expect(moles(engine, 'o2')).toBeCloseTo(0.01, 5)
  })

  it('不充分燃烧剩下的 CO 遇到补充的氧气会继续燃烧', () => {
    const engine = new LabEngine()
    charge(engine, 2, 'low')
    engine.setOperation('ignite', true)
    run(engine, 6)
    expect(engine.getSnapshot().lastReactionId).toBe('c-o2-co')

    engine.addReagent('o2_low')
    run(engine, 6)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('co-o2')
    expect(moles(engine, 'co')).toBeCloseTo(0, 6)
    expect(moles(engine, 'co2')).toBeCloseTo(0.02, 5)
    // 气体账本要跟着消耗走：CO 烧完之后不该还留着“已收集 CO”
    expect(snapshot.gases.map((gas) => gas.speciesId)).toEqual(['co2'])
  })

  it('氧气介于两者之间时先生成 CO，剩余氧气再把一部分 CO 烧成 CO₂', () => {
    const engine = new LabEngine()
    // 50 mmol C + 40 mmol O₂，比例 0.8
    charge(engine, 5, 'full')
    engine.setOperation('ignite', true)
    run(engine, 14)

    const snapshot = engine.getSnapshot()
    // 2C + O₂ → 2CO 先烧掉全部碳，余下 15 mmol O₂ 再把 30 mmol CO 氧化
    expect(snapshot.lastReactionId).toBe('co-o2')
    expect(moles(engine, 'co')).toBeCloseTo(0.02, 5)
    expect(moles(engine, 'co2')).toBeCloseTo(0.03, 5)
    expect(moles(engine, 'o2')).toBeCloseTo(0, 6)
  })

  it('配比门控不影响木炭还原氧化铜', () => {
    const engine = new LabEngine()
    engine.addReagent('charcoal')
    engine.addReagent('cuo')
    engine.setOperation('highHeat', true)
    run(engine, 10)

    expect(engine.getSnapshot().lastReactionId).toBe('c-cuo')
    expect(moles(engine, 'cu')).toBeCloseTo(0.01, 5)
  })

  it('容器旁标注按实际路径显示 CO 或 CO₂', () => {
    const ample = new LabEngine()
    charge(ample, 1, 'full')
    ample.setOperation('ignite', true)
    run(ample, 6)
    const products = buildStageLabels(ample.getSnapshot()).products.map((label) =>
      label.formula.replace(/\s+/g, ''),
    )
    expect(products).toContain('CO2')

    const partial = new LabEngine()
    charge(partial, 2, 'low')
    partial.setOperation('ignite', true)
    run(partial, 6)
    const partialProducts = buildStageLabels(partial.getSnapshot()).products.map((label) =>
      label.formula.replace(/\s+/g, ''),
    )
    expect(partialProducts).toContain('CO')
    expect(partialProducts).not.toContain('CO2')
  })
})

describe('一氧化碳的气体检验', () => {
  it('点燃 CO 只有淡蓝色火焰，没有爆鸣声', () => {
    const result = runGasTest('ignite', [{ speciesId: 'co', moles: 0.02 }])
    expect(result.success).toBe(true)
    expect(result.effect).toBe('flame')
    expect(result.title).toContain('淡蓝色火焰')
    expect(result.title).not.toContain('爆鸣')
    expect(result.detail).toContain('一氧化碳')
  })

  it('氢气仍然按爆鸣声判定，优先于 CO', () => {
    const result = runGasTest('ignite', [
      { speciesId: 'co', moles: 0.02 },
      { speciesId: 'h2', moles: 0.02 },
    ])
    expect(result.success).toBe(true)
    expect(result.title).toContain('爆鸣')
  })

  it('只有二氧化碳时点燃法报现象不符', () => {
    const result = runGasTest('ignite', [{ speciesId: 'co2', moles: 0.02 }])
    expect(result.success).toBe(false)
    expect(result.title).toBe('现象不符')
  })

  it('CO 与 CO₂ 靠特征现象区分，石灰水走真实反应', () => {
    // 点燃法：CO 有火焰，CO₂ 没有
    expect(runGasTest('ignite', [{ speciesId: 'co', moles: 0.01 }]).success).toBe(true)
    expect(runGasTest('ignite', [{ speciesId: 'co2', moles: 0.01 }]).success).toBe(false)
    // 石灰水不再是"看一眼"的判定，而是一个加入试剂的检验动作
    const limewater = GAS_TESTS.find((test) => test.id === 'limewater')
    expect(limewater?.kind).toBe('reagent')
    expect(limewater?.reagentId).toBe('caoh2')
  })
})
