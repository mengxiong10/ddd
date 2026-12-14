# 场景图片维护

仓库只保留压缩后的场景图片，开发使用以下正式路径，生产构建自动添加内容哈希：

- `public/art/shanhe/`：地图、512×768 卷轴、1024×256 三态城池图集和按钮 SVG。
- `public/art/opening/`：首页、选择页面、时期/势力图片、444×887 立轴，以及书法字体和 OFL 许可。
- `public/art/battle/`：地形、兵种图集及河流/山地帧索引。

旧场景源位图、无引用剪影、`scene-optimized/` 过渡目录和旧场景压缩脚本已移除。直接替换正式图片，保留当前名称、尺寸、透明与图集布局；不要对现有压缩图反复重编码，需要制作新图时使用仓库外的原稿。

君主选择底图 `opening/lord-map.webp` 经用户确认缩至 1024×577，WebP quality 82、alphaQuality 80、effort 3，保留透明效果；当前约 258 KiB。城池与文字仍由 Canvas 独立绘制。

修改后执行：

```bash
pnpm art:scenes:check
pnpm build
```

检查脚本为 `scripts/art/check-scene-assets.mjs`，验证当前图片尺寸、必需配套文件和城池帧范围/重叠；构建自动执行，不依赖已删除的场景源图、不编码图片。新增运行图片需在 registry 和检查清单中登记。开发页面刷新后检查实际显示。

三态城池图集中每帧 320×240，带 2 像素边缘扩展；位置由 `src/ui/assets/city-frames.json` 指定，地图显示仍为 80×60。更改布局必须同步帧表。shanhe 卷轴的 CSS 与 Phaser 九宫格切片为上下 55、左右 45，更改尺寸时须同步切片。

**独立头像保留**在 `public/art/officers/`，仍用 `pnpm art:portraits` 重新生成头像图集，详见 [头像与精灵图维护](officer-portraits.md)。它们作为编辑素材保留在仓库，发布包只包含头像图集。

## 发布文件名与缓存更新

源文件继续保持以上正式名称。`pnpm build` 会在临时发布目录计算内容 SHA-256，取前 12 位加入文件名，例如 `cover.webp` → `cover.7d91a632cf42.webp`；不重新编码图片。图片、字体、地形 JSON、SVG 等 art 文件均处理，React/Phaser 注册表和 CSS 自动引用发布路径，支持 Pages 子路径。映射已打入 JS，无需手动改名或维护清单。

同一文件内容不变则 URL 不变，修改后 URL 自动变化。修改场景素材后按上述命令检查、构建并正常发布（`pnpm release patch`），PWA 完整下载新版本后仍等待玩家确认切换。不要只覆盖服务器上的图片；需要部署整份构建产物。图标、manifest 和 sw.js 保留稳定入口，PWA 继续通过内容 revision 更新它们。

`pnpm test:release` 包含哈希稳定性、单文件变更、发布排除和 CSS 引用检查。
