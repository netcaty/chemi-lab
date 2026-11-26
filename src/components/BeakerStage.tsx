import { useEffect, useRef, useState } from 'react'
import { formatMoles } from '../domain/stageLabels'
import { SceneRenderer } from '../render/scene'
import { SCENE_HEIGHT, SCENE_WIDTH, sceneTransform } from '../render/theme'
import { engine } from '../state/engineInstance'
import { useLabStore } from '../state/labStore'
import { FormulaText } from './FormulaText'
import { OperationBar } from './OperationBar'
import { StageLabels } from './StageLabels'

/** 场景缩得太小时标注文字会挤成一团，此时只保留画布 */
const MIN_LABEL_SCALE = 0.62

const VIEW_LABEL: Record<string, string> = {
  reaction: '关注反应',
  operation: '关注操作',
  micro: '微观粒子',
}

interface SceneBox {
  scale: number
  offsetX: number
  offsetY: number
}

export function BeakerStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<SceneRenderer | null>(null)
  const [scene, setScene] = useState<SceneBox>({ scale: 1, offsetX: 0, offsetY: 0 })

  const view = useLabStore((state) => state.view)
  const macroView = useLabStore((state) => state.macroView)
  const paused = useLabStore((state) => state.paused)
  const snapshot = useLabStore((state) => state.snapshot)
  const setView = useLabStore((state) => state.setView)

  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return

    const renderer = new SceneRenderer(canvas, engine)
    rendererRef.current = renderer
    renderer.setView(useLabStore.getState().view)

    const resize = () => {
      const rect = wrap.getBoundingClientRect()
      renderer.resize(rect.width, rect.height, window.devicePixelRatio || 1)
      const box = sceneTransform(rect.width, rect.height, 1)
      setScene((prev) =>
        Math.abs(prev.scale - box.scale) < 0.001 &&
        Math.abs(prev.offsetX - box.offsetX) < 0.5 &&
        Math.abs(prev.offsetY - box.offsetY) < 0.5
          ? prev
          : { scale: box.scale, offsetX: box.offsetX, offsetY: box.offsetY },
      )
    }
    resize()

    const observer = new ResizeObserver(resize)
    observer.observe(wrap)
    renderer.start()

    return () => {
      observer.disconnect()
      renderer.stop()
      rendererRef.current = null
    }
  }, [])

  useEffect(() => {
    rendererRef.current?.setView(view)
  }, [view])

  const active = snapshot.activeReaction
  const status = paused
    ? '已暂停'
    : active
      ? '反应进行中'
      : snapshot.contents.length > 0
        ? '观察中'
        : '待机'
  const statusClass = paused
    ? 'is-paused'
    : active
      ? 'is-live'
      : snapshot.contents.length > 0
        ? 'is-observing'
        : 'is-idle'
  const isMacro = view !== 'micro'

  const solidOnly = snapshot.volumeMl < 0.5 && snapshot.contents.length > 0

  const hint =
    view === 'reaction'
      ? '点击左侧试剂加入玻璃立方体，气体与固体都能放进去'
      : view === 'operation'
        ? snapshot.gasMoles > 1e-4
          ? '气体留在玻璃立方体里，烧杯只演示溶液部分的实验操作'
          : solidOnly
            ? '固体实验请在「关注反应」的玻璃立方体里演示，烧杯只演示溶液操作'
            : '装置已按实验规范摆放，加试剂时注意沿壁倾倒与滴管悬空'
        : '粒子是教学示意，颜色与种类与宏观体系保持同步'

  const legend = [...snapshot.contents]
    .filter((entry) => entry.moles > 1e-7)
    .sort((a, b) => b.moles - a.moles)
    .slice(0, 8)

  return (
    <div className="stage-shell">
      <div className="stage-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="stage-canvas"
          role="img"
          aria-label={
            view === 'micro'
              ? '微观粒子视图'
              : view === 'operation'
                ? '关注操作的实验装置视图'
                : '关注反应的玻璃立方体视图'
          }
        />

        {isMacro && scene.scale >= MIN_LABEL_SCALE ? (
          <div
            className={view === 'operation' ? 'stage-label-layer is-operation' : 'stage-label-layer'}
            style={{
              width: SCENE_WIDTH,
              height: SCENE_HEIGHT,
              transform: `translate(${scene.offsetX}px, ${scene.offsetY}px) scale(${scene.scale})`,
            }}
          >
            <StageLabels snapshot={snapshot} />
          </div>
        ) : null}
      </div>

      <OperationBar />

      <div className="stage-badge">
        <span
          className={
            view === 'micro'
              ? 'stage-badge-dot is-micro'
              : view === 'operation'
                ? 'stage-badge-dot is-operation'
                : 'stage-badge-dot'
          }
        />
        {VIEW_LABEL[view]}
      </div>

      <div className={`stage-status ${statusClass}`}>
        <span className="status-dot" />
        {status}
      </div>

      {active && isMacro ? (
        <div className="stage-caption">
          <span className="stage-caption-label">
            {view === 'operation' ? '操作中' : '反应中'}
          </span>
          <span className="stage-caption-text">{active.reaction.phenomenon}</span>
        </div>
      ) : null}

      {view === 'micro' ? (
        <aside className="micro-legend" aria-label="粒子图例">
          <div className="micro-legend-head">
            <span>粒子图例</span>
            <span className="micro-legend-note">按物质的量缩放</span>
          </div>
          {legend.length === 0 ? (
            <p className="micro-legend-empty">加入试剂后显示离子与分子</p>
          ) : (
            <div className="micro-legend-list">
              {legend.map(({ species, moles }) => (
                <div className="micro-legend-item" key={species.id} title={species.name}>
                  <span
                    className="micro-legend-dot"
                    style={{ background: species.color }}
                    aria-hidden="true"
                  />
                  <span className="micro-legend-formula">
                    <FormulaText formula={species.formula} charge={species.charge} />
                  </span>
                  <span className="micro-legend-amount">{formatMoles(moles)}</span>
                </div>
              ))}
            </div>
          )}
        </aside>
      ) : null}

      <div className="stage-readouts">
        <span className="readout-chip">
          <span className="readout-label">液体</span>
          <strong>{snapshot.volumeMl.toFixed(0)}</strong>
          <span className="readout-unit">mL</span>
        </span>
        {snapshot.gasMoles > 1e-4 ? (
          <span className="readout-chip">
            <span className="readout-label">气压</span>
            <strong>{snapshot.pressureKPa.toFixed(0)}</strong>
            <span className="readout-unit">kPa</span>
          </span>
        ) : null}
        <span className="readout-chip">
          <span className="readout-label">温度</span>
          <strong>{snapshot.temperatureC.toFixed(1)}</strong>
          <span className="readout-unit">°C</span>
        </span>
        {/* 干烧体系里没有溶液，pH 读数没有意义 */}
        {solidOnly ? null : (
          <span className="readout-chip">
            <span className="readout-label">pH</span>
            <strong>{snapshot.ph.toFixed(1)}</strong>
          </span>
        )}
      </div>

      <div className="stage-bottom">
        <span className="stage-hint">{hint}</span>
        <button
          type="button"
          className="stage-cta"
          onClick={() => setView(view === 'micro' ? macroView : 'micro')}
        >
          {view === 'micro'
            ? `回到${macroView === 'operation' ? '关注操作' : '关注反应'}`
            : '看微观粒子'}
          <span aria-hidden="true">{view === 'micro' ? '↩' : '→'}</span>
        </button>
      </div>
    </div>
  )
}
