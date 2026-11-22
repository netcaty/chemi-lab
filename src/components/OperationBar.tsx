import {
  OPERATION_META,
  OPERATION_ORDER,
  operationChipText,
} from '../domain/operations'
import { useLabStore } from '../state/labStore'

/**
 * 条件栏。
 * - 关注反应：这是「反应条件」，四个条件常显，用不上时置灰，
 *   学生需要自己判断该点哪一个（全部藏起来等于直接给答案）。
 * - 关注操作：这是「装置操作」，只说当前这一步要动的器件，
 *   文案用装置语言（点燃酒精灯 / 接通电源）。
 */
export function OperationBar() {
  const view = useLabStore((state) => state.view)
  const available = useLabStore((state) => state.snapshot.availableOperations)
  const operations = useLabStore((state) => state.snapshot.operations)
  const setOperation = useLabStore((state) => state.setOperation)

  if (view === 'micro') return null
  const conditionMode = view === 'reaction'
  const items = conditionMode
    ? OPERATION_ORDER
    : OPERATION_ORDER.filter((kind) => available.includes(kind))
  if (items.length === 0) return null

  return (
    <div
      className={conditionMode ? 'operation-bar is-conditions' : 'operation-bar'}
      role="group"
      aria-label={conditionMode ? '反应条件' : '装置操作'}
    >
      <span className="operation-bar-label">{conditionMode ? '反应条件' : '装置操作'}</span>
      {items.map((kind) => {
        const meta = OPERATION_META[kind]
        const on = operations.includes(kind)
        const enabled = on || available.includes(kind)
        return (
          <button
            key={kind}
            type="button"
            className={on ? 'operation-btn is-on' : 'operation-btn'}
            disabled={!enabled}
            onClick={() => setOperation(kind, !on)}
            aria-pressed={on}
            title={enabled ? meta.hint : meta.unavailable}
          >
            <span className="operation-btn-dot" aria-hidden="true" />
            {conditionMode ? operationChipText(kind) : on ? meta.offAction : meta.action}
          </button>
        )
      })}
    </div>
  )
}
