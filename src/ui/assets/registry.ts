import type { CityId, OfficerId, Terrain } from '../../store/selectors'

/**
 * 素材注册表（`21-main-flow-ui` 打磨）：UI 取「真实美术」的**唯一入口**，与色块占位解耦。
 *
 * 武将立绘按稳定数字 id 登记；缺图返回 null，由调用方使用统一替代形象。
 * 接入美术时：把生成并后处理过的图放进 `public/art/<category>/<id>.webp`，在对应表登记
 *   `[id]: '/art/officers/139.webp'`，组件零改动即自动改用图片。分批补图、平滑过渡、不阻塞。
 *
 * 一致性：所有图片须遵循 `docs/art-bible.md` 的风格前缀与调色板（与 src/index.css 令牌同源）。
 */

const OFFICER_PORTRAITS: Partial<Record<OfficerId, string>> = {
  2: '/art/shanhe/cao-cao.png',
}
const CITY_ICONS: Partial<Record<CityId, string>> = {}
const TERRAIN_TILES: Partial<Record<Terrain, string>> = {}

/** 正式水墨经营页的分层素材。 */
export const SHANHE_ART = {
  landscape: '/art/shanhe/china-map-detailed.png',
  caoCaoPortrait: '/art/shanhe/cao-cao.png',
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
  return OFFICER_PORTRAITS[id] ?? null
}

/** 城邑图标；缺图返回 null（调用方回退势力色点）。 */
export function cityIcon(id: CityId): string | null {
  return CITY_ICONS[id] ?? null
}

/** 地形贴图；缺图返回 null（调用方回退 terrain-color 语义色）。 */
export function terrainTile(terrain: Terrain): string | null {
  return TERRAIN_TILES[terrain] ?? null
}
