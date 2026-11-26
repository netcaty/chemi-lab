import { describe, expect, it } from 'vitest'
import { LabEngine } from '../src/domain/engine'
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

function extractable(engine: LabEngine, key: string) {
  return engine.getSnapshot().extractable.find((item) => item.key === key)
}

/** CuSO₄ + 2NaOH → Cu(OH)₂↓ + Na₂SO₄，沉淀与可溶盐同时存在 */
function precipitateCopperHydroxide(engine: LabEngine) {
  engine.addReagent('cuso4')
  engine.addReagent('naoh')
  run(engine, 4)
  expect(engine.getSnapshot().lastReactionId).toBe('cu-oh')
  expect(moles(engine, 'cuoh2')).toBeCloseTo(0.005, 6)
}

describe('取出生成物', () => {
  it('沉淀可以整份取走：物质的量、悬浮层、浊度同时归零', () => {
    const engine = new LabEngine()
    precipitateCopperHydroxide(engine)
    expect(engine.getSnapshot().turbidity).toBeGreaterThan(0.1)

    const result = engine.extractCompound('Cu(OH)2')
    expect(result.ok).toBe(true)

    const snapshot = engine.getSnapshot()
    expect(moles(engine, 'cuoh2')).toBeCloseTo(0, 9)
    expect(engine.state.suspended.get('cuoh2') ?? 0).toBe(0)
    expect(snapshot.turbidity).toBeLessThan(0.02)
    expect(snapshot.bench).toHaveLength(1)
    expect(snapshot.bench[0].formula).toBe('Cu(OH)2')
    expect(snapshot.bench[0].moles).toBeCloseTo(0.005, 6)
    // 取出沉淀不影响溶液里的 Na⁺ 与 SO₄²⁻
    expect(moles(engine, 'na')).toBeCloseTo(0.01, 6)
  })

  it('可以只取一部分，剩下的继续留在箱里', () => {
    const engine = new LabEngine()
    precipitateCopperHydroxide(engine)

    engine.extractCompound('Cu(OH)2', 0.002)

    expect(moles(engine, 'cuoh2')).toBeCloseTo(0.003, 6)
    expect(engine.getSnapshot().bench[0].moles).toBeCloseTo(0.002, 6)
    // 没取完之前，剩下的沉淀仍在箱里（悬浮层 + 沉降层之和）
    const left =
      (engine.state.suspended.get('cuoh2') ?? 0) + (engine.state.sediment.get('cuoh2') ?? 0)
    expect(left).toBeCloseTo(0.003, 6)
  })

  it('可溶盐按化学式取出，按化学计量扣离子', () => {
    const engine = new LabEngine()
    precipitateCopperHydroxide(engine)

    const salt = extractable(engine, 'Na2SO4')
    expect(salt?.ions).toHaveLength(2)
    expect(salt?.dissolved).toBe(true)
    expect(salt?.maxMoles).toBeCloseTo(0.005, 6)

    engine.extractCompound('Na2SO4')

    expect(moles(engine, 'na')).toBeCloseTo(0, 9)
    expect(moles(engine, 'so4')).toBeCloseTo(0, 9)
    expect(engine.getSnapshot().bench.map((item) => item.formula)).toContain('Na2SO4')
  })

  it('可溶盐的取出量受离子存量限制，不会凭空多出来', () => {
    const engine = new LabEngine()
    precipitateCopperHydroxide(engine)

    // 声称要取 100 mmol，实际只该取走 5 mmol（受 SO₄²⁻ 限制）
    engine.extractCompound('Na2SO4', 0.1)

    expect(moles(engine, 'so4')).toBeCloseTo(0, 9)
    expect(moles(engine, 'na')).toBeCloseTo(0, 9)
    expect(engine.getSnapshot().bench[0].moles).toBeCloseTo(0.005, 6)
  })

  it('Cu 按化学式取出时扣的是铜单质，不是铜离子', () => {
    const engine = new LabEngine()
    engine.addReagent('zn')
    engine.addReagent('cuso4')
    run(engine, 4)
    expect(moles(engine, 'cu')).toBeCloseTo(0.005, 6)
    expect(moles(engine, 'cu2')).toBeCloseTo(0, 9)

    engine.extractCompound('Cu')

    expect(moles(engine, 'cu')).toBeCloseTo(0, 9)
    expect(moles(engine, 'cu2')).toBeCloseTo(0, 9)
    expect(engine.getSnapshot().bench[0].speciesId).toBe('cu')

    // 同一箱里剩下的 ZnSO₄ 也能取，扣 Zn²⁺ 与 SO₄²⁻
    engine.extractCompound('ZnSO4')
    expect(moles(engine, 'zn2')).toBeCloseTo(0, 9)
    expect(moles(engine, 'so4')).toBeCloseTo(0, 9)
  })

  it('气体取出后箱内气压下降，实验台按气体记账', () => {
    const engine = new LabEngine()
    engine.addReagent('o2')
    const before = engine.getSnapshot().pressureKPa

    engine.extractCompound('O2', 0.01)

    const snapshot = engine.getSnapshot()
    expect(moles(engine, 'o2')).toBeCloseTo(0.03, 6)
    expect(snapshot.pressureKPa).toBeLessThan(before)
    expect(snapshot.bench[0].phase).toBe('g')
    expect(snapshot.vesselGases[0].moles).toBeCloseTo(0.03, 6)
  })

  it('水按毫升取出，体积与水的物质的量同步下降', () => {
    const engine = new LabEngine()
    engine.addReagent('water')
    expect(engine.getSnapshot().volumeMl).toBeCloseTo(10, 6)

    const result = engine.extractWater(5)
    expect(result.ok).toBe(true)

    const snapshot = engine.getSnapshot()
    expect(snapshot.volumeMl).toBeCloseTo(5, 6)
    expect(moles(engine, 'h2o')).toBeCloseTo(0.25, 6)
    expect(snapshot.bench[0].formula).toBe('H2O')
    expect(snapshot.bench[0].volumeMl).toBeCloseTo(5, 6)
  })

  it('放回箱里以后账本恢复原样', () => {
    const engine = new LabEngine()
    engine.addReagent('o2')
    engine.extractCompound('O2', 0.01)
    const benchKey = engine.getSnapshot().bench[0].key

    const result = engine.returnBenchItem(benchKey)
    expect(result.ok).toBe(true)

    const snapshot = engine.getSnapshot()
    expect(moles(engine, 'o2')).toBeCloseTo(0.04, 6)
    expect(snapshot.bench).toHaveLength(0)
    // 分子账本也回来了，容器旁标注不会丢
    expect(snapshot.compounds.find((item) => item.key === 'O2')?.moles).toBeCloseTo(0.04, 6)
  })

  it('放回水会把体积加回去', () => {
    const engine = new LabEngine()
    engine.addReagent('water')
    engine.extractWater(4)
    const benchKey = engine.getSnapshot().bench[0].key

    engine.returnBenchItem(benchKey)

    expect(engine.getSnapshot().volumeMl).toBeCloseTo(10, 6)
    expect(moles(engine, 'h2o')).toBeCloseTo(0.5, 6)
  })
})

describe('反应进行中取出反应物', () => {
  it('反应中止，但已经生成的产物保留', () => {
    const engine = new LabEngine()
    engine.addReagent('charcoal')
    engine.addReagent('o2')
    engine.setOperation('ignite', true)
    run(engine, 1)

    const produced = moles(engine, 'co2')
    expect(produced).toBeGreaterThan(0)
    expect(engine.getSnapshot().activeReaction).not.toBeNull()

    engine.extractSpecies('c', 0.01)

    const snapshot = engine.getSnapshot()
    expect(snapshot.activeReaction).toBeNull()
    expect(moles(engine, 'c')).toBeCloseTo(0, 9)
    // 已经烧掉的部分不会倒退
    expect(moles(engine, 'co2')).toBeCloseTo(produced, 6)
    expect(snapshot.log.some((entry) => entry.text.includes('反应中止'))).toBe(true)
    expect(snapshot.log.some((entry) => entry.text.includes('反应完成'))).toBe(false)
  })
})

describe('可取出的边界', () => {
  it('敞口烧杯里已经逸出的气体不在可取列表里', () => {
    const engine = new LabEngine()
    engine.setVessel('beaker')
    engine.addReagent('caco3')
    engine.addReagent('hcl')
    run(engine, 8)

    const snapshot = engine.getSnapshot()
    expect(snapshot.gases.length).toBeGreaterThan(0)
    expect(snapshot.extractable.some((item) => item.key === 'CO2')).toBe(false)
  })

  it('重置会清空实验台', () => {
    const engine = new LabEngine()
    engine.addReagent('o2')
    engine.extractCompound('O2', 0.01)
    expect(engine.getSnapshot().bench.length).toBeGreaterThan(0)

    engine.reset()
    expect(engine.getSnapshot().bench).toHaveLength(0)
  })

  it('溶液里的离子不会被单独取出', () => {
    const engine = new LabEngine()
    engine.addReagent('naoh')

    const snapshot = engine.getSnapshot()
    expect(snapshot.contents.some((item) => item.species.id === 'na')).toBe(true)
    // 取出列表以化学式为单位，离子不出现
    expect(snapshot.extractable.every((item) => !item.formula.includes('Na⁺'))).toBe(true)
    expect(snapshot.extractable.find((item) => item.key === 'NaOH')?.dissolved).toBe(true)
  })
})

describe('放回实验台的物质', () => {
  it('放回后记在反应物一侧，不再算这次反应的生成物', () => {
    const engine = new LabEngine()
    precipitateCopperHydroxide(engine)

    // 反应结束后的原始状态：Cu(OH)₂ 是生成物
    const before = buildStageLabels(engine.getSnapshot())
    expect(before.products.some((label) => label.key === 'Cu(OH)2')).toBe(true)
    expect(engine.getSnapshot().bench).toHaveLength(0)

    engine.extractCompound('Cu(OH)2')
    const extracted = engine.getSnapshot().bench.find(
      (entry) => entry.compoundKey === 'Cu(OH)2',
    )
    expect(extracted).toBeTruthy()

    expect(engine.returnBenchItem(extracted!.key).ok).toBe(true)

    const after = buildStageLabels(engine.getSnapshot())
    // 放回来的是“投进容器的物质”，标注回到反应物一侧
    expect(after.reactants.some((label) => label.key === 'Cu(OH)2')).toBe(true)
    expect(after.products.some((label) => label.key === 'Cu(OH)2')).toBe(false)
  })
})
