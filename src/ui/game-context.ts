import {
  createElement,
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { createGame, type Game, type GameConfig, type GameQueries } from '../core'
import { createScenarioState, type CreateScenarioRequest } from '../data/scenarios'
import { FeedbackProvider } from './feedback/provider'

const GameContext = createContext<Game | null>(null)
const StartContext = createContext<
  ((request: CreateScenarioRequest, config?: GameConfig) => void) | null
>(null)
const LifecycleContext = createContext<{
  loadGame(game: Game): void
  endGame(): void
} | null>(null)
const emptySnapshot = () => null
const emptySubscribe = () => () => {}

/** Instance lifecycle only; no duplicate game snapshot or application-wide store. */
export function GameProvider({
  initialGame = null,
  children,
}: {
  initialGame?: Game | null
  children: ReactNode
}) {
  const [session, setSession] = useState({ game: initialGame, generation: 0 })
  const replaceGame = useCallback((game: Game | null) => {
    setSession((previous) => ({ game, generation: previous.generation + 1 }))
  }, [])
  const newGame = useCallback(
    (request: CreateScenarioRequest, config?: GameConfig) => {
      const game = createGame(createScenarioState(request), config)
      replaceGame(game)
    },
    [replaceGame]
  )
  return createElement(
    StartContext.Provider,
    { value: newGame },
    createElement(
      LifecycleContext.Provider,
      { value: { loadGame: replaceGame, endGame: () => replaceGame(null) } },
      createElement(
        GameContext.Provider,
        { value: session.game },
        createElement(FeedbackProvider, { key: session.generation, game: session.game, children })
      )
    )
  )
}
export function useGameInstance(): Game {
  const game = useContext(GameContext)
  if (!game) throw new Error('game has not started')
  return game
}
export function useGameSnapshot() {
  const game = useContext(GameContext)
  const read = game?.getSnapshot ?? emptySnapshot
  return useSyncExternalStore(game?.subscribe ?? emptySubscribe, read, read)
}
export function useCurrentGame() {
  const snapshot = useGameSnapshot()
  if (!snapshot) throw new Error('game has not started')
  return snapshot
}
export function useGameQuery<T>(select: (query: GameQueries) => T): T {
  const game = useGameInstance()
  const read = useCallback(() => select(game.query), [game, select])
  return useSyncExternalStore(game.subscribe, read, read)
}
export function useNewGame() {
  const start = useContext(StartContext)
  if (!start) throw new Error('game provider is missing')
  return start
}

export function useGameLifecycle() {
  const value = useContext(LifecycleContext)
  if (!value) throw new Error('game provider is missing')
  return value
}
