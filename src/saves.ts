import {
  createGame,
  type Game,
  type GameConfig,
  type GameState,
  type ReadonlyGameState,
} from './core'
import { isSaveConfig, isSaveState } from './save-validation'

export const SAVE_SLOTS = [1, 2, 3] as const
export type SaveSlot = (typeof SAVE_SLOTS)[number]
export type SaveError =
  | 'unavailable'
  | 'corrupt'
  | 'incompatible'
  | 'not-ready'
  | 'empty'
  | 'changed'
type Result<T> = { ok: true; value: T } | { ok: false; error: SaveError }
interface SaveData {
  version: 1
  savedAt: string
  state: GameState
  config: GameConfig
}
export type SaveEntry = {
  slot: SaveSlot
  /** Used to detect another tab replacing a slot while the confirmation is open. */
  token: string | null
} & (
  | { status: 'empty' }
  | { status: 'invalid'; error: SaveError }
  | {
      status: 'saved'
      savedAt: string
      lordId: number
      lordName: string
      year: number
      month: number
    }
)
type SaveStorage = Pick<Storage, 'getItem' | 'setItem'>
const key = (slot: SaveSlot) => `shanhe.save.${slot}`

export function canSaveGame(state: ReadonlyGameState, feedbackPending = false): boolean {
  return (
    !feedbackPending &&
    state.activeBattle === null &&
    state.pendingDefense === null &&
    state.pendingSuccession === null
  )
}

function decode(raw: string | null): Result<SaveData> {
  if (raw === null) return { ok: false, error: 'empty' }
  try {
    const data: unknown = JSON.parse(raw)
    if (!data || typeof data !== 'object' || !('version' in data))
      return { ok: false, error: 'corrupt' }
    if (data.version !== 1) return { ok: false, error: 'incompatible' }
    if (
      !('savedAt' in data) ||
      typeof data.savedAt !== 'string' ||
      !Number.isFinite(Date.parse(data.savedAt)) ||
      !('state' in data) ||
      !isSaveState(data.state) ||
      !('config' in data) ||
      !isSaveConfig(data.config)
    )
      return { ok: false, error: 'corrupt' }
    return { ok: true, value: data as SaveData }
  } catch {
    return { ok: false, error: 'corrupt' }
  }
}

/** No browser access until called. Storage errors never escape into the game UI. */
export function listSaves(storage?: SaveStorage): readonly SaveEntry[] {
  return SAVE_SLOTS.map((slot): SaveEntry => {
    try {
      const raw = (storage ?? window.localStorage).getItem(key(slot))
      if (raw === null) return { slot, token: null, status: 'empty' }
      const result = decode(raw)
      if (!result.ok) return { slot, token: raw, status: 'invalid', error: result.error }
      const { state, savedAt } = result.value
      return {
        slot,
        token: raw,
        status: 'saved',
        savedAt,
        year: state.year,
        month: state.month,
        lordId: state.playerLordId,
        lordName: state.officers[state.playerLordId]?.name ?? '势力已灭亡',
      }
    } catch {
      return { slot, token: null, status: 'invalid', error: 'unavailable' }
    }
  })
}

export function saveGame(
  slot: SaveSlot,
  game: Game,
  expectedToken: string | null,
  feedbackPending = false,
  storage?: SaveStorage
): Result<undefined> {
  if (!SAVE_SLOTS.includes(slot)) return { ok: false, error: 'unavailable' }
  const state = game.getSnapshot()
  if (!canSaveGame(state, feedbackPending)) return { ok: false, error: 'not-ready' }
  try {
    const target = storage ?? window.localStorage
    if (target.getItem(key(slot)) !== expectedToken) return { ok: false, error: 'changed' }
    const data = { version: 1, savedAt: new Date().toISOString(), state, config: game.getConfig() }
    // Validate before overwriting so unsupported data can never destroy a readable save.
    const raw = JSON.stringify(data)
    const check = decode(raw)
    if (!check.ok) return check
    target.setItem(key(slot), raw)
    return { ok: true, value: undefined }
  } catch {
    return { ok: false, error: 'unavailable' }
  }
}

export function loadGame(slot: SaveSlot, storage?: SaveStorage): Result<Game> {
  if (!SAVE_SLOTS.includes(slot)) return { ok: false, error: 'unavailable' }
  try {
    const result = decode((storage ?? window.localStorage).getItem(key(slot)))
    if (!result.ok) return result
    return { ok: true, value: createGame(result.value.state, result.value.config) }
  } catch {
    return { ok: false, error: 'unavailable' }
  }
}
