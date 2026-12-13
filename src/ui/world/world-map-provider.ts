import {
  createElement,
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { createShanheMap, type MapCallbacks, type ShanheMapModel } from './shanhe-map'

type WorldMap = ReturnType<typeof createShanheMap>
const idleCallbacks: MapCallbacks = { select() {}, dismiss() {}, error() {} }

function mapLifecycle() {
  let staging: HTMLDivElement | null = null
  let view: WorldMap | null = null
  return {
    setStaging(element: HTMLDivElement | null) {
      staging = element
    },
    async prepare(model: ShanheMapModel) {
      if (!staging) return false
      if (!view) view = createShanheMap(staging, model, idleCallbacks)
      const current = view
      current.setActive(false)
      const ok = await current.prepare(model)
      if (!ok && view === current) {
        current.destroy()
        view = null
      }
      return ok
    },
    attach(host: HTMLElement, model: ShanheMapModel, callbacks: MapCallbacks) {
      if (!view) view = createShanheMap(host, model, callbacks)
      else view.attach(host, callbacks)
      view.update(model)
      return view
    },
    release(current: WorldMap) {
      if (view !== current) return
      view.setActive(false)
      if (staging) view.attach(staging, idleCallbacks)
      else {
        view.destroy()
        view = null
      }
    },
    reset() {
      view?.destroy()
      view = null
    },
  }
}

const WorldMapContext = createContext<ReturnType<typeof mapLifecycle> | null>(null)

/** 只持有可复用的渲染资源；预热输入为静态摘要，正式对局仍只由 SDK 持有。 */
export function WorldMapProvider({ children }: { children: ReactNode }) {
  const [lifecycle] = useState(mapLifecycle)
  useEffect(() => () => lifecycle.reset(), [lifecycle])
  return createElement(
    WorldMapContext.Provider,
    { value: lifecycle },
    createElement('div', {
      ref: (element: HTMLDivElement | null) => {
        lifecycle.setStaging(element)
      },
      'aria-hidden': true,
      inert: true,
      style: { position: 'fixed', inset: 0, opacity: 0, pointerEvents: 'none' },
    }),
    children
  )
}

export function useWorldMap() {
  const lifecycle = useContext(WorldMapContext)
  if (!lifecycle) throw new Error('WorldMapProvider is missing')
  return lifecycle
}
