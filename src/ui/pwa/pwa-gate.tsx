import { useEffect, useRef, useState, type ReactNode } from 'react'

/** 安装成功才挂载游戏；下载中的新版不能替换正在使用的完整版本。 */
export function PwaGate({ children }: { readonly children: ReactNode }) {
  const [ready, setReady] = useState(import.meta.env.DEV)
  const [failed, setFailed] = useState(!import.meta.env.DEV && !('serviceWorker' in navigator))
  const [waiting, setWaiting] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [switching, setSwitching] = useState(false)
  const registration = useRef<ServiceWorkerRegistration | null>(null)
  const accepted = useRef(false)

  useEffect(() => {
    if (import.meta.env.DEV) return
    if (!('serviceWorker' in navigator)) return
    let disposed = false
    const cleanups: (() => void)[] = []
    const onControllerChange = () => {
      if (accepted.current) window.location.reload()
      else if (navigator.serviceWorker.controller) {
        setReady(true)
        setFailed(false)
      }
    }
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
    const watch = (reg: ServiceWorkerRegistration) => {
      registration.current = reg
      if (reg.active && navigator.serviceWorker.controller) setReady(true)
      if (reg.waiting) setWaiting(true)
      const watchWorker = () => {
        const worker = reg.installing
        if (!worker) return
        const changed = () => {
          if (disposed) return
          if (worker.state === 'activated' && navigator.serviceWorker.controller) {
            setReady(true)
            setFailed(false)
          }
          if (worker.state === 'installed' && reg.active) {
            setWaiting(true)
            setDismissed(false)
          }
          if (worker.state === 'redundant' && !reg.active) setFailed(true)
        }
        worker.addEventListener('statechange', changed)
        cleanups.push(() => worker.removeEventListener('statechange', changed))
        changed()
      }
      reg.addEventListener('updatefound', watchWorker)
      cleanups.push(() => reg.removeEventListener('updatefound', watchWorker))
      watchWorker()
    }
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
        updateViaCache: 'none',
      })
      .then((reg) => {
        if (!disposed) watch(reg)
      })
      .catch(() => {
        if (!disposed) setFailed(true)
      })
    const checkUpdate = () => {
      if (document.visibilityState === 'visible') {
        void registration.current?.update().catch(() => undefined)
      }
    }
    window.addEventListener('online', checkUpdate)
    document.addEventListener('visibilitychange', checkUpdate)
    const timer = window.setInterval(checkUpdate, 60 * 60 * 1000)
    return () => {
      disposed = true
      cleanups.forEach((cleanup) => cleanup())
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      window.removeEventListener('online', checkUpdate)
      document.removeEventListener('visibilitychange', checkUpdate)
      window.clearInterval(timer)
    }
  }, [])

  const update = () => {
    const worker = registration.current?.waiting
    if (!worker) return
    accepted.current = true
    setSwitching(true)
    worker.postMessage({ type: 'SKIP_WAITING' })
  }

  return (
    <>
      {ready ? (
        children
      ) : (
        <main
          className="grid h-full place-content-center gap-5 bg-parchment px-8 text-center text-ink"
          aria-label="离线资源准备"
        >
          <h1 className="font-display text-3xl">三国·山河</h1>
          <p role="status">
            {failed
              ? '完整资源下载失败，请检查网络与可用存储后重试。'
              : '正在下载完整离线资源，准备完成后即可开始。'}
          </p>
          {!failed && <progress className="mx-auto w-64" aria-label="正在下载离线资源" />}
          <p className="text-sm text-ink-soft">首次准备需要联网，请保持页面打开。</p>
          {failed && (
            <button className="rounded border px-5 py-2" onClick={() => window.location.reload()}>
              重新下载
            </button>
          )}
        </main>
      )}
      {ready && waiting && !dismissed && (
        <aside
          role="dialog"
          aria-label="发现新版本"
          className="fixed inset-x-4 top-4 z-[1000] mx-auto max-w-lg rounded-lg border bg-parchment p-4 text-ink shadow-float"
        >
          <p>新版本已下载完成，更新将重新启动游戏。请先手动保存进度，更新后可从首页恢复游戏。</p>
          <div className="mt-3 flex gap-4">
            <button className="rounded border px-4 py-2" disabled={switching} onClick={update}>
              {switching ? '正在更新…' : '更新并重新开始'}
            </button>
            <button disabled={switching} onClick={() => setDismissed(true)}>
              稍后
            </button>
          </div>
        </aside>
      )}
      <small
        className="pointer-events-none fixed right-2 bottom-1 z-50 text-[10px] text-ink-soft opacity-70"
        aria-label="当前版本"
      >
        v{__APP_VERSION__} · {__APP_COMMIT__}
      </small>
    </>
  )
}
