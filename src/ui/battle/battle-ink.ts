import type Phaser from 'phaser'

// 共用笔触与渐变纹理，Canvas 和 WebGL 都按同一张底图绘制。
const brush = new Path2D(
  'M1 21L10 10 5 8 54 4 44 1 94 3 89 8 100 9 96 17 98 31 94 46 99 39 95 74 98 70 93 88 96 91 54 95 64 99 6 96 14 91 0 93 6 75 2 79 6 47 0 56 5 20Z'
)
const symbols: Record<string, string> = {
  home: 'M12 2v5m0 10v5M2 12h5m10 0h5M12 4a8 8 0 1 0 .01 0M9 12l3-3 3 3-3 3z',
  overview:
    'M3 21l6-6m-4-2 6 6M8 14L17 4l4-1-1 5-10 9M4 3l4 1 3 4-3 3-4-4zM16 13l5 5-3 3-5-5M14 20l6-6',
  settings: 'M5 22V2m0 2c6-4 8 5 16 1l-4 5 3 4c-6 4-10-5-15-1',
  attack: 'M3 21l6-6m-4-2 6 6M8 14L17 4l4-1-1 5-10 9',
  cast: 'M11 21L2 9Q12-3 22 9L11 21zM7 6l4 15 6-15M12 4l-1 17',
  rest: 'M3 12h18v3H3zM5 15v5m14-5v5M6 12V7h5q4 0 4 5M5 6a2 2 0 1 0 .01 0',
  cancel: 'M10 5l-7 7 7 7M4 12h11q6 0 6 7',
}

export function createHudTextures(scene: Phaser.Scene) {
  for (const [key, path] of Object.entries(symbols)) {
    const texture = scene.textures.createCanvas('hud-' + key, 72, 72)!
    const ctx = texture.context
    ctx.scale(3, 3)
    ctx.strokeStyle = '#ebcb88'
    ctx.lineWidth = 1.65
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.stroke(new Path2D(path))
    texture.refresh()
  }
  const surfaces = {
    jade: ['#082e2efc', '#154b47f5', '#204844f5'],
    fade: ['#092927f7', '#103733ef', '#10373300'],
    selection: ['#ddcc8644', '#ddcc8600'],
    tool: ['#0c2929ed', '#0a2f2d', '#143b33ed'],
    primary: ['#b48342', '#ffe4a0', '#c4904b'],
  }
  for (const [key, colors] of Object.entries(surfaces)) {
    const texture = scene.textures.createCanvas('hud-' + key, 512, 144)!
    const ctx = texture.context
    ctx.scale(5.12, 1.44)
    const gradient = ctx.createLinearGradient(0, 0, 100, 0)
    colors.forEach((color, i) =>
      gradient.addColorStop(key === 'fade' && i === 1 ? 0.76 : i / (colors.length - 1), color)
    )
    ctx.fillStyle = gradient
    if (key === 'primary' || key === 'tool') ctx.fill(brush)
    else ctx.fillRect(0, 0, 100, 100)
    texture.refresh()
  }
}
