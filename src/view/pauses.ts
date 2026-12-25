import { Container, Graphics, Rectangle } from 'pixi.js'
import { MAX_BATTLE_UNITS, type Action, type Game } from '../core'
import { clear } from './widgets/container'
import { label } from './widgets/text'
import { paper } from './widgets/paper'
import { portrait } from './widgets/portrait'
import { gameButton } from './widgets/button'

export function createPause(game: Game, dispatch: (a: Action) => void, end: () => void) {
  const state = game.getSnapshot()
  const query = game.query
  const succession = state.pendingSuccession
  const defense = state.pendingDefense
  const lost = !state.activeBattle && query.playerCities().length === 0
  const won =
    !state.activeBattle &&
    !Object.values(state.cities).some(
      (city) => city.lordId !== null && city.lordId !== state.playerLordId
    )
  if (!succession && !defense && !lost && !won) return null
  const root = new Container()
  root.eventMode = 'static'
  const backdrop = new Graphics()
  root.addChild(backdrop)
  backdrop.eventMode = 'static'
  const holder = root.addChild(new Container())
  const panel = paper(holder, 0, 0, 620, 480)
  const body = panel.addChild(new Container())
  const candidates = succession
    ? query.successionCandidates(succession.lordId)
    : defense
      ? query.defendingOfficers(defense.targetCityId)
      : []
  let picked = defense ? [...query.recommendedDefenderIds(defense.targetCityId)] : []
  let page = 0
  const pageSize = 5
  function button(
    title: string,
    x: number,
    y: number,
    w: number,
    action: () => void,
    enabled = true
  ) {
    body.addChild(gameButton(title, w, 40, action, undefined, enabled)).position.set(x, y)
  }
  function render() {
    clear(body)
    if (!succession && !defense) {
      label(body, lost ? '我军全军覆没' : '我军大获全胜', 310, 110, 30)
      label(body, lost ? '我方已失去最后一座城池，本局结束。' : '天下已统一。', 310, 195, 20)
      button('返回首页', 245, 350, 130, end)
      return
    }
    const title = succession
      ? '请拥立新君'
      : `敌军来犯 · ${state.cities[defense!.targetCityId]?.name ?? defense!.targetCityId}`
    label(body, title, 310, 32, 26)
    label(
      body,
      succession
        ? `君主 ${state.officers[succession.lordId]?.name ?? succession.lordId} 遭劫，择一继位：`
        : `选择出战守军（最多 ${MAX_BATTLE_UNITS}），已选 ${picked.length}/${MAX_BATTLE_UNITS}`,
      310,
      70,
      17
    )
    const gov = defense ? query.governorOf(defense.targetCityId) : null
    candidates.slice(page * pageSize, (page + 1) * pageSize).forEach((o, i) => {
      const y = 94 + i * 59
      const selected = picked.includes(o.id)
      const row = body.addChild(new Container())
      row.position.set(24, y)
      row.addChild(
        new Graphics()
          .rect(0, 0, 572, 54)
          .fill(selected && defense ? 0x46685d : 0x194940)
          .stroke({ color: 0xa58b5f, width: 1 })
      )
      portrait(row, o.id, 4, 3, 48)
      const isGov = defense ? gov?.id === o.id : query.governorOf(o.cityId ?? -1)?.id === o.id
      label(
        row,
        `${defense ? (selected ? '☑ ' : '□ ') : ''}${o.name}${isGov ? ' · 太守' : ''}`,
        205,
        27,
        19
      )
      const eff = query.effectiveOfficer(o.id)
      label(
        row,
        defense ? `兵力 ${o.troops}` : `武力 ${eff.force}   智力 ${eff.intelligence}`,
        455,
        27,
        17
      )
      row.eventMode = 'static'
      row.hitArea = new Rectangle(0, 0, 572, 54)
      row.cursor = 'pointer'
      row.on('pointertap', () => {
        if (succession) dispatch({ type: 'chooseSuccessor', officerId: o.id })
        else {
          if (selected) picked = picked.filter((id) => id !== o.id)
          else if (picked.length < MAX_BATTLE_UNITS) picked.push(o.id)
          render()
        }
      })
    })
    if (!candidates.length)
      label(body, succession ? '已无可立之人，势力将灭亡。' : '城中无可战守军。', 310, 170, 18)
    if (candidates.length > pageSize) {
      button(
        '上一页',
        24,
        394,
        80,
        () => {
          page--
          render()
        },
        page > 0
      )
      button(
        '下一页',
        110,
        394,
        80,
        () => {
          page++
          render()
        },
        (page + 1) * pageSize < candidates.length
      )
    }
    if (defense) {
      button('弃守', 366, 425, 100, () => dispatch({ type: 'chooseDefenders', officerIds: [] }))
      button(
        '出战',
        476,
        425,
        100,
        () => dispatch({ type: 'chooseDefenders', officerIds: picked }),
        picked.length > 0
      )
    }
  }
  function resize(w: number, h: number) {
    backdrop.clear().rect(0, 0, w, h).fill({ color: 0x201809, alpha: 0.6 })
    const scale = Math.max(0.01, Math.min(1, (w - 16) / 620, (h - 12) / 480))
    holder.scale.set(scale)
    holder.position.set((w - 620 * scale) / 2, (h - 480 * scale) / 2)
  }
  backdrop.on('pointertap', (e) => e.stopPropagation())
  panel.on('pointertap', (e) => e.stopPropagation())
  render()
  resize(640, 500)
  return { root, resize, destroy: () => root.destroy({ children: true }) }
}
