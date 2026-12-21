import { Portrait } from '../assets/officer-portrait'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useFeedback } from './provider'
import type { FeedbackItem } from './queue'
import { useGameSnapshot } from '../game-context'
import { officerPortrait } from '../assets/registry'
import type { FeedbackMessage } from './messages'
import { CampaignCard } from '../battle/campaign-card'
import '../world/shanhe-dialogs.css'

/** 每个队首单独挂载：台词与报告人只生成一次；多段报告全部结束才消费队列项。 */
function QueuedMessage({
  item,
}: {
  item: FeedbackItem & { messages: readonly FeedbackMessage[] }
}) {
  const { dismiss } = useFeedback()
  const { messages } = item
  const [index, setIndex] = useState(0)
  const cursor = useRef(0)
  const finished = useRef(false)
  const message = messages[index]
  const advance = useCallback(() => {
    // 旧段的计时回调或同一帧点击不得推进新段、重复消费。
    if (finished.current || cursor.current !== index) return
    if (index + 1 >= messages.length) {
      finished.current = true
      dismiss(item.id)
    } else {
      cursor.current = index + 1
      setIndex(index + 1)
    }
  }, [dismiss, index, item.id, messages.length])

  useEffect(() => {
    if (!message) {
      dismiss(item.id)
      return
    }
    const timer = window.setTimeout(advance, message.duration)
    const block = (event: Event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    let pressedOnMessage = false
    const pointerdown = (event: PointerEvent) => {
      pressedOnMessage = true
      block(event)
    }
    const click = (event: MouseEvent) => {
      block(event)
      // 打开消息的同一次地图点击可能在消息挂载后才触发 click，不应立即关闭消息。
      if (pressedOnMessage || event.detail === 0) advance()
      pressedOnMessage = false
    }
    const key = (event: KeyboardEvent) => {
      block(event)
      if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) advance()
    }
    // 在 window 捕获阶段阻断 Phaser、菜单、表单及强制弹窗的底层输入。
    window.addEventListener('pointerdown', pointerdown, true)
    window.addEventListener('pointerup', block, true)
    window.addEventListener('click', click, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('keyup', block, true)
    window.addEventListener('wheel', block, { capture: true, passive: false })
    window.addEventListener('touchmove', block, { capture: true, passive: false })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', pointerdown, true)
      window.removeEventListener('pointerup', block, true)
      window.removeEventListener('click', click, true)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('keyup', block, true)
      window.removeEventListener('wheel', block, true)
      window.removeEventListener('touchmove', block, true)
    }
  }, [advance, dismiss, item.id, message])

  if (!message) return null
  if (message.campaignCity)
    return createPortal(
      <div
        className="shanhe-message-layer grid place-items-center bg-[#201b14]/45"
        aria-label="军情提示"
      >
        <CampaignCard city={message.campaignCity} subtitle={message.text} />
      </div>,
      document.body
    )
  const speaker = message.speaker
  const action = item.payload.kind === 'issued' ? item.payload.action : null
  const tone =
    action?.type === 'campaign'
      ? 'march'
      : item.payload.kind === 'event' && item.payload.event.kind === 'search-recruited'
        ? 'welcome'
        : 'report'
  const portrait = speaker && officerPortrait(speaker.id)
  return createPortal(
    <div className="shanhe-message-layer" aria-label="消息提示">
      <section
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={`shanhe-message ${speaker ? 'is-report' : 'is-notice'}${item.payload.kind === 'failure' ? ' is-failure' : ''}`}
      >
        {speaker && (
          <div className="shanhe-message-speaker" data-tone={tone}>
            {portrait ? (
              <Portrait portrait={portrait} fit="cover" />
            ) : (
              <div className="shanhe-message-monogram" aria-hidden="true">
                {speaker.name[0]}
              </div>
            )}
            <strong className="shanhe-message-name">{speaker.name}</strong>
          </div>
        )}
        <p className="shanhe-message-text">{message.text}</p>
      </section>
    </div>,
    document.body
  )
}

/** 经营消息宿主；战斗中的提示继续由 Phaser 负责。 */
export function Toaster({ enabled = true }: { enabled?: boolean }) {
  const { feedback } = useFeedback()
  const head = feedback[0]
  const game = useGameSnapshot()
  if (!enabled || !head || !game) return null
  return <QueuedMessage key={head.id} item={head} />
}
