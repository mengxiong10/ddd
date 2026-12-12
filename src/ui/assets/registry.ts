import type { OfficerId } from '../../store/selectors'

/**
 * 素材注册表（`21-main-flow-ui` 打磨）：UI 取「真实美术」的**唯一入口**，与色块占位解耦。
 *
 * 武将立绘按稳定数字 id 登记；缺图返回 null，由调用方使用统一替代形象。
 * 接入美术时：把图片放进 public/art/officers/<id>.webp 并更新 PORTRAIT_RANGES；
 * 名单由连续区间表达，组件无须修改。
 *
 * 一致性：所有图片须遵循 `docs/art-bible.md` 的风格前缀与调色板（与 src/index.css 令牌同源）。
 */

// 已完成的头像 ID 区间；保留缺图空洞，新增文件不会自动改变注册名单。
const PORTRAIT_RANGES = [
  [1, 234],
  [236, 245],
  [250, 250],
  [265, 266],
] as const

/** 正式水墨经营页的分层素材。 */
export const SHANHE_ART = {
  landscape: '/art/shanhe/china-map-detailed.png',
  scroll: '/art/shanhe/scroll.png',
  cityPlayer: '/art/shanhe/city-castle-player.png',
  cityEnemy: '/art/shanhe/city-castle-enemy.png',
  cityEmpty: '/art/shanhe/city-castle-empty.png',
} as const

/** 开局三页的分层美术；文字、控件和势力归属均由 UI 实时绘制。 */
export const OPENING_ART = {
  cover: '/art/opening/cover.webp',
  background: '/art/opening/selection-background.webp',
  scroll: '/art/opening/scroll.webp',
  silhouette: '/art/opening/lord-silhouette.webp',
  lordMap: '/art/opening/lord-map.webp',
  periods: {
    'period-1': '/art/opening/period-1.webp',
    'period-2': '/art/opening/period-2.webp',
    'period-3': '/art/opening/period-3.webp',
    'period-4': '/art/opening/period-4.webp',
  },
  territories: {
    'period-1': '/art/opening/territory-1.webp',
    'period-2': '/art/opening/territory-2.webp',
    'period-3': '/art/opening/territory-3.webp',
    'period-4': '/art/opening/territory-4.webp',
  },
} as const

/** 武将立绘/头像；缺图返回 null（调用方回退首字头像）。 */
export function officerPortrait(id: OfficerId): string | null {
  return Number.isInteger(id) && PORTRAIT_RANGES.some(([first, last]) => id >= first && id <= last)
    ? `/art/officers/${id}.webp`
    : null
}

/** 25：A「淡墨宣纸」战斗瓦片及六类兵种图集。 */
export const BATTLE_ART = {
  terrain: '/art/battle/terrain.webp',
  units: '/art/battle/units.webp',
} as const
