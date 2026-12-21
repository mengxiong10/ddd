import { type SkillDef, type BattleState, type Game, type OfficerId } from '../../core'
import { type ActDraft } from './act-draft'

export type BattleModal =
  | 'overview'
  | 'detail'
  | 'weather'
  | 'settings'
  | 'retreat'
  | 'endDay'
  | null

export function skillChoices(
  game: Game,
  battle: BattleState,
  draft: Exclude<ActDraft, { kind: 'idle' }>
) {
  return game.query.battleOptions(battle, draft).skills
}

export function selectableReason(game: Game, battle: BattleState, officerId: OfficerId) {
  return game.query.canBattle(battle, { type: 'act', officerId, terminal: { kind: 'rest' } })
}

/** 返回只改草稿；终结动作提交前没有持久态移动。 */
export function backDraft(draft: ActDraft): ActDraft {
  if (draft.kind === 'attack' || draft.kind === 'cast-pick-skill')
    return {
      kind: 'unit',
      officerId: draft.officerId,
      ...(draft.moveTo ? { moveTo: draft.moveTo } : {}),
    }
  if (draft.kind === 'cast')
    return {
      kind: 'cast-pick-skill',
      officerId: draft.officerId,
      ...(draft.moveTo ? { moveTo: draft.moveTo } : {}),
    }
  return { kind: 'idle' }
}

export function battleLines(game: Game) {
  const report = game.query.battleReport()
  if (!report) return null
  const state = game.getSnapshot()
  const b = state.activeBattle!
  const city = state.cities[b.targetCityId]!
  const name = (id: number | null) => (id === null ? '无主' : state.officers[id]!.name)
  const title = city.name + '之战 · ' + (b.outcome === 'playerWin' ? '我军获胜' : '此战失利')
  const owner =
    city.lordId === report.owner
      ? '仍属' + name(report.owner)
      : name(city.lordId) + ' → ' + name(report.owner)
  const summary = `战场损兵  我军 ${report.playerLoss} · 敌军 ${report.opponentLoss}  |  ${city.name} ${owner}`
  const aftermath = `${b.outcome === 'playerWin' ? '敌军' : '我军'}战后另损 ${report.lostAfter} 兵`
  const details = report.losers.map(
    (o) =>
      name(o.id) +
      ' · ' +
      (o.fate === 'dead'
        ? '战死'
        : (o.fate === 'captive' ? '被俘于' : '撤往') + state.cities[o.cityId!]!.name)
  )
  return { title, summary, aftermath, details }
}

export function skillEffect(def: SkillDef) {
  const target = { enemy: '敌将', ally: '友将', self: '自身' }[def.target]
  const special =
    def.special &&
    { weather: '重新判定天气', intel: '当日看清敌方粮草', siege: '四邻友军依次攻击目标' }[
      def.special
    ]
  const status =
    def.status &&
    {
      confused: '混乱，无法行动',
      sealed: '禁用计谋',
      rooted: '移动力降至一',
      qimen: '接敌不停步',
      stone: '无法行动，每日损兵八分之一',
      normal: '',
      dead: '',
    }[def.status]
  const troops = def.baseTroops ? (def.target === 'ally' ? '补兵' : '损兵') : ''
  const effect =
    special || [troops, def.baseFood ? '削减敌粮' : '', status].filter(Boolean).join('、')
  return target + ' · 成功后' + effect
}
