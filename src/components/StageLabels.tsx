import { useEffect, useRef, useState } from 'react'
import {
  buildStageLabels,
  formatMoles,
  type LabelRole,
  type StageLabel,
} from '../domain/stageLabels'
import type { LabSnapshot } from '../domain/types'
import { FormulaText } from './FormulaText'

/** 标注退场动画时长，与 CSS 中 label-out 保持一致 */
const EXIT_MS = 420

interface PresenceRow {
  key: string
  label: StageLabel
  leaving: boolean
}

/**
 * 让消失的标注先播完退场动画再从 DOM 移除：
 * 新增的标注挂载时由 CSS 播放进场动画，移除的标注打上 leaving 标记延时清理。
 */
function usePresence(items: StageLabel[], exitMs: number): PresenceRow[] {
  const [rows, setRows] = useState<PresenceRow[]>(() =>
    items.map((label) => ({ key: label.key, label, leaving: false })),
  )
  const liveRef = useRef(items)
  liveRef.current = items
  const lastSeen = useRef(new Map<string, StageLabel>())
  const signature = items.map((item) => item.key).join('|')

  useEffect(() => {
    const map = lastSeen.current
    for (const item of items) {
      map.set(item.key, item)
    }
  })

  useEffect(() => {
    const latest = liveRef.current
    setRows((prev) => {
      const liveByKey = new Map(latest.map((label) => [label.key, label]))
      const seen = new Set<string>()
      const next: PresenceRow[] = []
      for (const row of prev) {
        const live = liveByKey.get(row.key)
        if (live) {
          next.push({ key: row.key, label: live, leaving: false })
          seen.add(row.key)
        } else if (!row.leaving) {
          next.push({ key: row.key, label: row.label, leaving: true })
        }
      }
      for (const live of latest) {
        if (!seen.has(live.key)) {
          next.push({ key: live.key, label: live, leaving: false })
        }
      }
      return next
    })
  }, [signature])

  useEffect(() => {
    if (!rows.some((row) => row.leaving)) return
    const timer = window.setTimeout(() => {
      setRows((prev) => prev.filter((row) => !row.leaving))
    }, exitMs)
    return () => window.clearTimeout(timer)
  }, [rows, exitMs])

  const liveByKey = new Map(items.map((label) => [label.key, label]))
  return rows.map((row) => ({
    key: row.key,
    // 退场中的标注已不在目标列表里，用最后一次见到的数值收尾
    label: liveByKey.get(row.key) ?? lastSeen.current.get(row.key) ?? row.label,
    leaving: row.leaving,
  }))
}

interface LabelGroupProps {
  role: LabelRole
  title: string
  items: StageLabel[]
  hidden: number
}

function LabelGroup({ role, title, items, hidden }: LabelGroupProps) {
  const rows = usePresence(items, EXIT_MS)
  if (rows.length === 0 && hidden === 0) return null
  // 一侧被完全消耗时，头标立刻收掉，只留芯片播完退场动画
  const showHead = items.length > 0 || hidden > 0

  return (
    <div className={`stage-label-group is-${role}`}>
      {showHead ? (
        <div className="stage-label-head">
          <span className="stage-label-head-dot" aria-hidden="true" />
          <span className="stage-label-head-text">{title}</span>
        </div>
      ) : null}
      <ul className="stage-label-list">
        {rows.map((row) => (
          <li
            key={row.key}
            className={row.leaving ? 'stage-label-chip is-leaving' : 'stage-label-chip'}
            title={`${row.label.name} · ${formatMoles(row.label.moles)}`}
          >
            <span
              className="stage-label-swatch"
              style={{ background: row.label.color }}
              aria-hidden="true"
            />
            <span className="stage-label-formula">
              <FormulaText formula={row.label.formula} />
              {row.label.mark ? (
                <span className="stage-label-mark" aria-hidden="true">
                  {row.label.mark}
                </span>
              ) : null}
            </span>
            {row.label.tag ? <span className="stage-label-tag">{row.label.tag}</span> : null}
            <span className="stage-label-amount">{formatMoles(row.label.moles)}</span>
          </li>
        ))}
      </ul>
      {hidden > 0 ? <p className="stage-label-more">还有 {hidden} 种未列出</p> : null}
    </div>
  )
}

export function StageLabels({ snapshot }: { snapshot: LabSnapshot }) {
  const groups = buildStageLabels(snapshot)

  return (
    <>
      <LabelGroup
        role="reactant"
        title="反应物"
        items={groups.reactants}
        hidden={groups.hiddenReactants}
      />
      <LabelGroup
        role="product"
        title="生成物"
        items={groups.products}
        hidden={groups.hiddenProducts}
      />
    </>
  )
}
