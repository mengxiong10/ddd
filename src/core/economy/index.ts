import { MAX_BATTLE_UNITS } from '../military/battle'
import type { GameState, PendingCommand } from '../game-state'
import type { GameConfig } from '../shared/config'
import { withEvents, type WithEvents } from '../shared/outcome'
import {
  context,
  check,
  issue,
  type EconomyAction,
  type EconomyType,
  type Rule,
  type Command,
} from './command'
import {
  develop,
  patrol,
  govern,
  recruit,
  allocate,
  banquet,
  trade,
  developmentRoom,
  recruitMaxTroops,
  allocateMaxTroops,
  buyMaxFood,
} from './city-commands'
import { effectiveOfficer, isBusy, isCaptive, itemsOfOfficer } from '../world/queries'
import { MAX_ITEMS_PER_OFFICER } from '../world/item'
import { DISASTER_PREVENTION_MAX, spendFood, spendGold, addReserveTroops } from '../world/city'
import { areAdjacent } from '../world/adjacency'
import { executePlunder } from './plunder'
import { executeSearch } from './search'
import { executeMove } from './move'
import { executeTransport } from './transport'
import { executeSuborn } from './suborn'
import { reward } from './reward'
import { removeCaptive, banish } from './captive'
import { DIPLOMACY, hasDiplomaticPower, executeDiplomacy, executeInduce } from './diplomacy'

export type { EconomyAction } from './command'

const exists: Rule = ['officer-not-found', (c) => !!c.officer]
const free: Rule = ['officer-busy', (c) => !isBusy(c.state, c.officer.id)]
const cityExists: Rule = ['city-not-found', (c) => !!c.city]
const serving: Rule = ['is-captive', (c) => !isCaptive(c.state, c.officer.id)]
const gold: Rule = ['gold-insufficient', (c) => !(c.city.gold < c.cost[0])]
const stamina: Rule = ['stamina-insufficient', (c) => !(c.officer.stamina < c.cost[1])]
const actor = [exists, free]
const local = [...actor, cityExists]
const available = [...actor, serving]
const resident = [...available, cityExists]
const diplomacy = [...available, stamina, cityExists, gold]
const targetCity: Rule<'scout' | 'move' | 'transport' | 'campaign'> = [
  'target-city-not-found',
  (c) => !!c.state.cities[c.action.targetCityId],
]
const otherCity: Rule<'move' | 'transport' | 'campaign'> = [
  'target-is-self-city',
  (c) => c.action.targetCityId !== c.officer.cityId,
]
const friendlyCity: Rule<'move' | 'transport'> = [
  'target-not-friendly-city',
  (c) => c.state.cities[c.action.targetCityId]!.lordId === c.officer.lordId,
]

// 原本不要求本城的指令，仅在配置了城金成本时检查本城与余额。
const optionalGold: Rule[] = [
  ['city-not-found', (c) => c.cost[0] === 0 || !!c.city],
  ['gold-insufficient', (c) => c.cost[0] === 0 || !(c.city.gold < c.cost[0])],
]

/** 同处声明有序检查、即时效果、占用和月末效果；成本来自 GameConfig.costs。 */
const SPECS: { [T in EconomyType]: Command<T> } = {
  reclaim: {
    checks: [
      ...local,
      ['agriculture-capped', (c) => developmentRoom(c.city, 'reclaim')],
      gold,
      stamina,
    ],
    effect: develop,
    pending: 'actor',
  },
  commerce: {
    checks: [
      ...local,
      ['commerce-capped', (c) => developmentRoom(c.city, 'commerce')],
      gold,
      stamina,
    ],
    effect: develop,
    pending: 'actor',
  },
  patrol: {
    checks: [...local, ['is-captive', (c) => c.officer.lordId === c.city.lordId], gold, stamina],
    effect: patrol,
    pending: 'actor',
  },
  govern: {
    checks: [
      ...local,
      ['is-captive', (c) => c.officer.lordId === c.city.lordId],
      gold,
      stamina,
      [
        'prevention-capped',
        (c) =>
          !(c.city.status === 'normal' && c.city.disasterPrevention >= DISASTER_PREVENTION_MAX),
      ],
    ],
    effect: govern,
    pending: 'actor',
  },
  recruit: {
    checks: [
      ...local,
      ['gold-insufficient', (c) => !(c.city.gold - c.cost[0] < 1)],
      stamina,
      ['invalid-amount', (c) => !(c.action.amount < 1)],
      ['exceeds-recruitable', (c) => !(c.action.amount > recruitMaxTroops(c.city, c.config))],
    ],
    effect: recruit,
    pending: 'actor',
  },
  allocate: {
    checks: [
      ...local,
      ['invalid-amount', (c) => !(c.action.amount < 0)],
      [
        'exceeds-allocatable',
        (c) =>
          !(c.action.amount > allocateMaxTroops(effectiveOfficer(c.state, c.officer.id), c.city)),
      ],
    ],
    effect: allocate,
  },
  banquet: { checks: [...resident, gold, stamina], effect: banquet },
  trade: {
    checks: [
      ...resident,
      stamina,
      ['invalid-amount', (c) => Number.isInteger(c.action.amount) && c.action.amount > 0],
      [
        'gold-insufficient',
        (c) => !(c.action.mode === 'buy' && c.action.amount > buyMaxFood(c.city.gold, c.config)),
      ],
      ['food-insufficient', (c) => !(c.action.mode === 'sell' && c.action.amount > c.city.food)],
      gold,
    ],
    effect: trade,
    pending: 'actor',
  },
  scout: {
    checks: [
      ...local,
      gold,
      stamina,
      targetCity,
      [
        'target-not-enemy-city',
        (c) => c.state.cities[c.action.targetCityId]!.lordId !== c.officer.lordId,
      ],
    ],
    pending: 'actor',
  },
  plunder: {
    checks: [...actor, stamina, ...optionalGold],
    pending: 'action',
    run: (s, a) => executePlunder(s, a.officerId),
  },
  search: {
    checks: [...available, stamina, ...optionalGold],
    pending: 'action',
    run: (s, a) => executeSearch(s, a.officerId),
  },
  move: {
    checks: [...available, targetCity, otherCity, friendlyCity],
    pending: 'action',
    run: (s, a) => withEvents(executeMove(s, a.officerId, a.targetCityId)),
  },
  transport: {
    checks: [
      ...resident,
      stamina,
      targetCity,
      otherCity,
      friendlyCity,
      [
        'invalid-amount',
        (c) =>
          [c.action.food, c.action.gold, c.action.troops].every(
            (v) => Number.isInteger(v) && v >= 0
          ),
      ],
      ['food-insufficient', (c) => !(c.action.food > c.city.food)],
      ['gold-insufficient', (c) => !(c.action.gold > c.city.gold - c.cost[0])],
      ['reserve-troops-insufficient', (c) => !(c.action.troops > c.city.reserveTroops)],
    ],
    effect: (c) =>
      withEvents({
        ...c.state,
        cities: {
          ...c.state.cities,
          [c.city.id]: addReserveTroops(
            spendGold(spendFood(c.city, c.action.food), c.action.gold),
            -c.action.troops
          ),
        },
      }),
    pending: 'action',
    run: (s, a) => executeTransport(s, a.officerId, a.targetCityId, a.food, a.gold, a.troops),
  },
  suborn: {
    checks: [
      ...actor,
      ['captive-not-found', (c) => !!c.state.officers[c.action.captiveId]],
      [
        'captive-not-in-city',
        (c) => c.state.officers[c.action.captiveId]!.cityId === c.officer.cityId,
      ],
      ['target-not-captive', (c) => isCaptive(c.state, c.action.captiveId)],
      stamina,
      cityExists,
      gold,
    ],
    pending: 'action',
    run: (s, a) => executeSuborn(s, a.officerId, a.captiveId),
  },
  entice: {
    checks: [
      ...diplomacy,
      [
        'target-not-enemy-officer',
        (c) => DIPLOMACY.entice.target(c.state, c.officer.lordId, c.action.targetOfficerId),
      ],
    ],
    pending: 'action',
    run: (s, a) => executeDiplomacy(s, a.officerId, a.targetOfficerId, 'entice'),
  },
  alienate: {
    checks: [
      ...diplomacy,
      [
        'target-not-enemy-officer',
        (c) => DIPLOMACY.alienate.target(c.state, c.officer.lordId, c.action.targetOfficerId),
      ],
    ],
    pending: 'action',
    run: (s, a) => executeDiplomacy(s, a.officerId, a.targetOfficerId, 'alienate'),
  },
  instigate: {
    checks: [
      ...diplomacy,
      [
        'target-not-enemy-governor',
        (c) => DIPLOMACY.instigate.target(c.state, c.officer.lordId, c.action.targetOfficerId),
      ],
    ],
    pending: 'action',
    run: (s, a) => executeDiplomacy(s, a.officerId, a.targetOfficerId, 'instigate'),
  },
  induce: {
    checks: [
      ...diplomacy,
      ['target-not-found', (c) => !!c.state.officers[c.action.targetOfficerId]],
      [
        'target-not-enemy-lord',
        (c) =>
          c.state.officers[c.action.targetOfficerId]!.lordId === c.action.targetOfficerId &&
          !isCaptive(c.state, c.action.targetOfficerId),
      ],
      [
        'cannot-induce-own-lord',
        (c) => c.state.officers[c.action.targetOfficerId]!.lordId !== c.officer.lordId,
      ],
      [
        'city-power-insufficient',
        (c) => hasDiplomaticPower(c.state, c.officer.lordId!, c.action.targetOfficerId),
      ],
    ],
    pending: 'action',
    run: (s, a) => executeInduce(s, a.officerId, a.targetOfficerId),
  },
  reward: {
    checks: [
      exists,
      serving,
      ['item-not-found', (c) => !!c.state.items[c.action.itemId]],
      [
        'item-not-in-city',
        (c) => {
          const h = c.state.items[c.action.itemId]!.holder
          return h?.kind === 'city' && h.cityId === c.officer.cityId
        },
      ],
      ['item-undiscovered', (c) => c.state.items[c.action.itemId]!.discovered],
      [
        'officer-items-full',
        (c) => itemsOfOfficer(c.state, c.officer.id).length < MAX_ITEMS_PER_OFFICER,
      ],
    ],
    effect: reward,
  },
  confiscate: {
    checks: [
      exists,
      serving,
      ['item-not-found', (c) => !!c.state.items[c.action.itemId]],
      [
        'item-not-held-by-officer',
        (c) => {
          const h = c.state.items[c.action.itemId]!.holder
          return h?.kind === 'officer' && h.officerId === c.officer.id
        },
      ],
    ],
    effect: reward,
  },
  behead: {
    checks: [
      ['captive-not-found', (c) => !!c.officer],
      ['target-not-captive', (c) => isCaptive(c.state, c.action.captiveId)],
    ],
    effect: (c) => withEvents(removeCaptive(c.state, c.action.captiveId)),
  },
  banish: {
    checks: [
      exists,
      ['already-wandering', (c) => c.officer.lordId !== null],
      ['officer-busy', (c) => isCaptive(c.state, c.officer.id) || !isBusy(c.state, c.officer.id)],
      [
        'cannot-banish-active-lord',
        (c) => isCaptive(c.state, c.officer.id) || c.officer.lordId !== c.officer.id,
      ],
    ],
    effect: banish,
  },
  campaign: {
    checks: [
      [
        'invalid-campaign-size',
        (c) => c.action.officerIds.length >= 1 && c.action.officerIds.length <= MAX_BATTLE_UNITS,
      ],
      [
        'duplicate-officers',
        (c) => new Set(c.action.officerIds).size === c.action.officerIds.length,
      ],
      ['officer-not-found', (c) => c.action.officerIds.every((id) => !!c.state.officers[id])],
      ['officer-not-available', (c) => c.officer.cityId !== null],
      [
        'officers-not-same-city',
        (c) => c.action.officerIds.every((id) => c.state.officers[id]!.cityId === c.officer.cityId),
      ],
      [
        'officer-not-available',
        (c) => c.action.officerIds.every((id) => !isBusy(c.state, id) && !isCaptive(c.state, id)),
      ],
      cityExists,
      ['food-insufficient', (c) => !(c.city.food < 1)],
      [
        'invalid-provisions',
        (c) =>
          Number.isInteger(c.action.provisions) &&
          c.action.provisions >= 1 &&
          c.action.provisions <= c.city.food,
      ],
      targetCity,
      otherCity,
      [
        'target-is-friendly-city',
        (c) => c.state.cities[c.action.targetCityId]!.lordId !== c.city.lordId,
      ],
      [
        'target-not-adjacent',
        (c) => areAdjacent(c.state.adjacency, c.city.id, c.action.targetCityId),
      ],
    ],
    effect: (c) =>
      withEvents({
        ...c.state,
        cities: { ...c.state.cities, [c.city.id]: spendFood(c.city, c.action.provisions) },
      }),
    pending: 'action',
  },
}

export function isEconomyAction<A extends { type: string }>(
  action: A
): action is Extract<A, { type: EconomyType }> {
  return action.type in SPECS
}
export const economyCan = (state: GameState, action: EconomyAction, config: GameConfig) =>
  check(context(state, action, config), SPECS[action.type] as Command<EconomyType>)
export const economyCall = (state: GameState, action: EconomyAction, config: GameConfig) =>
  issue(context(state, action, config), SPECS[action.type] as Command<EconomyType>)

type MonthRun = (
  state: GameState,
  command: PendingCommand,
  config: GameConfig
) => WithEvents<GameState>
export const economyMonthRun: Partial<Record<PendingCommand['type'], MonthRun>> = {}
for (const type of Object.keys(SPECS) as EconomyType[]) {
  const run = SPECS[type].run
  if (run) economyMonthRun[type as PendingCommand['type']] = run as MonthRun
}
