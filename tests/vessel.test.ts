import { describe, expect, it } from 'vitest'
import { LabEngine } from '../src/domain/engine'
import { buildStageLabels, type StageLabel } from '../src/domain/stageLabels'

function run(engine: LabEngine, seconds: number, dt = 0.05) {
  const steps = Math.ceil(seconds / dt)
  for (let i = 0; i < steps; i += 1) {
    engine.tick(dt)
  }
}

function formulas(labels: StageLabel[]): string[] {
  return labels.map((label) => label.formula.replace(/\s+/g, ''))
}

function moles(engine: LabEngine, speciesId: string): number {
  return (
    engine.getSnapshot().contents.find((entry) => entry.species.id === speciesId)?.moles ?? 0
  )
}

describe('玻璃立方体与气体试剂', () => {
  it('默认容器是密闭的玻璃立方体，气体可以充入', () => {
    const engine = new LabEngine()
    expect(engine.state.vessel).toBe('cube')
    expect(engine.addReagent('o2').ok).toBe(true)
    const snapshot = engine.getSnapshot()
    expect(snapshot.vessel).toBe('cube')
    expect(snapshot.gasMoles).toBeCloseTo(0.04, 6)
    // 40 mmol 气体在 1 L 箱里约等于 1 个大气压
    expect(snapshot.pressureKPa).toBeGreaterThan(90)
    expect(snapshot.pressureKPa).toBeLessThan(110)
  })

  it('切成敞口烧杯后不能再充气体', () => {
    const engine = new LabEngine()
    engine.setVessel('beaker')
    expect(engine.canAddReagent('o2')).toBe(false)
    const result = engine.addReagent('o2')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('玻璃立方体')
  })

  it('重置实验会保留当前容器形态', () => {
    const engine = new LabEngine()
    engine.setVessel('beaker')
    engine.addReagent('cuso4')
    engine.reset()
    expect(engine.state.vessel).toBe('beaker')
  })
})

describe('玻璃立方体里的燃烧实验', () => {
  it('红磷不点燃不反应，点燃后生成白烟 P2O5 并消耗氧气', () => {
    const engine = new LabEngine()
    engine.addReagent('phosphorus')
    engine.addReagent('o2')
    run(engine, 3)

    expect(engine.getSnapshot().lastReactionId).toBeNull()
    expect(moles(engine, 'p')).toBeCloseTo(0.01, 6)

    engine.setOperation('ignite', true)
    run(engine, 5)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('p-o2')
    expect(snapshot.activeReaction).toBeNull()
    expect(moles(engine, 'p')).toBeLessThan(1e-6)
    expect(moles(engine, 'p2o5')).toBeCloseTo(0.005, 6)
    expect(moles(engine, 'o2')).toBeCloseTo(0.0275, 4)
    // 燃烧放热，箱内气体受热膨胀，气压先升上去
    expect(snapshot.temperatureC).toBeGreaterThan(300)
    expect(snapshot.pressureKPa).toBeGreaterThan(101)

    // 冷却回室温后才能读出“氧气被消耗掉”的压降
    run(engine, 20)
    expect(engine.getSnapshot().pressureKPa).toBeLessThan(80)

    const labels = buildStageLabels(snapshot)
    expect(formulas(labels.products)).toContain('P2O5')
  })

  it('氢气在氧气中燃烧生成水，箱内出现水雾', () => {
    const engine = new LabEngine()
    engine.addReagent('h2')
    engine.addReagent('o2')
    engine.setOperation('ignite', true)
    run(engine, 5)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('h2-o2')
    expect(moles(engine, 'h2')).toBeLessThan(1e-6)
    expect(engine.state.amounts.get('h2o') ?? 0).toBeLessThan(1e-6)

    const water = snapshot.compounds.find((compound) => compound.key === 'H2O')
    expect(water?.moles).toBeCloseTo(0.04, 4)

    const labels = buildStageLabels(snapshot)
    expect(formulas(labels.products)).toContain('H2O')
  })

  it('木炭燃烧生成的二氧化碳留在密封箱里', () => {
    const engine = new LabEngine()
    engine.addReagent('charcoal')
    engine.addReagent('o2')
    engine.setOperation('ignite', true)
    run(engine, 5)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('c-o2')
    expect(moles(engine, 'co2')).toBeCloseTo(0.01, 5)
    expect(snapshot.gases.find((gas) => gas.speciesId === 'co2')?.moles).toBeCloseTo(
      0.01,
      5,
    )
    // 1 mol O2 换成 1 mol CO2，物质的量不变，气压基本不变
    expect(snapshot.pressureKPa).toBeGreaterThan(90)
    expect(formulas(buildStageLabels(snapshot).products)).toContain('CO2')
  })

  it('没有氧气时镁可以在二氧化碳中继续燃烧', () => {
    const engine = new LabEngine()
    engine.addReagent('mg')
    engine.addReagent('co2')
    engine.setOperation('ignite', true)
    run(engine, 5)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('mg-co2')
    expect(moles(engine, 'mg')).toBeLessThan(1e-6)
    expect(moles(engine, 'mgo')).toBeCloseTo(0.01, 5)
    expect(moles(engine, 'c')).toBeCloseTo(0.005, 5)
    expect(moles(engine, 'co2')).toBeCloseTo(0.035, 5)
  })

  it('通入过量氧气后再点燃，镁优先与氧气反应', () => {
    const engine = new LabEngine()
    engine.addReagent('mg')
    engine.addReagent('co2')
    engine.addReagent('o2')
    engine.setOperation('ignite', true)
    run(engine, 6)

    expect(engine.getSnapshot().lastReactionId).toBe('mg-o2')
    expect(moles(engine, 'mgo')).toBeCloseTo(0.01, 5)
  })

  it('硫在氧气中燃烧生成二氧化硫', () => {
    const engine = new LabEngine()
    engine.addReagent('sulfur')
    engine.addReagent('o2')
    engine.setOperation('ignite', true)
    run(engine, 5)

    expect(engine.getSnapshot().lastReactionId).toBe('s-o2')
    expect(moles(engine, 'so2')).toBeCloseTo(0.01, 5)
  })
})
