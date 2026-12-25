import { Container } from 'pixi.js'
import { draftToAction } from '../../ui/world/command-draft'
import { amountField } from '../widgets/amount'
import { clear } from '../widgets/container'
import { confirmButton, option } from '../widgets/button'
import { label } from '../widgets/text'
import type { FormContext } from './form'

export function drawAmount(
  { game, body, cityId, draft, w, h, submit, fire }: FormContext,
  start: number
) {
  const query = game.query
  const city = game.getSnapshot().cities[cityId]!
  const font = h < 420 ? 14 : 16
  const bottom = h - 12
  const top = start
  if (draft.command === 'transport') {
    const transport = { food: 0, gold: 0, troops: 0 }
    const limits = {
      food: city.food,
      gold: query.commandGoldAvailable(cityId, 'transport'),
      troops: city.reserveTroops,
    }
    const rowHeight = Math.min(68, (bottom - top - 44) / 3)
    ;(
      [
        ['food', '粮'],
        ['gold', '金'],
        ['troops', '兵'],
      ] as const
    ).forEach(([key, title], i) => {
      label(body, title, 38, top + i * rowHeight + 22, font)
      label(body, `上限 ${limits[key]}`, w - 83, top + i * rowHeight + 22, 13, 0xc6e4d8, 110)
      body
        .addChild(
          amountField(w - 224, 0, limits[key], transport[key], (n) => {
            transport[key] = n
          })
        )
        .position.set(72, top + i * rowHeight)
    })
    confirmButton(body, '输送', w / 2 - 90, bottom - 40, 180, 40, () => {
      const action = draftToAction({ ...draft, ...transport })
      if (action) fire(action)
    })
    return
  }
  const fields = body.addChild(new Container())
  const text = (value: string, y: number) => label(fields, value, w / 2, y, font, 0xc6e4d8, w - 44)
  let mode: 'buy' | 'sell' = 'buy'
  let amount = 0
  const trading = draft.awaiting === 'trade-args'
  const render = () => {
    clear(fields)
    let top = start
    const min = draft.command === 'recruit' ? 1 : 0
    const max = trading
      ? mode === 'buy'
        ? query.buyMaxFood(cityId)
        : city.food
      : draft.command === 'recruit'
        ? query.recruitMaxTroops(cityId)
        : draft.officerId === undefined
          ? 0
          : query.allocateMaxTroops(draft.officerId)
    amount = trading ? Math.max(min, Math.min(max, amount)) : Math.max(min, max)
    if (trading) {
      option(
        fields,
        '买入',
        24,
        top,
        100,
        40,
        () => {
          mode = 'buy'
          render()
        },
        mode === 'buy'
      )
      option(
        fields,
        '卖出',
        132,
        top,
        100,
        40,
        () => {
          mode = 'sell'
          render()
        },
        mode === 'sell'
      )
      top += 48
    }
    text(
      `${trading ? `可${mode === 'buy' ? '买' : '卖'}` : '可用'}上限 ${max}${trading ? ` · 每粮${mode === 'buy' ? '买入' : '卖出'} ${query.tradePrices()[mode]} 金` : ''}`,
      top + 12
    )
    top += 32
    if (!trading) {
      text(draft.command === 'recruit' ? '征兵人数' : '分配兵力', top + 12)
      top += 28
    }
    const submitY = Math.max(top + 52, bottom - 42)
    const submitLabel = () =>
      `${trading ? (mode === 'buy' ? '确定买入' : '确定卖出') : draft.command === 'recruit' ? '确定征兵' : '确定分配'}（${amount}）`
    const submitButton = confirmButton(
      fields,
      submitLabel(),
      w / 2 - 135,
      submitY,
      270,
      40,
      () => {
        if (trading && amount < 1) return
        submit(trading ? { slot: 'trade-args', mode, amount } : { slot: 'amount', amount })
      },
      !trading || amount >= 1
    )
    const field = amountField(w - 72, min, max, amount, (n) => {
      amount = n
      // Keep the native input focused while the amount changes.
      submitButton.update(submitLabel(), !trading || amount >= 1)
    })
    fields.addChild(field).position.set(36, top)
  }
  render()
}
