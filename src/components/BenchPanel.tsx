import { useState } from 'react'
import { SPECIES_BY_ID } from '../domain/species'
import { formatMoles } from '../domain/stageLabels'
import type { BenchItemView, ExtractableView } from '../domain/types'
import { useLabStore } from '../state/labStore'
import { FormulaText } from './FormulaText'
import { GasTestModal } from './GasTestModal'

const PHASE_TAG: Record<string, string> = {
  s: '固体',
  l: '液体',
  g: '气体',
  aq: '溶液',
}

function limitText(item: ExtractableView): string {
  if (item.unit === 'mL') return `${(item.maxMl ?? 0).toFixed(1)} mL`
  return `最多 ${formatMoles(item.maxMoles)}`
}

function benchAmountText(item: BenchItemView): string {
  if (item.volumeMl > 0) return `${item.volumeMl.toFixed(1)} mL`
  return formatMoles(item.moles)
}

export function BenchPanel() {
  const snapshot = useLabStore((state) => state.snapshot)
  const extractCompound = useLabStore((state) => state.extractCompound)
  const extractWater = useLabStore((state) => state.extractWater)
  const returnBench = useLabStore((state) => state.returnBench)

  const [openKey, setOpenKey] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [testing, setTesting] = useState<{ label: string; speciesId: string; moles: number } | null>(
    null,
  )

  const bench = snapshot.bench
  const extractable = snapshot.extractable

  const takeAll = (item: ExtractableView) => {
    if (item.unit === 'mL') {
      extractWater(item.maxMl ?? 0)
    } else {
      extractCompound(item.key, item.maxMoles)
    }
    setOpenKey(null)
  }

  const openPartial = (item: ExtractableView) => {
    if (openKey === item.key) {
      setOpenKey(null)
      return
    }
    setOpenKey(item.key)
    setDraft(
      item.unit === 'mL'
        ? (item.maxMl ?? 0).toFixed(1)
        : (item.maxMoles * 1000).toFixed(1),
    )
  }

  const confirmPartial = (item: ExtractableView) => {
    const value = Number.parseFloat(draft)
    if (!Number.isFinite(value) || value <= 0) return
    if (item.unit === 'mL') {
      extractWater(Math.min(value, item.maxMl ?? 0))
    } else {
      extractCompound(item.key, Math.min(value / 1000, item.maxMoles))
    }
    setOpenKey(null)
  }

  const fillRatio = (item: ExtractableView, ratio: number) => {
    setDraft(
      item.unit === 'mL'
        ? ((item.maxMl ?? 0) * ratio).toFixed(1)
        : (item.maxMoles * 1000 * ratio).toFixed(1),
    )
  }

  return (
    <>
      <section className="card bench-card">
        <div className="card-head">
          <div>
            <p className="eyebrow">BENCH</p>
            <h2 className="card-title">实验台</h2>
          </div>
          <span className="bench-count">{bench.length} 件</span>
        </div>

        <div className="bench-section">
          <div className="bench-section-head">
            <span>箱里可取出的物质</span>
            <span className="bench-section-note">按化学式</span>
          </div>
          {extractable.length === 0 ? (
            <p className="bench-empty">箱里还没有能取出来的物质。</p>
          ) : (
            <div className="bench-list">
              {extractable.map((item) => (
                <div className="bench-row" key={item.key}>
                  <div className="bench-row-main">
                    <span
                      className="species-dot"
                      style={{ background: item.color }}
                      aria-hidden="true"
                    />
                    <div className="bench-main">
                      <div className="bench-line">
                        <span className="bench-formula">
                          <FormulaText formula={item.formula} />
                        </span>
                        <span className="bench-name">{item.name}</span>
                        {item.dissolved && item.ions ? (
                          <span className="bench-tag">溶于溶液</span>
                        ) : (
                          <span className="bench-tag">{PHASE_TAG[item.phase] ?? ''}</span>
                        )}
                      </div>
                      <div className="bench-meta">
                        <span>{limitText(item)}</span>
                        {item.dissolved && item.ions ? (
                          <span className="bench-ions">
                            ={' '}
                            {item.ions.map((ion, index) => {
                              const species = SPECIES_BY_ID[ion.speciesId]
                              const formula = species?.formula ?? ion.speciesId
                              return (
                                <span key={ion.speciesId}>
                                  {index > 0 ? ' + ' : ''}
                                  {ion.count > 1 ? ion.count : ''}
                                  <FormulaText formula={formula} charge={species?.charge ?? 0} />
                                </span>
                              )
                            })}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="bench-action"
                      onClick={() => takeAll(item)}
                    >
                      取出
                    </button>
                    <button
                      type="button"
                      className={openKey === item.key ? 'bench-caret is-open' : 'bench-caret'}
                      aria-label="取出一定量"
                      onClick={() => openPartial(item)}
                    >
                      ▾
                    </button>
                  </div>

                  {openKey === item.key ? (
                    <div className="bench-partial">
                      <input
                        className="bench-input"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step={item.unit === 'mL' ? 0.5 : 0.5}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        aria-label="取出量"
                      />
                      <span className="bench-unit">{item.unit}</span>
                      <button type="button" className="bench-chip" onClick={() => fillRatio(item, 0.5)}>
                        ½
                      </button>
                      <button type="button" className="bench-chip" onClick={() => fillRatio(item, 0.25)}>
                        ¼
                      </button>
                      <button
                        type="button"
                        className="bench-confirm"
                        onClick={() => confirmPartial(item)}
                      >
                        确认取出
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bench-section">
          <div className="bench-section-head">
            <span>实验台上</span>
            <span className="bench-section-note">取出来备用</span>
          </div>
          {bench.length === 0 ? (
            <p className="bench-empty">还没有取出任何东西。取出的物质会放在这里。</p>
          ) : (
            <div className="bench-list">
              {bench.map((item) => (
                <div className="bench-row is-bench" key={item.key}>
                  <div className="bench-row-main">
                    <span
                      className="species-dot"
                      style={{ background: item.color }}
                      aria-hidden="true"
                    />
                    <div className="bench-main">
                      <div className="bench-line">
                        <span className="bench-formula">
                          <FormulaText formula={item.formula} />
                        </span>
                        <span className="bench-name">{item.name}</span>
                      </div>
                      <div className="bench-meta">
                        <span>{benchAmountText(item)}</span>
                      </div>
                    </div>
                    {item.phase === 'g' && item.speciesId ? (
                      <button
                        type="button"
                        className="bench-action is-ghost"
                        onClick={() =>
                          setTesting({
                            label: item.name,
                            speciesId: item.speciesId as string,
                            moles: item.moles,
                          })
                        }
                      >
                        检验
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="bench-action is-ghost"
                      onClick={() => returnBench(item.key)}
                    >
                      放回
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {testing ? (
        <GasTestModal
          gases={[{ speciesId: testing.speciesId, moles: testing.moles }]}
          vessel={snapshot.vessel}
          canAddLimewater={false}
          title={`检验取出的 ${testing.label}`}
          sampleLabel="实验台样品"
          limewaterDisabledHint="石灰水要加进箱里才起反应，先把气体放回玻璃立方体"
          note="检验的是实验台上这份样品：实验台相当于一个集气瓶，不会影响箱里的体系。"
          onClose={() => setTesting(null)}
        />
      ) : null}
    </>
  )
}
