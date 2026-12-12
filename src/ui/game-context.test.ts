import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { expect, it } from 'vitest'
import { createGame } from '../core'
import { createInitialState } from '../core/world/fixture'
import { GameProvider, useCurrentGame, useGameQuery } from './game-context'

it('React 从最近的实例 Provider 读取快照和查询，不使用全局单例', () => {
  function Lord() {
    const state = useCurrentGame()
    const cities = useGameQuery((query) => query.playerCities())
    return createElement('span', null, `${state.playerLordId}:${cities.length}`)
  }
  const source = createInitialState(1)
  const a = createGame(source)
  const b = createGame({ ...source, playerLordId: 6 })
  const markup = renderToString(
    createElement(GameProvider, {
      initialGame: a,
      children: [
        createElement(Lord, { key: 'a' }),
        createElement(GameProvider, { key: 'b', initialGame: b, children: createElement(Lord) }),
      ],
    })
  )
  expect(markup).toBe(
    `<span>1:${a.query.playerCities().length}</span><span>6:${b.query.playerCities().length}</span>`
  )
  expect(() => renderToString(createElement(Lord))).toThrow('game has not started')
})
