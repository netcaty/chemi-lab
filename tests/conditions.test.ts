import { describe, expect, it } from 'vitest'
import { LabEngine } from '../src/domain/engine'

function run(engine: LabEngine, seconds: number, dt = 0.05) {
  const steps = Math.ceil(seconds / dt)
  for (let i = 0; i < steps; i += 1) {
    engine.tick(dt)
  }
}

function moles(engine: LabEngine, speciesId: string): number {
  return (
    engine.getSnapshot().contents.find((entry) => entry.species.id === speciesId)?.moles ?? 0
  )
}

describe('反应条件', () => {
  it('四个条件互斥：开了高温就不再是酒精灯加热', () => {
    const engine = new LabEngine()
    engine.setOperation('heat', true)
    expect([...engine.state.operations]).toEqual(['heat'])

    engine.setOperation('highHeat', true)
    expect(engine.state.operations.has('highHeat')).toBe(true)
    expect(engine.state.operations.has('heat')).toBe(false)

    engine.setOperation('ignite', true)
    expect([...engine.state.operations]).toEqual(['ignite'])
  })

  it('条件栏只在体系需要时可用', () => {
    const engine = new LabEngine()
    expect(engine.getSnapshot().availableOperations).toHaveLength(0)

    engine.addReagent('caco3')
    expect(engine.getSnapshot().availableOperations).toContain('highHeat')

    engine.addReagent('cu')
    engine.addReagent('o2')
    // 铜与氧气是加热，不是高温
    expect(engine.getSnapshot().availableOperations).toContain('heat')
  })

  it('固体加热能烧到酒精灯外焰的量级，高温更高', () => {
    const lamp = new LabEngine()
    lamp.addReagent('kmno4')
    lamp.setOperation('heat', true)
    run(lamp, 10)
    expect(lamp.getSnapshot().temperatureC).toBeGreaterThan(380)

    const torch = new LabEngine()
    torch.addReagent('caco3')
    torch.setOperation('highHeat', true)
    run(torch, 12)
    expect(torch.getSnapshot().temperatureC).toBeGreaterThan(700)
  })

  it('关掉热源后温度会回落', () => {
    const engine = new LabEngine()
    engine.addReagent('kmno4')
    engine.setOperation('heat', true)
    run(engine, 10)
    const hot = engine.getSnapshot().temperatureC
    engine.setOperation('heat', false)
    run(engine, 4)
    expect(engine.getSnapshot().temperatureC).toBeLessThan(hot - 100)
  })
})

describe('加热类实验', () => {
  it('铜片不加热不反应，加热后生成黑色的氧化铜', () => {
    const engine = new LabEngine()
    engine.addReagent('cu')
    engine.addReagent('o2')
    run(engine, 4)
    expect(engine.getSnapshot().lastReactionId).toBeNull()

    engine.setOperation('heat', true)
    run(engine, 8)
    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('cu-o2')
    expect(moles(engine, 'cu')).toBeLessThan(1e-6)
    expect(moles(engine, 'cuo')).toBeCloseTo(0.01, 5)
  })

  it('铁丝在氧气中点燃生成四氧化三铁', () => {
    const engine = new LabEngine()
    expect(engine.addReagent('fe_wire').ok).toBe(true)
    engine.addReagent('o2')
    engine.setOperation('ignite', true)
    run(engine, 8)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('fe-o2')
    expect(moles(engine, 'fe')).toBeLessThan(1e-6)
    expect(moles(engine, 'fe3o4')).toBeCloseTo(0.0033, 4)
    expect(moles(engine, 'o2')).toBeCloseTo(0.0333, 4)
  })

  it('高锰酸钾受热分解生成锰酸钾、二氧化锰和氧气', () => {
    const engine = new LabEngine()
    engine.addReagent('kmno4')
    engine.setOperation('heat', true)
    run(engine, 10)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('kmno4-heat')
    expect(moles(engine, 'kmno4')).toBeLessThan(1e-6)
    expect(moles(engine, 'k2mno4')).toBeCloseTo(0.005, 5)
    expect(moles(engine, 'mno2')).toBeCloseTo(0.005, 5)
    expect(moles(engine, 'o2')).toBeCloseTo(0.005, 5)
    // 氧气留在密封瓶里，瓶内从“无气体”变成有 5 mmol 氧气
    expect(snapshot.gasMoles).toBeCloseTo(0.005, 5)
    expect(snapshot.pressureKPa).toBeGreaterThan(20)
  })

  it('氯酸钾不加二氧化锰分解得极慢，加了就迅速放氧', () => {
    const slow = new LabEngine()
    slow.addReagent('kclo3')
    slow.setOperation('heat', true)
    run(slow, 6)

    const fast = new LabEngine()
    fast.addReagent('kclo3')
    fast.addReagent('mno2')
    fast.setOperation('heat', true)
    run(fast, 6)

    const slowO2 = moles(slow, 'o2')
    const fastO2 = moles(fast, 'o2')
    expect(slow.getSnapshot().lastReactionId).toBe('kclo3-heat')
    expect(slowO2).toBeGreaterThan(0)
    expect(fastO2).toBeGreaterThan(slowO2 * 8)
    expect(fastO2).toBeCloseTo(0.015, 4)
    expect(moles(fast, 'kcl')).toBeCloseTo(0.01, 4)
  })
})

describe('高温类实验', () => {
  it('碳酸钙高温分解生成生石灰与二氧化碳', () => {
    const engine = new LabEngine()
    engine.addReagent('caco3')
    // 只有加热不够，必须高温
    engine.setOperation('heat', true)
    run(engine, 5)
    expect(engine.getSnapshot().lastReactionId).toBeNull()

    engine.setOperation('highHeat', true)
    run(engine, 8)
    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('caco3-high')
    expect(moles(engine, 'caco3')).toBeLessThan(1e-6)
    expect(moles(engine, 'cao')).toBeCloseTo(0.01, 5)
    expect(moles(engine, 'co2')).toBeCloseTo(0.01, 5)
  })

  it('木炭在高温下还原氧化铜', () => {
    const engine = new LabEngine()
    engine.addReagent('charcoal')
    engine.addReagent('cuo')
    engine.setOperation('highHeat', true)
    run(engine, 10)

    const snapshot = engine.getSnapshot()
    expect(snapshot.lastReactionId).toBe('c-cuo')
    expect(moles(engine, 'cuo')).toBeLessThan(1e-6)
    expect(moles(engine, 'c')).toBeCloseTo(0.005, 5)
    expect(moles(engine, 'cu')).toBeCloseTo(0.01, 5)
    expect(moles(engine, 'co2')).toBeCloseTo(0.005, 5)
  })
})
