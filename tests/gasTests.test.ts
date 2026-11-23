import { describe, expect, it } from 'vitest'
import { GAS_TESTS, O2_RELIGHT_MOLES, runGasTest } from '../src/domain/gasTests'

describe('探针类气体检验', () => {
  it('带火星木条可以检验氧气', () => {
    const result = runGasTest('splint', [{ speciesId: 'o2', moles: 0.005 }])
    expect(result.success).toBe(true)
    expect(result.gasId).toBe('o2')
    expect(result.effect).toBe('glow')
  })

  it('氧气太少时火星只亮一下，不算复燃', () => {
    const result = runGasTest('splint', [{ speciesId: 'o2', moles: O2_RELIGHT_MOLES / 2 }])
    expect(result.success).toBe(false)
    expect(result.effect).toBe('dim')
    expect(result.title).toContain('没有复燃')
  })

  it('点燃可以检验氢气', () => {
    const result = runGasTest('ignite', [{ speciesId: 'h2', moles: 0.005 }])
    expect(result.success).toBe(true)
    expect(result.gasId).toBe('h2')
    expect(result.effect).toBe('flame')
    expect(result.title).toContain('爆鸣')
  })

  it('点燃一氧化碳只有火焰，没有爆鸣', () => {
    const result = runGasTest('ignite', [{ speciesId: 'co', moles: 0.005 }])
    expect(result.success).toBe(true)
    expect(result.gasId).toBe('co')
    expect(result.title).not.toContain('爆鸣')
  })

  it('氢气和一氧化碳同时存在时先报氢气', () => {
    const result = runGasTest('ignite', [
      { speciesId: 'co', moles: 0.005 },
      { speciesId: 'h2', moles: 0.005 },
    ])
    expect(result.gasId).toBe('h2')
  })

  it('错误的方法不会误判', () => {
    const result = runGasTest('splint', [{ speciesId: 'co2', moles: 0.005 }])
    expect(result.success).toBe(false)
    expect(result.effect).toBe('none')
  })

  it('瓶里没有气体时提示先产生气体', () => {
    const result = runGasTest('splint', [])
    expect(result.success).toBe(false)
    expect(result.title).toContain('没有气体')
  })
})

describe('检验方式分类', () => {
  it('木条和点燃是探针，石灰水是加试剂的检验', () => {
    const kinds = Object.fromEntries(GAS_TESTS.map((test) => [test.id, test.kind]))
    expect(kinds.splint).toBe('probe')
    expect(kinds.ignite).toBe('probe')
    expect(kinds.limewater).toBe('reagent')
  })

  it('石灰水检验指向真实试剂', () => {
    const limewater = GAS_TESTS.find((test) => test.id === 'limewater')
    expect(limewater?.reagentId).toBe('caoh2')
  })
})
