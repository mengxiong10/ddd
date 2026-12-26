import type { Game, ReadonlyGameState, OutcomeEvent } from '../../core'
import { quarters } from '../../saves'

type MapState = Pick<ReadonlyGameState, 'cities' | 'officers' | 'playerLordId'>
function owner(state: MapState, id: number | null) {
  return id === null ? '无主' : (state.officers[id]?.name ?? '未知')
}

// 仅取舆图上公开的归属。旧君主可能在结算后离场，名字从原快照读取。
export function cityChanges(before: MapState, after: MapState) {
  return Object.values(after.cities).flatMap((city) => {
    const old = before.cities[city.id]!
    if (old.lordId === city.lordId) return []
    const wasOurs = old.lordId === before.playerLordId
    const ours = city.lordId === after.playerLordId
    return [
      {
        id: city.id,
        text: city.name + ' · ' + owner(before, old.lordId) + ' → ' + owner(after, city.lordId),
        delta: Number(ours) - Number(wasOurs),
      },
    ]
  })
}

export function situationReports(
  game: Game,
  before: ReadonlyGameState,
  events: readonly OutcomeEvent[]
) {
  const after = game.getSnapshot()
  const tally = quarters.get(game) ?? {
    start: before.month,
    wins: 0,
    losses: 0,
    gained: 0,
    lost: 0,
  }
  // 仅在成功续月时，已结束的交互战斗才从快照移出。自动战斗各有一条结果事件。
  if (before.activeBattle?.outcome && before.activeBattle !== after.activeBattle) {
    if (before.activeBattle.outcome === 'playerWin') tally.wins++
    else tally.losses++
  }
  for (const event of events) {
    if (event.kind !== 'campaign-result') continue
    if (event.playerLost) tally.losses++
    else if (
      event.winnerLordId === before.playerLordId ||
      event.winnerLordId === after.playerLordId
    )
      tally.wins++
  }
  const changes = cityChanges(before, after)
  for (const change of changes) {
    if (change.delta > 0) tally.gained++
    if (change.delta < 0) tally.lost++
  }
  const reports: string[] = []
  if (changes.length)
    reports.push(
      [before.year + '年' + before.month + '月 · 天下局势', ...changes.map((c) => c.text)].join(
        '\n'
      )
    )
  if (before.month !== after.month && before.month % 3 === 0) {
    const span =
      tally.start === before.month ? before.month + '月' : tally.start + '—' + before.month + '月'
    reports.push(
      [
        before.year + '年' + span + ' · 季度战果',
        tally.wins + tally.losses ? `${tally.wins} 胜 · ${tally.losses} 负` : '未交战',
        `新得 ${tally.gained} 城 · 失去 ${tally.lost} 城 · 现辖 ${game.query.playerCities().length} 城`,
      ].join('\n')
    )
    quarters.delete(game)
  } else quarters.set(game, tally)
  return reports
}
