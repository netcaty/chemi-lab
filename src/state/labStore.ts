import { create } from 'zustand'
import { sound } from '../audio/sound'
import { PRESETS_BY_ID } from '../domain/presets'
import type { LabSnapshot, OperationKind } from '../domain/types'
import { engine } from './engineInstance'

/** 关注反应 / 关注操作 / 微观粒子 */
export type ViewMode = 'reaction' | 'operation' | 'micro'
export type MacroView = 'reaction' | 'operation'

interface LabStore {
  snapshot: LabSnapshot
  view: ViewMode
  /** 记住上一次停留的宏观视图，从微观返回时用 */
  macroView: MacroView
  speed: number
  paused: boolean
  soundEnabled: boolean
  message: string | null
  activePresetId: string | null
  runningPreset: boolean
  addReagent: (reagentId: string) => void
  setView: (view: ViewMode) => void
  setOperation: (kind: OperationKind, on: boolean) => void
  setSpeed: (speed: number) => void
  togglePause: () => void
  toggleSound: () => void
  reset: () => void
  runPreset: (presetId: string) => void
  sync: () => void
  dismissMessage: () => void
}

let timers: ReturnType<typeof setTimeout>[] = []
let messageTimer: ReturnType<typeof setTimeout> | undefined

function clearTimers() {
  timers.forEach((timer) => clearTimeout(timer))
  timers = []
}

export const useLabStore = create<LabStore>((set, get) => {
  const showMessage = (message: string | null) => {
    if (messageTimer) clearTimeout(messageTimer)
    set({ message })
    if (message) {
      messageTimer = setTimeout(() => set({ message: null }), 3200)
    }
  }

  const sync = () => {
    set({
      snapshot: engine.getSnapshot(),
      speed: engine.state.speed,
      paused: engine.state.paused,
    })
  }

  return {
    snapshot: engine.getSnapshot(),
    view: 'reaction',
    macroView: 'reaction',
    speed: 1,
    paused: false,
    soundEnabled: true,
    message: null,
    activePresetId: null,
    runningPreset: false,

    addReagent: (reagentId) => {
      clearTimers()
      set({ activePresetId: null, runningPreset: false })
      if (get().soundEnabled) sound.unlock()
      const result = engine.addReagent(reagentId)
      if (!result.ok && get().soundEnabled) sound.playError()
      showMessage(result.ok ? null : result.message)
      sync()
    },

    setView: (view) => {
      // 容器形态跟着视图走：关注反应是密封的球形瓶，关注操作是敞口烧杯
      const macro = view === 'micro' ? get().macroView : view
      engine.setVessel(macro === 'reaction' ? 'sphere' : 'beaker')
      set((state) => ({
        view,
        macroView: view === 'micro' ? state.macroView : view,
      }))
      sync()
    },

    setOperation: (kind, on) => {
      if (get().soundEnabled) sound.unlock()
      engine.setOperation(kind, on)
      sync()
    },

    setSpeed: (speed) => {
      engine.setSpeed(speed)
      set({ speed: engine.state.speed })
    },

    togglePause: () => {
      engine.setPaused(!engine.state.paused)
      set({ paused: engine.state.paused })
    },

    toggleSound: () => {
      const enabled = !get().soundEnabled
      if (enabled) {
        sound.unlock()
        sound.setMuted(false)
        sound.playAdd('drop')
      } else {
        sound.setMuted(true)
      }
      set({ soundEnabled: enabled })
    },

    reset: () => {
      clearTimers()
      engine.reset()
      set({
        speed: 1,
        paused: false,
        activePresetId: null,
        runningPreset: false,
        message: null,
      })
      sync()
    },

    runPreset: (presetId) => {
      const preset = PRESETS_BY_ID[presetId]
      if (!preset) return
      clearTimers()
      if (get().soundEnabled) sound.unlock()
      engine.reset()
      engine.setSpeed(1)
      engine.setPaused(false)
      if (preset.view) {
        engine.setVessel(preset.view === 'reaction' ? 'sphere' : 'beaker')
      }
      set({
        speed: 1,
        paused: false,
        activePresetId: presetId,
        runningPreset: true,
        message: null,
        ...(preset.view ? { view: preset.view, macroView: preset.view } : {}),
      })
      sync()

      let elapsed = 0
      preset.steps.forEach((step, index) => {
        elapsed += step.delayMs
        const timer = setTimeout(() => {
          if (step.operation) {
            engine.setOperation(step.operation, true)
          } else if (step.reagentId) {
            const result = engine.addReagent(step.reagentId)
            if (!result.ok) {
              showMessage(result.message)
            }
          }
          sync()
          if (index === preset.steps.length - 1) {
            const finishTimer = setTimeout(() => {
              if (get().activePresetId === presetId) {
                set({ runningPreset: false, activePresetId: null })
              }
            }, 2400)
            timers.push(finishTimer)
          }
        }, elapsed)
        timers.push(timer)
      })
    },

    sync,

    dismissMessage: () => {
      if (messageTimer) clearTimeout(messageTimer)
      set({ message: null })
    },
  }
})
