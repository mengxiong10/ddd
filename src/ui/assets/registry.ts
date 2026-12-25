import type { OfficerId } from '../../core'
import portraitIndex from './officer-atlases.json'

/**
 * 素材注册表（`21-main-flow-ui` 打磨）：UI 取「真实美术」的**唯一入口**，与色块占位解耦。
 *
 * 武将立绘按稳定数字 id 登记；缺图返回 null，由调用方使用统一替代形象。
 * 接入美术时：把 256×256 图片放进 public/art/officers/<id>.webp，
 * 运行 pnpm art:portraits；名单与图集位置自动生成。
 *
 * 一致性：所有图片须遵循 `docs/art-bible.md` 的风格前缀与调色板（与 src/index.css 令牌同源）。
 */

export type OfficerPortrait = {
  image: string
  key: string
  frame: number
  x: number
  y: number
}

const portraits: Readonly<Record<number, { page: number; frame: number }>> = portraitIndex.portraits
export const PORTRAIT_TILE = portraitIndex.tile
export const PORTRAIT_ATLAS_SIZE = portraitIndex.size

/** 构建映射内嵌于 JS；开发/测试直接读取原名。 */
function artUrl(relativePath: string): string {
  const path = `art/${relativePath}`
  if (!import.meta.env.PROD) return `${import.meta.env.BASE_URL}${path}`
  const hashed = __ART_ASSETS__[path]
  if (!hashed) throw new Error(`Missing published art asset: ${path}`)
  return `${import.meta.env.BASE_URL}${hashed}`
}

/** 正式水墨经营页的分层素材。 */
export const SHANHE_ART = {
  landscape: artUrl('shanhe/china-map-detailed.webp'),
  scroll: artUrl('shanhe/scroll.webp'),
  cityAtlas: artUrl('shanhe/cities.webp'),
  buttonFrame: artUrl('shanhe/button-frame.svg'),
  panelFrame: artUrl('shanhe/panel-frame.svg'),
  commandFrame: artUrl('shanhe/command-frame.svg'),
  menuCloud: artUrl('shanhe/menu-cloud.svg'),
  uiSerif: artUrl('shanhe/ui-serif.woff2'),
  calligraphy: artUrl('opening/calligraphy.woff2'),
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
    SHANHE_ART.cityAtlas,
    SHANHE_ART.panelFrame,
    SHANHE_ART.commandFrame,
    SHANHE_ART.menuCloud,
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
  cover: artUrl('opening/cover.webp'),
  background: artUrl('opening/selection-background.webp'),
  scroll: artUrl('opening/scroll.webp'),
  lordMap: artUrl('opening/lord-map.webp'),
  periods: {
    'period-1': artUrl('opening/period-1.webp'),
    'period-2': artUrl('opening/period-2.webp'),
    'period-3': artUrl('opening/period-3.webp'),
    'period-4': artUrl('opening/period-4.webp'),
  },
  territories: {
    'period-1': artUrl('opening/territory-1.webp'),
    'period-2': artUrl('opening/territory-2.webp'),
    'period-3': artUrl('opening/territory-3.webp'),
    'period-4': artUrl('opening/territory-4.webp'),
  },
} as const

/** 武将立绘/头像；缺图返回 null（调用方回退首字头像）。 */
export function officerPortrait(id: OfficerId): OfficerPortrait | null {
  const entry = Number.isInteger(id) ? portraits[id] : undefined
  if (!entry) return null
  const columns = PORTRAIT_ATLAS_SIZE / PORTRAIT_TILE
  return {
    image: artUrl(`officer-atlases/officers-${entry.page}.webp`),
    key: `officer-atlas-${entry.page}`,
    frame: entry.frame,
    x: (entry.frame % columns) * PORTRAIT_TILE,
    y: Math.floor(entry.frame / columns) * PORTRAIT_TILE,
  }
}

/** 25：独立战斗地形图集及六类兵种图集。 */
export const BATTLE_ART = {
  attackIntro: artUrl('battle/attack-intro.webp'),
  terrain: {
    plain: artUrl('battle/plain.webp'),
    grass: artUrl('battle/grass.webp'),
    river: artUrl('battle/river-tileset-47.webp'),
    mountain: artUrl('battle/mountain-tileset-10.webp'),
    forest: artUrl('battle/forest-tileset.webp'),
    city: artUrl('battle/city.webp'),
    village: artUrl('battle/village.webp'),
    camp: artUrl('battle/camp.webp'),
  },
  riverIndex: artUrl('battle/river-tileset-47.json'),
  mountainIndex: artUrl('battle/mountain-tileset-10.json'),
  units: artUrl('battle/units.webp'),
} as const
