import { useEffect, useRef, useState } from 'react'
import { PRESETS, PRESETS_BY_ID, PRESET_CATEGORIES } from '../domain/presets'
import { useLabStore } from '../state/labStore'

export function PresetBar() {
  const runPreset = useLabStore((state) => state.runPreset)
  const activePresetId = useLabStore((state) => state.activePresetId)
  const runningPreset = useLabStore((state) => state.runningPreset)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // 面板打开时，点击面板外或按 ESC 关闭
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const running = runningPreset && activePresetId !== null
  const activeName = running ? (PRESETS_BY_ID[activePresetId]?.name ?? null) : null

  const groups = PRESET_CATEGORIES.map((category) => ({
    category,
    items: PRESETS.filter((preset) => preset.category === category),
  })).filter((group) => group.items.length > 0)

  return (
    <div className="preset-bar" ref={rootRef}>
      <button
        type="button"
        className={`preset-trigger${running ? ' is-running' : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {running ? (
          <>
            <span className="preset-pulse" aria-hidden="true" />
            <span className="preset-trigger-name">▶ {activeName}…</span>
          </>
        ) : (
          <span className="preset-trigger-name">预设实验</span>
        )}
      </button>

      {open ? (
        <div className="preset-panel" aria-label="预设实验列表">
          {groups.map((group) => (
            <section key={group.category} className="preset-group">
              <h4 className="preset-group-title">
                {group.category}
                <span className="preset-group-count">{group.items.length}</span>
              </h4>
              <div className="preset-grid">
                {group.items.map((preset) => {
                  const active = activePresetId === preset.id
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`preset-item${active ? ' is-active' : ''}`}
                      onClick={() => {
                        runPreset(preset.id)
                        setOpen(false)
                      }}
                      aria-pressed={active}
                      title={preset.description}
                    >
                      {active && runningPreset ? (
                        <span className="preset-pulse" aria-hidden="true" />
                      ) : null}
                      <span className="preset-name">{preset.name}</span>
                      <span className="preset-tagline">{preset.tagline}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      ) : null}
    </div>
  )
}
