import { describe, expect, it } from 'vitest'
import { LabEngine } from '../src/domain/engine'
import { runGasTest } from '../src/domain/gasTests'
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

/** 木炭在整瓶氧气里烧完，瓶里留下 10 mmol CO₂ */
function burnCharcoal(engine: LabEngine) {
  engine.addReagent('charcoal')
  engine.addReagent('o2')
  engine.setOperation('ignite', true)
  run(engine, 6)
  expect(engine.getSnapshot().lastReactionId).toBe('c-o2')
}

describe('用石灰水检验二氧化碳', () => {
  it('往有 CO₂ 的瓶里加石灰水，生成碳酸钙沉淀并变浑浊', () => {
    const engine = new LabEngine()
    burnCharcoal(engine)

    engine.addReagent('caoh2')
    run(engine, 5)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('co2-caoh2')
    // 石灰水只带进 1 mmol Ca²⁺，反应到它用完为止
    expect(moles(engine, 'caco3p')).toBeCloseTo(0.001, 6)
    expect(engine.state.suspended.get('caco3p')).toBeGreaterThan(0)
    expect(snapshot.turbidity).toBeGreaterThan(0.1)
    expect(moles(engine, 'co2')).toBeCloseTo(0.009, 6)
  })

  it('容器旁标注出现 CaCO₃ 沉淀', () => {
    const engine = new LabEngine()
    burnCharcoal(engine)
    engine.addReagent('caoh2')
    run(engine, 5)

    const products = buildStageLabels(engine.getSnapshot()).products.map((label) =>
      label.formula.replace(/\s+/g, ''),
    )
    expect(products).toContain('CaCO3')
  })

  it('瓶里没有 CO₂ 时加石灰水不发生反应', () => {
    const engine = new LabEngine()
    engine.addReagent('caoh2')
    run(engine, 4)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBeNull()
    expect(snapshot.turbidity).toBeCloseTo(0, 6)
    expect(moles(engine, 'caco3p')).toBeCloseTo(0, 9)
  })

  it('直接充入的 CO₂ 也能被检验，不必是反应产物', () => {
    const engine = new LabEngine()
    engine.addReagent('co2')
    // 没有"生成过气体"的记录，瓶里却有 CO₂
    expect(engine.getSnapshot().gases).toHaveLength(0)
    expect(engine.getSnapshot().vesselGases.map((gas) => gas.speciesId)).toContain('co2')

    engine.addReagent('caoh2')
    run(engine, 5)

    expect(engine.getSnapshot().lastReactionId).toBe('co2-caoh2')
    expect(moles(engine, 'caco3p')).toBeGreaterThan(0)
  })

  it('浑浊的碳酸钙能继续和盐酸反应，沉淀消失', () => {
    const engine = new LabEngine()
    burnCharcoal(engine)
    engine.addReagent('caoh2')
    run(engine, 5)
    expect(moles(engine, 'caco3p')).toBeCloseTo(0.001, 6)

    engine.addReagent('hcl')
    run(engine, 6)

    expect(engine.getSnapshot().lastReactionId).toBe('caco3p-h')
    expect(moles(engine, 'caco3p')).toBeCloseTo(0, 6)
    expect(engine.state.suspended.get('caco3p') ?? 0).toBeCloseTo(0, 6)
    // 沉淀溶解又放出 CO₂，回到最初的 10 mmol
    expect(moles(engine, 'co2')).toBeCloseTo(0.01, 5)
  })
})

describe('探针读取瓶内真实气体', () => {
  it('燃烧剩下的氧气仍然能让木条复燃', () => {
    const engine = new LabEngine()
    burnCharcoal(engine)

    const snapshot = engine.getSnapshot()
    expect(snapshot.vesselGases.find((gas) => gas.speciesId === 'o2')?.moles).toBeCloseTo(
      0.03,
      5,
    )
    expect(runGasTest('splint', snapshot.vesselGases).success).toBe(true)
  })

  it('敞口烧杯里气体已逸出，瓶内没有可检验的气体', () => {
    const engine = new LabEngine()
    engine.setVessel('beaker')
    engine.addReagent('caco3')
    engine.addReagent('hcl')
    run(engine, 6)

    const snapshot = engine.getSnapshot()
    expect(snapshot.vesselGases).toHaveLength(0)
    // 逸出账本仍然记录着产物，只是不能拿来检验
    expect(snapshot.gases.map((gas) => gas.speciesId)).toContain('co2')
    expect(runGasTest('splint', snapshot.vesselGases).title).toContain('没有气体')
  })
})
