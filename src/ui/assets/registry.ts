import type { OfficerId } from '../../core'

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
const PORTRAIT_RANGES = [[1, 295]] as const

/** 原图对比仅在本地开发开放；发布包只包含选定的压缩图。 */
const USE_ORIGINAL_ART =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('art') === 'original'
const selectedArtBase = `${import.meta.env.BASE_URL}${import.meta.env.DEV && !USE_ORIGINAL_ART ? 'art-compressed' : 'art'}/`
const largeArtExtension = USE_ORIGINAL_ART ? 'png' : 'webp'

/** 正式水墨经营页的分层素材。 */
export const SHANHE_ART = {
  landscape: `${selectedArtBase}shanhe/china-map-detailed.${largeArtExtension}`,
  scroll: `${selectedArtBase}shanhe/scroll.${largeArtExtension}`,
  cityPlayer: `${selectedArtBase}shanhe/city-castle-player.${largeArtExtension}`,
  cityEnemy: `${selectedArtBase}shanhe/city-castle-enemy.${largeArtExtension}`,
  cityEmpty: `${selectedArtBase}shanhe/city-castle-empty.${largeArtExtension}`,
} as const

// 页面间复用已解码的静态素材，不持有 Phaser 实例或对局状态。
const worldImages = new Map<string, HTMLImageElement>()
const warmingWorldImages = new Map<string, Promise<void>>()

export function decodedWorldImage(url: string): HTMLImageElement | undefined {
  return worldImages.get(url)
}

/** 预加载不阻塞开局；失败留给场景正常加载并显示现有错误提示。 */
export function preloadWorldImages(): void {
  for (const url of [
    SHANHE_ART.landscape,
    SHANHE_ART.cityPlayer,
    SHANHE_ART.cityEnemy,
    SHANHE_ART.cityEmpty,
  ]) {
    if (worldImages.has(url) || warmingWorldImages.has(url)) continue
    const image = new Image()
    image.src = url
    const loading = image
      .decode()
      .then(() => {
        worldImages.set(url, image)
      })
      .catch(() => undefined)
      .finally(() => {
        warmingWorldImages.delete(url)
      })
    warmingWorldImages.set(url, loading)
  }
}

/** 开局三页的分层美术；文字、控件和势力归属均由 UI 实时绘制。 */
export const OPENING_ART = {
  cover: `${selectedArtBase}opening/cover.webp`,
  background: `${selectedArtBase}opening/selection-background.webp`,
  scroll: `${selectedArtBase}opening/scroll.webp`,
  lordMap: `${selectedArtBase}opening/lord-map.webp`,
  periods: {
    'period-1': `${selectedArtBase}opening/period-1.webp`,
    'period-2': `${selectedArtBase}opening/period-2.webp`,
    'period-3': `${selectedArtBase}opening/period-3.webp`,
    'period-4': `${selectedArtBase}opening/period-4.webp`,
  },
  territories: {
    'period-1': `${selectedArtBase}opening/territory-1.webp`,
    'period-2': `${selectedArtBase}opening/territory-2.webp`,
    'period-3': `${selectedArtBase}opening/territory-3.webp`,
    'period-4': `${selectedArtBase}opening/territory-4.webp`,
  },
} as const

/** 武将立绘/头像；缺图返回 null（调用方回退首字头像）。 */
export function officerPortrait(id: OfficerId): string | null {
  return Number.isInteger(id) && PORTRAIT_RANGES.some(([first, last]) => id >= first && id <= last)
    ? `${selectedArtBase}officers/${id}.webp`
    : null
}

/** 25：独立战斗地形图集及六类兵种图集。 */
const battleArtBase = `${import.meta.env.BASE_URL}art/battle/`
export const BATTLE_ART = {
  terrain: {
    plain: `${battleArtBase}plain.webp`,
    grass: `${battleArtBase}grass.webp`,
    river: `${battleArtBase}river-tileset-47.webp`,
    mountain: `${battleArtBase}mountain-tileset-10.webp`,
    forest: `${battleArtBase}forest-tileset.png`,
    city: `${battleArtBase}city.webp`,
    village: `${battleArtBase}village.webp`,
    camp: `${battleArtBase}camp.webp`,
  },
  riverIndex: `${battleArtBase}river-tileset-47.json`,
  mountainIndex: `${battleArtBase}mountain-tileset-10.json`,
  units: `${battleArtBase}units.webp`,
} as const
