import { Container } from 'pixi.js'
import { clear } from './widgets/container'
import { label } from './widgets/text'
import { option, confirmButton } from './widgets/button'
import { dialog } from './widgets/dialog'

/** Installation never gates the first frame. Only the tab accepting an update reloads. */
export function watchUpdates(stage: Container, client: Container) {
  const layer = stage.addChild(new Container())
  let width = 0,
    height = 0,
    accepted = false
  let registration: ServiceWorkerRegistration | undefined,
    waiting: ServiceWorker | null = null
  function draw() {
    clear(layer)
    const version = label(
      layer,
      'v' + __APP_VERSION__ + (import.meta.env.DEV ? ' · ' + __APP_COMMIT__ : ''),
      width - 10,
      height - 9,
      10,
      0xf2e1ba
    )
    version.anchor.x = 1
    version.alpha = import.meta.env.DEV ? 0.85 : 0.55
    version.eventMode = 'none'
    client.interactiveChildren = !waiting
    if (!waiting) return
    const w = Math.min(width - 30, 540)
    const box = dialog(layer, width, height, w, 184)
    label(box, '新版本已下载完成', w / 2, 35, 22)
    label(
      box,
      '更新将重新启动游戏。请先手动保存进度，更新后可从首页恢复游戏。',
      w / 2,
      80,
      15,
      0xc6e4d8,
      w - 28
    )
    confirmButton(
      box,
      accepted ? '正在更新…' : '更新并重新开始',
      w / 2 - 35,
      116,
      211,
      45,
      () => {
        if (accepted || !waiting) return
        accepted = true
        waiting.postMessage({ type: 'SKIP_WAITING' })
        draw()
      },
      !accepted,
      'danger'
    )
    option(box, '稍后', w / 2 - 176, 116, 128, 45, () => {
      if (!accepted) {
        waiting = null
        draw()
      }
    })
  }
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (accepted) location.reload()
    })
    const base = import.meta.env.BASE_URL
    void navigator.serviceWorker
      .register(base + 'sw.js', { scope: base, updateViaCache: 'none' })
      .then((reg) => {
        registration = reg
        const check = () => {
          if (reg.waiting && reg.active) {
            waiting = reg.waiting
            draw()
          }
        }
        function watch() {
          reg.installing?.addEventListener('statechange', check)
          check()
        }
        reg.addEventListener('updatefound', watch)
        watch()
      })
      .catch((error) => console.warn('后台缓存不可用', error))
    const update = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => undefined)
    }
    window.addEventListener('online', update)
    document.addEventListener('visibilitychange', update)
    window.setInterval(update, 3600000)
  }
  return (w: number, h: number) => {
    width = w
    height = h
    draw()
  }
}
