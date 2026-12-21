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
// 军报只属于当前客户端对局，不进入 SDK 快照。
const journals = new WeakMap<Game, readonly string[]>()
export function reportsFor(game: Game) {
  return journals.get(game) ?? []
}
export function appendReports(game: Game, entries: readonly string[]) {
  if (entries.length) journals.set(game, [...entries, ...reportsFor(game)].slice(0, 200))
}
export interface Quarter {
  start: number
  wins: number
  losses: number
  gained: number
  lost: number
}
export const quarters = new WeakMap<Game, Quarter>()
function validQuarter(q: unknown, month: number) {
  if (!q || typeof q !== 'object') return false
  const tally = q as Quarter
  return (
    [tally.start, tally.wins, tally.losses, tally.gained, tally.lost].every(
      (n) => Number.isSafeInteger(n) && n >= 0
    ) &&
    tally.start >= 1 &&
    tally.start <= month &&
    Math.ceil(tally.start / 3) === Math.ceil(month / 3)
  )
}
interface SaveData {
  quarter?: Quarter
  reports?: string[]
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
      ('reports' in data &&
        (!Array.isArray(data.reports) ||
          data.reports.length > 200 ||
          !data.reports.every((r) => typeof r === 'string'))) ||
      !('savedAt' in data) ||
      typeof data.savedAt !== 'string' ||
      !Number.isFinite(Date.parse(data.savedAt)) ||
      !('state' in data) ||
      !isSaveState(data.state) ||
      ('quarter' in data && !validQuarter(data.quarter, data.state.month)) ||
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
    const data = {
      version: 1,
      savedAt: new Date().toISOString(),
      state,
      config: game.getConfig(),
      reports: reportsFor(game),
      quarter: quarters.get(game),
    }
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
    const game = createGame(result.value.state, result.value.config)
    appendReports(game, result.value.reports ?? [])
    if (result.value.quarter) quarters.set(game, result.value.quarter)
    return { ok: true, value: game }
  } catch {
    return { ok: false, error: 'unavailable' }
  }
}
