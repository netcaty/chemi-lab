import { useLabStore } from '../state/labStore'
import type { ViewMode } from '../state/labStore'

function BeakerIcon() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true">
      <path
        d="M4.2 2.4h9.6M5.6 2.6v8.9c0 2.1 1.3 3.6 3.4 3.6s3.4-1.5 3.4-3.6V2.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path d="M5.8 10.2c1.1-.7 2.1.6 3.2 0s2-.6 3 0v2.2c0 1.3-.9 2.2-3 2.2s-3.2-.9-3.2-2.2v-2.2Z" fill="currentColor" opacity="0.32" />
    </svg>
  )
}

function ApparatusIcon() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true">
      <path d="M2.6 2.2h2M3.6 2.2v13.4M2.4 15.6h6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M3.6 6.2h4.6" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M8.2 4.6h6.4l-1 4.4H9.2l-1-4.4Z" fill="currentColor" opacity="0.25" />
      <path d="M8.4 4.6h6.2l-.9 4.2H9.3L8.4 4.6Z" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M11.4 11.4c1.2 1.1 1.6 1.8 1.6 2.6a1.7 1.7 0 0 1-3.4 0c0-.8.4-1.5 1.8-2.6Z" fill="currentColor" opacity="0.55" />
    </svg>
  )
}

function ParticleIcon() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="5.2" cy="5.3" r="2.1" fill="currentColor" opacity="0.8" />
      <circle cx="12.4" cy="6.4" r="1.5" fill="currentColor" opacity="0.55" />
      <circle cx="7.4" cy="12.2" r="1.4" fill="currentColor" opacity="0.55" />
      <circle cx="13.1" cy="12.6" r="2.2" fill="currentColor" opacity="0.8" />
      <path d="M7.2 6.1 11 6.8M6 7.1l1 3.5M8.7 11.8l2.3.5" stroke="currentColor" strokeWidth="0.9" opacity="0.55" />
    </svg>
  )
}

const VIEWS = [
  {
    id: 'reaction' as ViewMode,
    label: '关注反应',
    title: '关注反应：仪器简化为容器，只看反应本身',
    icon: BeakerIcon,
  },
  {
    id: 'operation' as ViewMode,
    label: '关注操作',
    title: '关注操作：完整的实验装置与规范操作',
    icon: ApparatusIcon,
  },
  {
    id: 'micro' as ViewMode,
    label: '微观',
    title: '微观：粒子层面的离子与分子',
    icon: ParticleIcon,
  },
]

export function ViewToggle() {
  const view = useLabStore((state) => state.view)
  const setView = useLabStore((state) => state.setView)

  return (
    <div className="segmented view-toggle" role="group" aria-label="视图切换">
      {VIEWS.map((item) => {
        const Icon = item.icon
        const active = view === item.id
        return (
          <button
            key={item.id}
            type="button"
            className={active ? 'is-active' : ''}
            onClick={() => setView(item.id)}
            aria-pressed={active}
            title={item.title}
          >
            <Icon />
            <span>{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
