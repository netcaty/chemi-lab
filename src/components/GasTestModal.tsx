import { useEffect, useState } from 'react'
import { sound } from '../audio/sound'
import {
  GAS_TESTS,
  runGasTest,
  type GasSample,
  type GasTestId,
  type GasTestResult,
} from '../domain/gasTests'
import { useLabStore } from '../state/labStore'
import { FormulaText } from './FormulaText'

interface GasTestModalProps {
  /** 箱里此刻实际存在的气体 */
  gases: GasSample[]
  vessel: 'cube' | 'beaker'
  /** 烧杯满了就加不进石灰水 */
  canAddLimewater: boolean
  /** 检验对象的名字：箱内 / 实验台样品 */
  title?: string
  sampleLabel?: string
  note?: string
  limewaterDisabledHint?: string
  onClose: () => void
}

function GasTestIcon({ id }: { id: GasTestId }) {
  if (id === 'splint') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M4 21 17 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="18" cy="5" r="2.4" fill="#E5A13B" />
        <circle cx="18" cy="5" r="4.2" fill="#E5A13B" opacity="0.2" />
      </svg>
    )
  }
  if (id === 'limewater') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M8 3h8M9 3v15a3 3 0 0 0 6 0V3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path d="M9.4 12h5.2v3.2a2.6 2.6 0 0 1-5.2 0V12Z" fill="currentColor" opacity="0.25" />
        <circle cx="11" cy="14" r="0.8" fill="currentColor" opacity="0.55" />
        <circle cx="13" cy="16" r="0.7" fill="currentColor" opacity="0.45" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 2.5c2.6 4 5.2 6.5 5.2 10.2a5.2 5.2 0 0 1-10.4 0c0-2.3 1.3-4.6 2.8-6.2.3 1.4 1.1 2.3 2 2.8.7-2.2.6-4.2.4-6.8Z"
        fill="currentColor"
      />
      <path
        d="M12 10.5c1.3 1.7 2.1 2.4 2.1 4a2.1 2.1 0 0 1-4.2 0c0-1.1.8-2.3 2.1-4Z"
        fill="#FFF4D8"
        opacity="0.85"
      />
    </svg>
  )
}

function formatSampleMoles(moles: number): string {
  const mmol = moles * 1000
  if (mmol >= 10) return `${mmol.toFixed(0)} mmol`
  if (mmol >= 1) return `${mmol.toFixed(1)} mmol`
  return `${mmol.toFixed(2)} mmol`
}

export function GasTestModal({
  gases,
  vessel,
  canAddLimewater,
  title = '检验箱内气体',
  sampleLabel = '箱内',
  note = '检验的对象是箱里此刻的体系：燃烧剩下的氧气、生成的二氧化碳、残留的一氧化碳，都会被如实读到。',
  limewaterDisabledHint,
  onClose,
}: GasTestModalProps) {
  const [result, setResult] = useState<GasTestResult | null>(null)
  const totalMoles = gases.reduce((sum, gas) => sum + gas.moles, 0)
  const empty = gases.length === 0

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  const chooseTest = (testId: GasTestId) => {
    const option = GAS_TESTS.find((test) => test.id === testId)
    if (!option) return

    // 加试剂的检验不在弹窗里下结论：把试剂送进箱里，让反应自己发生，
    // 浑浊、沉淀、方程式都由引擎给出。
    if (option.kind === 'reagent' && option.reagentId) {
      if (!canAddLimewater) return
      const store = useLabStore.getState()
      if (store.soundEnabled) {
        sound.unlock()
        sound.playAdd('pour')
      }
      store.addReagent(option.reagentId)
      onClose()
      return
    }

    const next = runGasTest(testId as 'splint' | 'ignite', gases)
    setResult(next)
    if (useLabStore.getState().soundEnabled) {
      sound.unlock()
      sound.playGasTest(next.effect, next.success)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="gas-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gas-test-title"
      >
        <div className="gas-modal-head">
          <div>
            <p className="eyebrow">GAS TEST</p>
            <h2 id="gas-test-title" className="gas-modal-title">
              {title}
            </h2>
          </div>
          <button
            type="button"
            className="gas-modal-close"
            onClick={onClose}
            aria-label="关闭气体检验"
          >
            ×
          </button>
        </div>

        <p className="gas-modal-sub">
          木条和火焰只是伸进去看一眼；石灰水会真的加进箱里，用反应说话。
        </p>

        {empty ? (
          <div className="gas-empty">
            <p className="gas-empty-title">
              {vessel === 'beaker' ? '气体已经逸出' : '箱里没有气体'}
            </p>
            <p className="gas-empty-text">
              {vessel === 'beaker'
                ? '敞口烧杯里的气体产物会直接跑掉，检验要在密闭的玻璃立方体里做——切到「关注反应」再试。'
                : '先在箱里生成气体，或者充入一瓶气体试剂，再来检验。'}
            </p>
          </div>
        ) : (
          <div className="gas-sample">
            <span className="gas-sample-dot" aria-hidden="true" />
            {sampleLabel} {gases.length} 种气体 · 共 {formatSampleMoles(totalMoles)}
          </div>
        )}

        {result ? (
          <div
            className={`gas-result ${result.success ? 'is-success' : 'is-fail'}`}
            aria-live="polite"
          >
            <div className={`gas-result-visual effect-${result.effect}`} aria-hidden="true">
              {result.effect === 'glow' ? <span className="test-splint" /> : null}
              {result.effect === 'dim' ? <span className="test-splint is-dim" /> : null}
              {result.effect === 'milky' ? (
                <span className="test-tube">
                  <span className="test-liquid" />
                </span>
              ) : null}
              {result.effect === 'flame' ? <span className="test-flame" /> : null}
              {result.effect === 'none' ? <span className="test-none">?</span> : null}
            </div>
            <div className="gas-result-copy">
              <h3 className="gas-result-title">{result.title}</h3>
              <p className="gas-result-text">{result.detail}</p>
              {result.success && result.gasFormula ? (
                <div className="gas-result-formula">
                  检出：
                  <FormulaText formula={result.gasFormula} />
                  {result.gasName ? <span> · {result.gasName}</span> : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : empty ? null : (
          <div className="gas-test-grid">
            {GAS_TESTS.map((test, index) => {
              const disabled = test.kind === 'reagent' && !canAddLimewater
              return (
                <button
                  key={test.id}
                  type="button"
                  className="gas-test-option"
                  onClick={() => chooseTest(test.id)}
                  autoFocus={index === 0}
                  disabled={disabled}
                  title={
                    disabled
                      ? limewaterDisabledHint ?? '烧杯里快装不下了，先重置实验'
                      : undefined
                  }
                >
                  <span className={`gas-test-icon icon-${test.id}`}>
                    <GasTestIcon id={test.id} />
                  </span>
                  <span className="gas-test-option-text">
                    <span className="gas-test-name">
                      {test.name}
                      {test.kind === 'reagent' ? (
                        <em className="gas-test-kind">加入试剂</em>
                      ) : null}
                    </span>
                    <span className="gas-test-desc">{test.description}</span>
                  </span>
                  <span className="gas-test-arrow" aria-hidden="true">
                    →
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {result ? (
          <div className="gas-result-actions">
            <button type="button" className="gas-again" onClick={() => setResult(null)}>
              再试一种方法
            </button>
          </div>
        ) : null}

        <p className="gas-modal-note">{note}</p>
      </div>
    </div>
  )
}
