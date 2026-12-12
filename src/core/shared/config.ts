/** 内政开发的种类。 */
export type DevelopKind = 'agriculture' | 'commerce'
export type Cost = readonly [gold: number, stamina: number]

/** 固定成本；征兵、交易、输送和出征的变量资源另由领域公式计算。 */
export const DEFAULT_COSTS = {
  reclaim: [50, 8],
  commerce: [50, 8],
  recruit: [0, 12],
  plunder: [0, 12],
  scout: [20, 10],
  patrol: [50, 8],
  banquet: [100, 0],
  transport: [0, 8],
  trade: [0, 12],
  search: [0, 8],
  suborn: [100, 15],
  govern: [50, 8],
  entice: [50, 20],
  alienate: [50, 20],
  instigate: [50, 20],
  induce: [50, 10],
} as const satisfies Record<string, Cost>

export interface GameConfig {
  readonly costs: Readonly<Record<keyof typeof DEFAULT_COSTS, Cost>>
  readonly staminaRecoveryPerMonth: number
  readonly aiLevelUpRate: number
}

export const DEFAULT_CONFIG: GameConfig = {
  costs: DEFAULT_COSTS,
  staminaRecoveryPerMonth: 4,
  aiLevelUpRate: 0,
}
