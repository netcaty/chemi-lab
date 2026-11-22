import type { OperationKind } from './types'

export interface OperationMeta {
  /** 条件栏上的短标签，例如“加热” */
  label: string
  /** 更短的记号，用在方程式箭头上，例如“Δ” */
  mark: string
  /** 开启动作，关注操作视图用装置语言，例如“点燃酒精灯” */
  action: string
  /** 关闭动作 */
  offAction: string
  /** 一句话提示 */
  hint: string
  /** 当前体系用不上这个条件时的解释 */
  unavailable: string
}

export const OPERATION_META: Record<OperationKind, OperationMeta> = {
  ignite: {
    label: '点燃',
    mark: '点燃',
    action: '点燃',
    offAction: '熄灭火源',
    hint: '用火柴点燃，不可用另一盏酒精灯引燃',
    unavailable: '当前体系里没有可以点燃的物质',
  },
  heat: {
    label: '加热',
    mark: 'Δ',
    action: '点燃酒精灯',
    offAction: '熄灭酒精灯',
    hint: '垫石棉网，用酒精灯外焰加热；固体可直接灼烧',
    unavailable: '当前体系里没有需要加热的反应',
  },
  highHeat: {
    label: '高温',
    mark: '高温',
    action: '点燃酒精喷灯',
    offAction: '熄灭喷灯',
    hint: '酒精喷灯温度更高，用于碳酸钙分解、木炭还原氧化铜',
    unavailable: '当前体系里没有需要高温的反应',
  },
  electrolysis: {
    label: '通电',
    mark: '通电',
    action: '接通电源',
    offAction: '断开电源',
    hint: '接通直流电源，导线从杯口引出',
    unavailable: '当前体系里没有需要通电的反应',
  },
}

/** 条件栏的排列顺序：由快到慢——点燃、加热、高温、通电 */
export const OPERATION_ORDER: OperationKind[] = ['ignite', 'heat', 'highHeat', 'electrolysis']

/** 条件之间互斥：选了高温就不再是酒精灯加热 */
export const EXCLUSIVE_OPERATIONS = OPERATION_ORDER

/** 方程式箭头上方的条件文字 */
export function conditionText(kind: OperationKind | undefined): string | undefined {
  if (!kind) return undefined
  const meta = OPERATION_META[kind]
  return kind === 'heat' ? `${meta.mark} 加热` : meta.label
}

/** 条件栏 chip 上的文字：符号化的条件更容易和方程式对上 */
export function operationChipText(kind: OperationKind): string {
  const meta = OPERATION_META[kind]
  if (kind === 'heat') return `${meta.mark} ${meta.label}`
  if (kind === 'electrolysis') return `⚡ ${meta.label}`
  return meta.label
}

/** 是否处在任何一种加热条件里 */
export function isHeating(operations: ReadonlySet<OperationKind> | OperationKind[]): boolean {
  const has = (kind: OperationKind) =>
    Array.isArray(operations) ? operations.includes(kind) : operations.has(kind)
  return has('heat') || has('highHeat')
}
