import { Container, Graphics, Rectangle, Sprite, type Texture } from 'pixi.js'
import {
  MAX_DAYS,
  SKILL_DEFS,
  type BattleAction,
  type BattleMap,
  type BattleState,
  type BattleUnit,
  type Game,
} from '../../core'
import { BATTLE_STATUS_LABEL, WEATHER_LABEL, TERRAIN_LABEL, TROOP_LABEL } from '../labels'
import { battleLines } from './battle-presentation'
import { decision, dialog, dialogHeader } from '../widgets/dialog'
import { textButton, confirmButton, option } from '../widgets/button'
import { portrait } from '../widgets/portrait'
import { scrollArea } from '../widgets/scroll-area'
import { addMini, miniSizeFor, MINI_PLAYER, MINI_ENEMY } from './mini-map'
import { battleText } from './text'
export type BattleModal =
  | 'roster'
  | 'detail'
  | 'weather'
  | 'settings'
  | 'retreat'
  | 'endDay'
  | 'result'

export function drawBattleDialog({
  overlay,
  modal,
  menuCloud,
  game,
  battle,
  map,
  world,
  zoom,
  width,
  height,
  unit,
  ready,
  endReason,
  reportPage,
  rosterSide,
  rosterOffset,
  fast,
  watchEnemyMovement,
  close,
  execute,
  onResume,
  onPage,
  onSide,
  onScroll,
  onOfficer,
  onRetreat,
  onSpeed,
  onMovement,
}: {
  overlay: Container
  modal: BattleModal
  menuCloud: Texture | null
  game: Game
  battle: BattleState
  map: BattleMap
  world: Container
  zoom: number
  width: number
  height: number
  unit: BattleUnit | null | undefined
  ready: number
  endReason: string
  reportPage: number
  rosterSide: 'player' | 'opponent'
  rosterOffset: number
  fast: boolean
  watchEnemyMovement: boolean
  close: () => void
  execute: (action: BattleAction) => void
  onResume: () => void
  onPage: (page: number) => void
  onSide: (side: 'player' | 'opponent') => void
  onScroll: (offset: number) => void
  onOfficer: (id: number) => void
  onRetreat: () => void
  onSpeed: () => void
  onMovement: () => void
}) {
  const compact = height < 600
  const state = game.getSnapshot()
  const text = battleText(width)
  const screenWidth = width,
    screenHeight = height
  overlay.eventMode = 'static'
  overlay.hitArea = new Rectangle(0, 0, screenWidth, screenHeight)
  if (modal === 'endDay' || modal === 'retreat') {
    const retreat = modal === 'retreat'
    decision(
      overlay,
      screenWidth,
      screenHeight,
      retreat ? '全军撤退' : '结束当日',
      retreat ? '撤退将判定此战失败，是否收兵？' : '尚有 ' + ready + ' 名武将可以行动，结束当日？',
      retreat ? '确认撤退' : '结束当日',
      close,
      () => execute({ type: retreat ? 'retreat' : 'endDay' }),
      retreat
    )
    return
  }
  const preferred = {
    roster: [660, 490],
    detail: [576, 320],
    weather: [520, 268],
    settings: [466, 268],
    result: [548, 276],
  } as const
  const [preferredWidth, preferredHeight] = preferred[modal]
  const panelWidth = Math.min(preferredWidth, screenWidth - 32)
  const panelHeight = Math.min(preferredHeight, screenHeight - 24)
  const panel = dialog(
    overlay,
    screenWidth,
    screenHeight,
    panelWidth,
    panelHeight,
    modal === 'result' ? undefined : close
  )
  if (menuCloud && modal !== 'result') {
    const cloud = panel.addChild(new Sprite(menuCloud))
    cloud.anchor.set(1, 1)
    cloud.position.set(panelWidth - 20, 69)
    cloud.alpha = 0.6
    cloud.eventMode = 'none'
  }
  const titles = {
    roster: '两军战况',
    detail: '军情卷宗',
    weather: '天气详情',
    settings: '军令与演出',
  }
  if (modal !== 'result') dialogHeader(panel, panelWidth, close, titles[modal], compact)
  if (modal === 'result') {
    const report = battleLines(game)
    if (report) {
      const center = panelWidth / 2
      const title = text(
        panel,
        report.title,
        center,
        34,
        23,
        battle.outcome === 'playerWin' ? 0x88cdb2 : 0xffb69d
      )
      title.anchor.set(0.5)
      text(
        panel,
        [endReason, report.aftermath].filter(Boolean).join('  '),
        center,
        65,
        14
      ).anchor.set(0.5)
      text(panel, report.summary, center, 93, 15, 0x88cdb2).anchor.set(0.5)
      const pages = Math.max(1, Math.ceil(report.details.length / 6))
      const page = Math.min(reportPage, pages - 1)
      report.details.slice(page * 6, page * 6 + 6).forEach((line, i) => {
        text(
          panel,
          line,
          panelWidth * (i % 2 ? 0.73 : 0.27),
          126 + Math.floor(i / 2) * 28,
          14
        ).anchor.set(0.5)
      })
      const y = panelHeight - 62
      if (pages > 1) {
        textButton(
          panel,
          '上一页',
          22,
          y,
          110,
          () => {
            onPage(Math.max(0, page - 1))
          },
          page > 0
        )
        textButton(
          panel,
          '下一页',
          panelWidth - 132,
          y,
          110,
          () => {
            onPage(Math.min(pages - 1, page + 1))
          },
          page + 1 < pages
        )
      }
      confirmButton(panel, '继续', center - 76, y, 152, 44, () => {
        onResume()
      })
    }
  } else if (modal === 'roster') {
    const objective = text(
      panel,
      `${battle.mode === 'attack' ? '入城或击溃敌主将' : '守城或击溃敌主将'} · ${MAX_DAYS}日限 · 断粮败`,
      68,
      54,
      14,
      0xc6e4d8
    )
    objective.style.wordWrap = false
    addMini(panel, panelHeight, map, battle, world, zoom, screenWidth, screenHeight)
    const listX = 44 + miniSizeFor(panelHeight)
    const listWidth = panelWidth - listX - 20
    const tabWidth = (listWidth - 4) / 2
    const miniSize = miniSizeFor(panelHeight)
    text(panel, '● 我军', 28, 88 + miniSize, 12, MINI_PLAYER)
    text(panel, '● 敌军', 28 + miniSize / 3, 88 + miniSize, 12, MINI_ENEMY)
    text(panel, '■ 城池', 28 + (miniSize * 2) / 3, 88 + miniSize, 12, 0x665f48)
    option(
      panel,
      `我军 · 粮草 ${battle.playerProvisions}`,
      listX,
      82,
      tabWidth,
      44,
      () => {
        onSide('player')
      },
      rosterSide === 'player'
    )
    option(
      panel,
      `敌军 · 粮草 ${battle.intelRevealDay === battle.day ? battle.opponentProvisions : '？？？'}`,
      listX + tabWidth + 4,
      82,
      tabWidth,
      44,
      () => {
        onSide('opponent')
      },
      rosterSide === 'opponent'
    )
    const roster = Object.values(battle.units).filter((u) => u.side === rosterSide)
    panel.addChild(
      new Graphics()
        .rect(listX, 132, listWidth, 29)
        .fill({ color: 0xaa8b57, alpha: 0.16 })
        .moveTo(listX, 161)
        .lineTo(listX + listWidth, 161)
        .stroke({ color: 0xdfc689, width: 1, alpha: 0.65 })
    )
    const list = scrollArea(
      panel,
      listX,
      161,
      listWidth,
      Math.max(1, panelHeight - 177),
      roster.length * 40,
      rosterOffset,
      onScroll,
      'battle'
    )
    roster.forEach((u, i) => {
      const row = new Container()
      list.content.addChild(row)
      row.position.set(0, i * 40)
      portrait(row, u.officerId, 4, 5, 28)
      const commander =
        u.officerId === battle.attackerCommanderId || u.officerId === battle.defenderCommanderId
      text(row, (commander ? '◆' : '') + state.officers[u.officerId]!.name, 40, 8, 16)
      text(row, String(u.troops), listWidth * 0.59, 8, 16)
      text(row, `${u.mp}/${u.maxMp}`, listWidth * 0.81, 8, 16)
      row.addChild(
        new Graphics()
          .moveTo(0, 40)
          .lineTo(listWidth, 40)
          .stroke({ color: 0xdfc689, width: 1, alpha: 0.4 })
      )
      row.eventMode = 'static'
      row.cursor = 'pointer'
      row.hitArea = new Rectangle(0, 0, listWidth, 40)
      row.on('pointertap', (e) => {
        e.stopPropagation()
        if (!list.canTap()) return
        onOfficer(u.officerId)
      })
      row.alpha = u.status === 'dead' ? 0.55 : 1
    })
    ;['武将', '兵力', '计谋值'].forEach((name, i) =>
      text(panel, name, listX + [40, listWidth * 0.59, listWidth * 0.81][i]!, 137, 14, 0x9dbdb0)
    )
  } else if (modal === 'detail' && unit) {
    const o = state.officers[unit.officerId]!,
      eff = game.query.effectiveOfficer(o.id),
      terrain = map.tiles[unit.pos.y * map.width + unit.pos.x]!
    const side = compact ? 108 : 124
    const contentX = side + 40
    portrait(panel, o.id, 28, 102, side)
    text(panel, o.name, contentX, 86, 25, 0x88cdb2)
    text(
      panel,
      `${TROOP_LABEL[game.query.effectiveTroopType(o.id)]} · ${unit.side === 'player' ? '我军' : '敌军'}`,
      contentX,
      124,
      14,
      0xc6e4d8
    )
    const stats = [
      ['兵力', unit.troops],
      ['计谋', `${unit.mp}/${unit.maxMp}`],
      ['武力', eff.force],
      ['智力', eff.intelligence],
      ['等级', unit.level],
      ['移动', game.query.officerMovement(o.id)],
    ]
    const col = (panelWidth - side - 76) / 2
    stats.forEach(([label, value], i) => {
      const x = contentX + (i % 2) * col,
        y = 156 + Math.floor(i / 2) * 29
      text(panel, String(label), x, y, 13, 0xc6e4d8)
      text(panel, String(value), x + 42, y, compact ? 15 : 17)
    })
    text(
      panel,
      `${BATTLE_STATUS_LABEL[unit.status]} · ${unit.acted ? '本日已行动' : '尚未行动'} / ${TERRAIN_LABEL[terrain]}`,
      32,
      254,
      13,
      0xc6e4d8
    )
  } else if (modal === 'weather') {
    const defs = Object.values(SKILL_DEFS),
      names = (items: typeof defs) =>
        items.length
          ? items
              .slice(0, 6)
              .map((d) => d.name)
              .join('、') + (items.length > 6 ? `等 ${items.length} 种` : '')
          : '无'
    text(panel, `当前天气：${WEATHER_LABEL[battle.weather]}`, 36, 90, 20, 0x88cdb2)
    text(
      panel,
      `无法施展：${names(defs.filter((d) => game.query.weatherSkillMultiplier(d, battle.weather) === 0))}`,
      36,
      125,
      compact ? 13 : 15
    )
    text(
      panel,
      `效果减弱：${names(
        defs.filter((d) => {
          const n = game.query.weatherSkillMultiplier(d, battle.weather)
          return n > 0 && n < 100
        })
      )}`,
      36,
      165,
      compact ? 13 : 15
    )
    text(panel, '天气每天开始时变化，也可通过天变改变。', 36, 207, compact ? 12 : 14)
  } else if (modal === 'settings') {
    const settingRow = (name: string, y: number, action: () => void) =>
      option(panel, name, 24, y, panelWidth - 48, 44, action)
    option(panel, '全军撤退', 24, panelHeight - 56, 120, 44, onRetreat)
    settingRow(`移动速度：${fast ? '快速' : '正常'}`, 64, () => {
      onSpeed()
    })
    settingRow(`敌军移动：${watchEnemyMovement ? '观看' : '略过'}`, 114, () => {
      onMovement()
    })
  }
}
