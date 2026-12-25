import { label } from './art'
import { Container, Graphics, BlurFilter } from 'pixi.js'
import { gameButton } from '../widgets/button'
export function drawCover(
  root: Container,
  width: number,
  height: number,
  reduceMotion: MediaQueryList,
  onStart: () => void,
  onLoad: () => void
) {
  let mist: Container | undefined, flock: Container | undefined
  function button(
    text: string,
    x: number,
    y: number,
    w: number,
    h: number,
    action: () => void,
    green = false
  ) {
    root.addChild(gameButton(text, w, h, action, green ? 'restore' : 'start')).position.set(x, y)
  }

  const titleX = width * 0.075,
    titleY = height * 0.1
  const titleSize = Math.min(62, height * 0.15)
  // The middle dot is deliberately smaller and tighter than the four title glyphs.
  ;['三', '国', '·', '山', '河'].forEach((char, i) => {
    const size = i === 2 ? titleSize * 0.6 : titleSize
    const y = titleY + titleSize * [0, 0.93, 1.85, 2.15, 3.08][i]!
    label(root, char, titleX + (titleSize - size) / 2, y, size)
  })
  label(root, '运\n筹\n天\n下\n·\n问\n鼎\n三\n国', titleX + width * 0.11, titleY + 14, 14)
  const sealX = titleX - 26,
    sealY = titleY + titleSize * 4.45
  root.addChild(
    new Graphics()
      .rect(sealX, sealY, 26, 48)
      .stroke({ color: 0x963b28, width: 1 })
      .rect(sealX + 3, sealY + 3, 20, 42)
      .stroke({ color: 0x963b28, width: 1 })
  )
  label(root, '山\n河', sealX + 5, sealY + 4, 14, 0x963b28)
  if (!reduceMotion.matches) {
    mist = new Container()
    const haze = new Graphics()
    for (const [x, y, w, h] of [
      [0.34, 0.47, 0.14, 0.025],
      [0.55, 0.42, 0.17, 0.035],
      [0.72, 0.6, 0.16, 0.04],
      [0.42, 0.64, 0.12, 0.025],
    ]) {
      haze
        .ellipse(width * x!, height * y!, width * w!, height * h!)
        .fill({ color: 0xfffbea, alpha: 0.17 })
    }
    haze.filters = [new BlurFilter({ strength: 12, quality: 3 })]
    mist.addChild(haze)
    root.addChild(mist)
    flock = new Container()
    ;[
      [0, 0, 1],
      [26, 9, 0.78],
      [49, 20, 0.6],
      [65, 4, 0.48],
    ].forEach(([x, y, scale]) => {
      const bird = new Graphics()
        .moveTo(-12, -4)
        .quadraticCurveTo(-4, -5, 0, 0)
        .quadraticCurveTo(4, -7, 12, -8)
        .quadraticCurveTo(5, -4, 1, 2)
        .lineTo(-1, 2)
        .quadraticCurveTo(-6, -3, -12, -4)
        .fill(0x2d271f)
      bird.position.set(x!, y!)
      bird.scale.set(scale!)
      flock!.addChild(bird)
    })
    flock.scale.set(Math.max(0.55, width / 1200))
    root.addChild(flock)
  }
  if (!matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) {
    root.addChild(
      new Graphics().rect(width - 222, 16, 186, 24).fill({ color: 0x251a10, alpha: 0.65 })
    )
    label(root, '从浏览器菜单安装到桌面', width - 129, 20, 12, 0xffefd2, true, false)
  }
  const bw = Math.min(330, Math.max(210, width * 0.25)),
    bh = Math.max(54, Math.min(76, height * 0.08))
  const bx = width - bw - width * 0.055,
    by = height - bh * 2 - Math.max(33, height * 0.06)
  label(root, '一卷山河 · 万里征途', bx + bw / 2, by - 31, 14, 0xf2e1ba, true)
  button('开局征途  ›', bx, by, bw, bh, () => {
    onStart()
  })
  button(
    '恢复游戏  ›',
    bx,
    by + bh + 8,
    bw,
    bh,
    () => {
      onLoad()
    },
    true
  )
  return { mist, flock }
}
