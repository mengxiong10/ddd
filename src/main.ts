import '@pixi/layout'
import { Application, Container, RendererType } from 'pixi.js'
import { SHANHE_ART } from './view/assets/registry'
import { mountViewport } from './view/viewport'
import { watchUpdates } from './view/pwa'
import { createClient } from './view/app'

const app = new Application()
async function boot() {
  await app.init({
    preference: 'webgl',
    background: 0xeee5ce,
    antialias: true,
    autoDensity: false,
    resolution: devicePixelRatio,
  })
  if (app.renderer.type !== RendererType.WEBGL) throw new Error('需要 WebGL')
  // Keep the initial backing size from widening the mobile viewport during font loading.
  app.canvas.style.position = 'fixed'
  document.body.append(app.canvas)
  await Promise.allSettled(
    [
      ['Shanhe', SHANHE_ART.uiSerif],
      ['Calligraphy', SHANHE_ART.calligraphy],
    ].map(async ([name, url]) => {
      const font = new FontFace(name!, `url("${url}")`)
      document.fonts.add(await font.load())
    })
  )
  const gameLayer = app.stage.addChild(new Container())
  const client = createClient(gameLayer, app.renderer)
  const resizePwa = watchUpdates(app.stage, gameLayer)
  const unmount = mountViewport(app, (width, height) => {
    client.resize(width, height)
    resizePwa(width, height)
  })
  // Capture before Pixi dispatches to the new field. The browser's synthesized
  // mouse event must not move focus back to the canvas after a touch.
  const blurInput = () => {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
  }
  document.addEventListener('pointerdown', blurInput, true)
  app.canvas.addEventListener('mousedown', (event) => event.preventDefault())
  import.meta.hot?.dispose(() => {
    document.removeEventListener('pointerdown', blurInput, true)
    unmount()
    client.destroy()
    app.destroy(true, { children: true })
  })
}
void boot().catch((error) => {
  console.error(error)
  if (window.confirm('游戏初始化失败，请确认浏览器支持 WebGL。重新加载？')) location.reload()
})
