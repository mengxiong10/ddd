import { Assets, Container, Graphics, NineSliceSprite, type Texture } from 'pixi.js'
import type { Game } from '../core'
import { listSaves, loadGame, saveGame, type SaveEntry, type SaveError } from '../saves'
import { SHANHE_ART } from '../ui/assets/registry'
import { portrait } from './widgets/portrait'
import { drawText, fitWidth } from './widgets/text'
import { clear } from './widgets/container'
import { confirmButton, loadButton, option, setEnabled } from './widgets/button'
import { closeButton, dialogTitle } from './widgets/dialog'
import { paper } from './widgets/paper'

const errors: Record<SaveError, string> = {
  unavailable: '无法访问或写入本地存档，请检查浏览器存储空间与权限后重试。',
  corrupt: '存档已损坏，无法读取。可在经营页覆盖此位置。',
  incompatible: '存档格式与当前版本不兼容，无法读取。',
  'not-ready': '请在正常经营且消息播放完毕后保存。',
  empty: '此位置暂无存档。',
  changed: '此存档位已在其他页面发生变化，请核对后重新选择。',
}
const savedAt = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
const names = { 1: '存档一', 2: '存档二', 3: '存档三' }

export function createSaveDialog(
  game: Game | null,
  mode: 'save' | 'load',
  onLoad: (game: Game) => void,
  onClose: () => void
) {
  const root = new Container()
  root.eventMode = 'static'
  const shade = new Graphics()
  root.addChild(shade)
  const panel = root.addChild(new Container())
  let scroll: Texture | undefined
  if (mode === 'load') {
    void Assets.load<Texture>(SHANHE_ART.scroll)
      .then((texture) => {
        if (root.destroyed) return
        scroll = texture
        draw()
      })
      .catch(() => undefined)
  }
  let entries = listSaves()
  let confirm: SaveEntry | null = null
  let message = ''
  let width = 640
  let height = 440
  function draw() {
    clear(panel)
    const compact = height <= 500
    const world = mode === 'save'
    const w = compact ? 600 : 680
    const rowHeight = compact ? 64 : 96
    const gap = compact ? 7 : 12
    const top = compact ? 62 : 91
    const h = confirm
      ? compact
        ? 238
        : 282
      : top +
        entries.length * rowHeight +
        (entries.length - 1) * gap +
        (compact ? 47 : 65) +
        (message ? 24 : 0)
    const scale = Math.max(0.01, Math.min(1, (width - 20) / w, (height - 16) / h))
    panel.scale.set(scale)
    panel.position.set((width - w * scale) / 2, (height - h * scale) / 2)
    const content = world ? paper(panel, 0, 0, w, h) : panel.addChild(new Container())
    if (!world) {
      if (scroll) {
        // Match the legacy border-image slices and the mobile border widths.
        const sx = (compact ? 10 : 12) / 45
        const sy = (compact ? 16 : 20) / 55
        const background = content.addChild(
          new NineSliceSprite({
            texture: scroll,
            width: w / sx,
            height: h / sy,
            leftWidth: 45,
            rightWidth: 45,
            topHeight: 55,
            bottomHeight: 55,
          })
        )
        background.scale.set(sx, sy)
      } else content.addChild(new Graphics().rect(0, 0, w, h).fill(0xe9d4a7))
    }
    const ink = world ? 0xf8f4dd : 0x3e3020
    const muted = world ? 0xc6e4d8 : 0x786348
    const text = (
      value: string,
      x: number,
      y: number,
      size: number,
      color = ink,
      center = false
    ) => {
      const node = drawText(content, value, x, y, {
        fontFamily: 'Shanhe, serif',
        fontSize: size,
        fill: color,
      })
      node.anchor.set(center ? 0.5 : 0, 0.5)
      return node
    }
    const title = confirm ? '覆盖存档' : world ? '保存游戏' : '恢复游戏'
    if (world) dialogTitle(content, title, 18, compact ? 28 : 36, w - 60, compact ? 22 : 28)
    else {
      const heading = text(title, w / 2, compact ? 35 : 49, compact ? 22 : 28, ink, true)
      heading.style.letterSpacing = (heading.style.fontSize as number) * 0.18
      heading.style.fontWeight = '600'
    }
    closeButton(content, w - 32, compact ? 32 : 38, onClose, ink)
    if (confirm) {
      text(`是否覆盖${names[confirm.slot]}？`, w / 2, h - 156, 18, ink, true)
      text(
        confirm.status === 'saved'
          ? `${confirm.lordName} · ${confirm.year}年 ${confirm.month}月`
          : '此位置已有无法读取的存档。',
        w / 2,
        h - 120,
        18,
        ink,
        true
      )
      text('原存档将被当前进度替换。', w / 2, h - 88, 14, muted, true)
      option(content, '取消', w / 2 - 132, h - 54, 120, 44, () => {
        confirm = null
        draw()
      })
      confirmButton(content, '确认覆盖', w / 2 + 12, h - 54, 120, 44, () => {
        if (confirm) write(confirm)
      })
      return
    }
    const inset = compact ? 28 : 34
    const portraitSize = compact ? 52 : 76
    entries.forEach((entry, i) => {
      const y = top + i * (rowHeight + gap)
      const middle = y + rowHeight / 2
      const row = content.addChild(new Graphics())
      if (world)
        row
          .moveTo(inset, y + rowHeight)
          .lineTo(w - inset, y + rowHeight)
          .stroke({ color: 0xbbdfd1, width: 1, alpha: 0.3 })
      else
        row
          .rect(inset, y, w - inset * 2, rowHeight)
          .fill({ color: 0xfff8e6, alpha: 0.3 })
          .stroke({ color: 0xa58b5f, width: 1 })
      const marker = text('卷', inset + 5 + portraitSize / 2, middle, 36, 0xa78b62, true)
      marker.alpha = 0.5
      if (entry.status === 'saved')
        portrait(
          content,
          entry.lordId,
          inset + 5,
          middle - portraitSize / 2,
          portraitSize,
          portraitSize,
          () => {
            marker.visible = false
          }
        )
      const x = inset + portraitSize + 16
      const line = entry.status === 'empty' ? middle : middle - 10
      const name = text(names[entry.slot], x, line, compact ? 15 : 17)
      name.style.fontWeight = '600'
      const summary =
        entry.status === 'saved'
          ? `${entry.lordName} · ${entry.year}年 ${entry.month}月`
          : entry.status === 'empty'
            ? '暂无存档'
            : entry.error === 'incompatible'
              ? '版本不兼容'
              : entry.error === 'unavailable'
                ? '存储不可用'
                : '存档损坏'
      text(summary, x + name.width + 14, line, compact ? 15 : 17)
      const buttonX = w - inset - 98
      if (entry.status !== 'empty') {
        const detail =
          entry.status === 'saved'
            ? `保存于 ${savedAt.format(new Date(entry.savedAt))}`
            : errors[entry.error]
        fitWidth(text(detail, x, middle + 12, compact ? 11 : 12, muted), buttonX - x - 12)
      }
      const press = () => choose(entry)
      if (!world) loadButton(content, buttonX, middle - 22, entry.status === 'saved', press)
      else if (entry.status === 'empty')
        confirmButton(content, '保存', buttonX, middle - 22, 86, 44, press)
      else
        setEnabled(
          option(content, '覆盖', buttonX, middle - 22, 86, 44, press),
          entry.status !== 'invalid' || entry.error !== 'unavailable'
        )
    })
    text(
      world ? '选择一个位置保存当前进度' : '选择存档，续写山河征途',
      w / 2,
      h - (compact ? 27 : 37) - (message ? 24 : 0),
      compact ? 12 : 13,
      muted,
      true
    )
    if (message)
      fitWidth(
        text(
          message,
          w / 2,
          h - 19,
          14,
          message.startsWith('已保存') ? 0x88cdb2 : world ? 0xffb69d : 0x8b3828,
          true
        ),
        w - 80
      )
  }
  function write(entry: SaveEntry) {
    if (!game) return
    const result = saveGame(entry.slot, game, entry.token)
    confirm = null
    entries = listSaves()
    message = result.ok ? `已保存至${names[entry.slot]}。` : errors[result.error]
    draw()
  }
  function choose(entry: SaveEntry) {
    message = ''
    if (mode === 'save') {
      if (entry.status === 'empty') write(entry)
      else {
        confirm = entry
        draw()
      }
    } else {
      const result = loadGame(entry.slot)
      if (result.ok) onLoad(result.value)
      else {
        entries = listSaves()
        message = errors[result.error]
        draw()
      }
    }
  }
  function refresh() {
    entries = listSaves()
    confirm = null
    message = ''
    draw()
  }
  function resize(w: number, h: number) {
    width = w
    height = h
    shade.clear().rect(0, 0, width, height).fill({ color: 0x201e16, alpha: 0.65 })
    shade.eventMode = 'static'

    draw()
  }
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && root.interactiveChildren) onClose()
  }
  shade.on('pointertap', () => {
    if (root.interactiveChildren) onClose()
  })
  window.addEventListener('keydown', key)
  window.addEventListener('storage', refresh)
  resize(width, height)
  return {
    root,
    resize,
    destroy() {
      window.removeEventListener('keydown', key)
      window.removeEventListener('storage', refresh)
      root.destroy({ children: true })
    },
  }
}
