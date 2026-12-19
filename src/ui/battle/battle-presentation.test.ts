import { describe, expect, it } from 'vitest'
import { createGame, type GameState, type BattleState, type BattleUnit } from '../../core'
import { createScenarioState, SCENARIOS, lordsForScenario } from '../../data/scenarios'
import riverIndex from '../../../public/art/battle/river-tileset-47.json'
import { backDraft, skillChoices as choices } from './battle-presentation'
import { riverFrame } from './battle-terrain'

const skillChoices = (
  state: GameState,
  ...args: Parameters<typeof choices> extends [unknown, ...infer A] ? A : never
) => choices(createGame(state), ...args)
function encounter() {
  const scenario = SCENARIOS[0]!
  const source = createScenarioState({
    scenarioId: scenario.id,
    playerLordId: lordsForScenario(scenario.id)[0]!.id,
    seed: 1,
  })
  const map = {
    ...source.battleMaps[1]!,
    tiles: Array.from({ length: 1024 }, () => 'plain' as const),
  }
  const game = {
    ...source,
    items: {},
    battleMaps: { ...source.battleMaps, 1: map },
    officers: { ...source.officers, 4: { ...source.officers[4]!, troopType: 'cavalry' as const } },
  }
  const unit = (id: number, x: number, side: 'player' | 'opponent'): BattleUnit => ({
    officerId: id,
    pos: { x, y: 3 },
    side,
    troops: 100,
    experience: 0,
    level: 1,
    acted: false,
    mp: 100,
    maxMp: 100,
    status: 'normal',
  })
  const battle: BattleState = {
    mode: 'attack',
    mapId: 1,
    day: 1,
    weather: 'wind',
    outcome: null,
    targetCityId: 1,
    attackerCommanderId: 4,
    defenderCommanderId: 6,
    playerProvisions: 1000,
    opponentProvisions: 1000,
    intelRevealDay: null,
    units: { 4: unit(4, 3, 'player'), 5: unit(5, 2, 'player'), 6: unit(6, 5, 'opponent') },
  }
  return { game: { ...game, activeBattle: battle }, battle }
}

describe('Phaser 战斗交互查询', () => {
  it('目标较远时仍可选择计谋查看范围，施放时继续校验距离', () => {
    const { game, battle } = encounter()
    const distant = {
      ...battle,
      units: { ...battle.units, 6: { ...battle.units[6]!, pos: { x: 25, y: 3 } } },
    }
    const { query } = createGame(game)
    expect(
      query.battleOptions(distant, { officerId: 4 }).skills.find((c) => c.def.id === 1)?.enabled
    ).toBe(true)
    expect(
      query.canBattle(distant, {
        type: 'act',
        officerId: 4,
        terminal: { kind: 'cast', skillId: 1, target: { x: 25, y: 3 } },
      })
    ).toEqual({ ok: false, reason: 'skill-out-of-range' })
  })
  it('从预览落点判断攻击目标，排除友军，不提前改对局', () => {
    const { game, battle } = encounter()
    const before = JSON.stringify(game)
    const { query } = createGame(game)
    expect(
      query.battleOptions(battle, { officerId: 4, moveTo: { x: 4, y: 3 } }, 'attack').targets
    ).toEqual([{ x: 5, y: 3 }])
    expect(query.battleOptions(battle, { officerId: 4 }, 'attack').targets).toEqual([])
    expect(JSON.stringify(game)).toBe(before)
  })
  it('技能目标→技能列表→行动菜单→取消，保留预览直到取消', () => {
    const target = { kind: 'cast', officerId: 4, skillId: 3, moveTo: { x: 4, y: 3 } } as const
    const list = backDraft(target)
    expect(list).toEqual({ kind: 'cast-pick-skill', officerId: 4, moveTo: { x: 4, y: 3 } })
    const menu = backDraft(list)
    expect(menu).toEqual({ kind: 'unit', officerId: 4, moveTo: { x: 4, y: 3 } })
    expect(backDraft(menu)).toEqual({ kind: 'idle' })
  })
  it('MP 不足与禁咒在技能列表中不可执行', () => {
    const { game, battle } = encounter()
    const officers = { ...game.officers, 4: { ...game.officers[4]!, personalSkills: [22, 30] } }
    const emptyMp = { ...battle, units: { ...battle.units, 4: { ...battle.units[4]!, mp: 0 } } }
    expect(
      skillChoices({ ...game, officers }, emptyMp, { kind: 'unit', officerId: 4 }).every(
        (c) => !c.enabled
      )
    ).toBe(true)
    const sealed = {
      ...battle,
      units: { ...battle.units, 4: { ...battle.units[4]!, status: 'sealed' as const } },
    }
    expect(
      skillChoices({ ...game, officers }, sealed, { kind: 'unit', officerId: 4 }).every(
        (c) => !c.enabled
      )
    ).toBe(true)
  })
})

describe('可组合水岸', () => {
  it('按对角是否接水选凹角，忽略与岸相邻的对角', () => {
    const map = {
      id: 1,
      width: 3,
      height: 3,
      tiles: [
        'plain',
        'river',
        'plain',
        'plain',
        'river',
        'river',
        'plain',
        'plain',
        'plain',
      ] as const,
    }
    expect(riverFrame(map, 1, 1, riverIndex)).toBe(3)
    const filledCorner = {
      ...map,
      tiles: map.tiles.map((tile, i) => (i === 2 ? 'river' : tile)),
    } as const
    expect(riverFrame(filledCorner, 1, 1, riverIndex)).toBe(16)
    const missingSide = {
      ...filledCorner,
      tiles: filledCorner.tiles.map((tile, i) => (i === 5 ? 'plain' : tile)),
    } as const
    expect(riverFrame(missingSide, 1, 1, riverIndex)).toBe(1)
  })

  it('在地图外续水，并覆盖七张剧本战场的全部河格', () => {
    const edge = { id: 1, width: 1, height: 1, tiles: ['river'] } as const
    expect(riverFrame(edge, 0, 0, riverIndex)).toBe(46)
    const scenario = SCENARIOS[0]!
    const state = createScenarioState({
      scenarioId: scenario.id,
      playerLordId: lordsForScenario(scenario.id)[0]!.id,
      seed: 1,
    })
    for (const map of Object.values(state.battleMaps)) {
      for (const [i, terrain] of map.tiles.entries()) {
        if (terrain !== 'river') continue
        const frame = riverFrame(map, i % map.width, Math.floor(i / map.width), riverIndex)
        expect(frame).toBeGreaterThanOrEqual(0)
        expect(frame).toBeLessThan(47)
      }
    }
  })
})
