import { Container, Graphics } from 'pixi.js'
import type { FeedbackMessage } from '../../ui/feedback/messages'
import { paper, shade } from '../widgets/paper'
import { label } from '../widgets/text'
import { portrait } from '../widgets/portrait'
import { campaignCard } from './campaign'

export function drawMessage(
  notices: Container,
  width: number,
  height: number,
  message: FeedbackMessage,
  advance: () => void
) {
  shade(notices, width, height, advance, message.campaignCity ? 0.45 : 0.01)
  if (message.campaignCity) {
    campaignCard(notices, width, height, message.campaignCity, message.text).on(
      'pointertap',
      advance
    )
    return
  }
  const w = message.speaker ? Math.min(width - 24, 650) : Math.min(width - 36, 610)
  if (message.speaker) {
    const portraitSize = Math.min(228, Math.max(120, height * 0.28))
    const padding = height <= 500 ? 10 : 20
    const fontSize = Math.min(21, Math.max(16, width * 0.015))
    const nameSize = Math.min(36, Math.max(24, height * 0.045))
    const text = label(notices, message.text, 0, 0, fontSize)
    text.anchor.set(0, 0)
    text.style.wordWrap = true
    text.style.breakWords = true
    text.style.wordWrapWidth = w - portraitSize - 28
    text.style.lineHeight = fontSize * 1.6
    const h = padding * 2 + nameSize + 6 + text.height
    const card = paper(notices, (width - w) / 2, height - h - 14, w, h)
    card.on('pointertap', advance)
    portrait(card, message.speaker.id, 0, h - portraitSize, portraitSize)
    const name = label(card, message.speaker.name, portraitSize, padding, nameSize, 0xf6d38a)
    name.anchor.set(0, 0)
    const lineStart = portraitSize + name.width + 15
    if (lineStart < w - 28) {
      card.addChild(
        new Graphics()
          .moveTo(lineStart, padding + nameSize / 2)
          .lineTo(w - 28, padding + nameSize / 2)
          .stroke({ width: 1, color: 0xc6a364, alpha: 0.7 })
      )
    }
    card.addChild(text)
    text.position.set(portraitSize, padding + nameSize + 6)
  } else {
    const h = 96
    const card = paper(notices, (width - w) / 2, height - h - 24, w, h)
    card.on('pointertap', advance)
    const text = label(card, message.text, w / 2, h / 2, 18)
    text.style.wordWrap = true
    text.style.breakWords = true
    text.style.wordWrapWidth = w - 44
    text.style.align = 'center'
    if (text.height > h - 12) text.scale.set((h - 12) / text.height)
  }
}
