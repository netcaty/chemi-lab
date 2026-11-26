import { describe, expect, it } from 'vitest'
import { PRESETS, PRESETS_BY_ID, PRESET_CATEGORIES } from '../src/domain/presets'
import { REAGENTS_BY_ID } from '../src/domain/reagents'
import { SPECIES_BY_ID } from '../src/domain/species'
import type { OperationKind } from '../src/domain/types'

const VALID_OPERATIONS: OperationKind[] = ['ignite', 'heat', 'highHeat', 'electrolysis']

describe('预设实验数据', () => {
  it('总数不超过 34 个', () => {
    expect(PRESETS.length).toBeLessThanOrEqual(34)
    expect(PRESETS.length).toBeGreaterThan(0)
  })

  it('id 唯一且能通过索引表取到', () => {
    const ids = PRESETS.map((preset) => preset.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const preset of PRESETS) {
      expect(PRESETS_BY_ID[preset.id]).toBe(preset)
    }
  })

  it('每个预设都填写了主题分组，且分组都在顺序表内', () => {
    for (const preset of PRESETS) {
      expect(PRESET_CATEGORIES).toContain(preset.category)
    }
    // 每个分组至少要有一个预设，否则顺序表里出现了空主题
    for (const category of PRESET_CATEGORIES) {
      expect(PRESETS.some((preset) => preset.category === category)).toBe(true)
    }
  })

  it('每一步引用的试剂与操作都存在', () => {
    for (const preset of PRESETS) {
      expect(preset.steps.length).toBeGreaterThan(0)
      for (const step of preset.steps) {
        if (step.reagentId) {
          expect(REAGENTS_BY_ID[step.reagentId], `${preset.id} 引用试剂 ${step.reagentId}`).toBeDefined()
        }
        if (step.operation) {
          expect(VALID_OPERATIONS).toContain(step.operation)
        }
      }
    }
  })

  it('试剂成分对应的物种都存在', () => {
    for (const preset of PRESETS) {
      for (const step of preset.steps) {
        if (!step.reagentId) continue
        const reagent = REAGENTS_BY_ID[step.reagentId]
        for (const entry of reagent.composition) {
          expect(SPECIES_BY_ID[entry.speciesId], `${reagent.id} 的物种 ${entry.speciesId}`).toBeDefined()
        }
      }
    }
  })

  it('气体试剂只能出现在玻璃立方体预设里（view: reaction）', () => {
    for (const preset of PRESETS) {
      const hasGasStep = preset.steps.some(
        (step) => REAGENTS_BY_ID[step.reagentId ?? '']?.addAnimation === 'gas',
      )
      if (hasGasStep) {
        expect(preset.view, `${preset.id} 充气体但未指定 reaction 视图`).toBe('reaction')
      }
    }
  })
})
