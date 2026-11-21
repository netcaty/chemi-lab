import type { OperationKind } from './types'

export interface OperationMeta {
  /** 按钮上的短标签 */
  label: string
  /** 开启动作，例如“点燃酒精灯” */
  action: string
  /** 关闭动作 */
  offAction: string
  /** 一句话提示，用于操作要领卡片 */
  hint: string
}

export const OPERATION_META: Record<OperationKind, OperationMeta> = {
  heat: {
    label: '加热',
    action: '点燃酒精灯',
    offAction: '熄灭酒精灯',
    hint: '垫石棉网，用酒精灯外焰加热',
  },
  ignite: {
    label: '点燃',
    action: '点燃',
    offAction: '熄灭火源',
    hint: '用火柴点燃，不可用另一盏酒精灯引燃',
  },
  electrolysis: {
    label: '通电',
    action: '接通电源',
    offAction: '断开电源',
    hint: '接通直流电源，导线从杯口引出',
  },
}

export const OPERATION_ORDER: OperationKind[] = ['heat', 'ignite', 'electrolysis']
