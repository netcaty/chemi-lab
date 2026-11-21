import { OPERATION_META, OPERATION_ORDER } from '../domain/operations'
import { useLabStore } from '../state/labStore'

/**
 * 装置操作栏：只有当前体系真的需要（或已经开启）的操才出现，
 * 避免把加热、通电变成永远挂在那儿却用不上的按钮。
 */
export function OperationBar() {
  const view = useLabStore((state) => state.view)
  const available = useLabStore((state) => state.snapshot.availableOperations)
  const operations = useLabStore((state) => state.snapshot.operations)
  const setOperation = useLabStore((state) => state.setOperation)

  const items = OPERATION_ORDER.filter((kind) => available.includes(kind))
  if (view === 'micro' || items.length === 0) return null

  return (
    <div className="operation-bar" role="group" aria-label="装置操作">
      <span className="operation-bar-label">装置操作</span>
      {items.map((kind) => {
        const meta = OPERATION_META[kind]
        const on = operations.includes(kind)
        return (
          <button
            key={kind}
            type="button"
            className={on ? 'operation-btn is-on' : 'operation-btn'}
            onClick={() => setOperation(kind, !on)}
            aria-pressed={on}
            title={meta.hint}
          >
            <span className="operation-btn-dot" aria-hidden="true" />
            {on ? meta.offAction : meta.action}
          </button>
        )
      })}
    </div>
  )
}
