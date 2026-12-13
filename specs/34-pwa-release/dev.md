# PWA 与版本发布开发文档

状态：done（用户已确认方案与压缩参数，并进一步要求持久双版本、本地切换）。

## 方案与边界

仅改变浏览器接入、素材发布与构建部署，不改 core 或对局状态，不与另一个会话的存档工作耦合。采用 vite-plugin-pwa generateSW，完整 precache，安装成功是开局闸门；新 worker 等待玩家确认，禁止 skipWaiting 自动更新。

默认本地 base=/；Pages 构建注入 /ddd/ 或 configure-pages 返回的路径。TS 素材入口读取 BASE_URL，CSS 由 Vite 重写公共资源路径。缓存包含 JS/CSS/HTML、全部运行图片、字体、图标和许可，不包含生成记录、压缩样图与未引用旧曹操图。单文件超过缓存上限直接构建失败，不静默跳过。

## 接口与职责

- `src/ui/pwa/pwa-gate.tsx`：`PwaGate({children}: {children: ReactNode})`，原生 Service Worker 注册与初次安装闸门、重试、等待更新提示；开发模式跳过离线闸门。不持有对局。
- `vite.config.ts`：PWA manifest、预缓存、版本/commit 常量和资源装配。
- `scripts/art/compress.ts`：显式 `pnpm art:compress` 生成持久压缩版及源文件指纹；`checkCompressed(): Promise<void>` 只检查源图与副本匹配，不编码。压缩四路并行、缓存使用原子写入。
- `scripts/art/prepare-public.ts`：`preparePublic(mode: 'build' | 'dev' | 'test'): Promise<string>`，构建只校验和复制；开发直接暴露 public 中的原图及压缩版。
- `scripts/release.mjs`：`pnpm release <patch|minor|major|X.Y.Z> [--dry-run]`，稳定 SemVer，拒绝脏工作区与非递增版本；校验远端 release 必须可快进，检查后提交版本、建立版本 tag，原子推送 release+tag，不 force、不切换工作区。失败不自动回滚已有提交。
- `.github/workflows/pages.yml`：release push → pnpm frozen install → 校验、构建 → upload-pages-artifact → deploy-pages；串行部署防旧版本覆盖。
- `scripts/art/compression-review.py`：Pillow 生成头像尺寸/质量样图和大图质量样图、HTML 对比页及体积数据。仅输出 artifacts，不覆盖原图；选定参数通过显式 compress 命令应用到持久副本。
- `.agents/skills/release/SKILL.md`：发布调用、Pages 首次设置、验证、失败恢复与回退说明。

## 要验证的行为

- 生产构建包含全部运行素材，CSS 与 registry 路径兼容 /ddd/；元数据不进入发布包。
- 浏览器：首次缓存未完成不挂载游戏，完成后开放；阻断任一素材导致安装失败，重试恢复；断网重载、未访问头像、开局与战斗资源可用。
- 浏览器：第二版下载失败继续旧版，成功等待确认，稍后不刷新，确认后切换版本。
- 发布脚本：三种递增、显式版本、拒绝脏工作区/旧版本/远端分叉；隔离临时仓库验证发布与 tag，不碰真实远端。
- 全量测试、typecheck、lint、生产构建及 skill 校验。

## 任务清单

- [x] 规格与文档地图登记。
- [x] PWA 配置、静态加载、资源路径与版本显示。
- [x] 首次安装、失败重试、更新确认。
- [x] 发布脚本、CI 和 skill。
- [x] 压缩样图与报告（已按用户选定参数生成持久副本）。
- [x] 隔离验证及结果记录。

## TDD

否。本次不改核心规则，发布脚本验证关键行为，PWA 使用实际浏览器验收。

## 质量自检与风险

接口最小，不新增状态管理或通用部署框架。使用现有素材注册表、Vite 构建与 PWA 依赖。安装缓存与对局状态分离。浏览器可能回收离线数据，不能承诺永久离线；需保留重试。原图不批量修改，样图不部署。生成的安装图标由现有城池美术缩放，包含 192 / 512 与 maskable 图标。没有存档时更新将重新开始；上线前需在仓库 Pages 选择 GitHub Actions，环境允许 release 分支部署。另一会话占用 33 编号，本功能使用 34。

## 压缩参数确认

用户评审后选择：头像 256×256、WebP quality 82；地图/卷轴/三城池保持原尺寸、WebP quality 90，透明通道使用无损 alpha。用户进一步确认不在构建时压缩：原图保留在 public/art，压缩图实际落盘到 public/art-compressed；通过路由参数切换（/?art=original 与 /?art=compressed，不提供页面选择器），地图、头像与卷宗边框同步切换。生产包只复制压缩副本到统一 art 路径，不带原图和对比控件。修改原图后显式执行 pnpm art:compress；构建遇到过期副本直接报错。

## 实施验证（2026-12-13）

- 原始 public/art 未修改；public/art-compressed 实际保存 295 张 256×256 头像与五张原尺寸 WebP 大图，源图与编码参数指纹在 generation.json。构建只校验和复制，不调用编码。
- 300 张图合计 33,155,024 → 6,821,972 bytes（31.62 → 6.51 MiB）；Pages 产物约 14.43 MiB。大图逐像素 alpha 与原图相同，头像全部尺寸与透明效果检查通过。
- Chromium 本地开发验证原版/压缩版地址双向切换，头像实际 naturalWidth 为 512 / 256；地图与卷宗路径一起切换。截图与报告位于 artifacts/compression-review。
- Chromium /ddd/ 生产验收：阻断最后一张头像时安装失败且不能开局，重试恢复；完整缓存后断网重载、选剧本/君主、经营 Phaser 地图成功；全部 319 张图片离线 fetch 与 decode 成功，包括战斗材质和未浏览头像。
- 构造第二份本地产物：新版下载失败保留旧版；全部下载完成才提示，稍后不刷新，确认后激活并可断网重载。没有浏览器运行时异常。未在浏览器实际完成一场战斗，战斗规则沿用现有测试。
- 647 项现有测试通过（含另一会话新增项）；两个发布脚本用例覆盖递增、指定版本、dry-run、质量检查失败、正常提交/tag/本地原子推送、脏工作区与远端分叉拒绝。未操作真实远端。
- typecheck、lint、Pages 子路径和根路径构建、冻结锁文件安装、格式与 skill 校验通过。lint 保留既有 Dialog Fast Refresh 警告；保留取消 lazy 后的大 JS 包提示。
- GitHub Pages 线上部署未执行；首次使用仍需仓库 Pages Source=GitHub Actions，并允许 release 环境部署。发布命令要求干净工作区。
- 保留另一会话的 SDK/存档工作；本功能没有实现存档或改变其接口。

## Opening 压缩扩展

将 public/art/opening 的 WebP 纳入 sourceFiles，输出 public/art-compressed/opening。period/territory 宽 512px 等比缩放，其余保留原尺寸，统一 quality 90、alphaQuality 100；未缩图的资源编码更大则保留原 WebP；源指纹标明 opening 策略。OPENING_ART 统一使用 selectedArtBase，字体和许可仍走原路径。压缩版、原版切换后分别验证开局三页的加载路径、透明图、生产副本与离线缓存。

用户补充：取消页面素材选择器，仅通过 /?art=original 与 /?art=compressed 切换本地资源，默认压缩版。

Opening 尺寸补充：用户允许 period 和 territory 缩图。依据画卷内容最大约 258 CSS px，八张 period/territory 图统一宽 512px、等比缩放、quality 90，约覆盖二倍像素显示；其他开局图保留原尺寸。原版和缩图均实际落盘，仅通过地址参数切换。

Opening 扩展验收：period 四图 2,089,560 → 530,018 bytes，territory 四图 1,101,652 → 122,608 bytes；13 张开局图合计 5,308,422 → 2,751,052 bytes（5.06 → 2.62 MiB）。浏览器逐一解码原版/压缩版各 13 张图，验证三页布局与实际缩图宽 512px、约 213–237 CSS px 显示；无页面素材选择器、无运行时异常。其他开局图尺寸与 alpha 不变，原图文件未修改。

## 经营地图入场提示调整

按用户要求移除“正在展开山河画卷”文字及正常加载的全屏遮罩；地图自然显示，保留素材加载失败时的错误提示。不改变 PWA 首次完整资源下载闸门。删除无调用的加载组件与 ready 通知。

## 经营地图加载优化（2026-12-13）

状态：done（用户已要求实施优化）。TDD：否，UI 与素材处理调整，验证生成数据、图像一致性、类型、构建及现有地图测试。

- [x] compress 显式生成三态城池的 alpha≥80 边界与源指纹，checkCompressed 校验元数据未过期；保持原图与压缩参数。
- [x] prepareCityTextures 使用静态边界，保持 320×240 中间纹理与 80×60 显示，不再逐像素读取。
- [x] 开局页面提前解码四张地图图片，场景复用已就绪图片；未就绪走 Phaser loader，预加载失败可重试。
- [x] 验证元数据和旧扫描结果一致、处理后图像一致、地图测试、类型、lint 与生产构建；记录验证范围。

验证结果：

- pnpm art:compress 成功生成三态城池边界 JSON；保持三张 1332×1181 源图与压缩图尺寸和编码参数，构建校验源指纹。
- Chromium 1440×900 实际开局，原图与压缩图三种城池分别使用旧扫描与新边界生成 320×240 纹理，六组逐像素完全相同；地图截图与报告在 artifacts/map-loading/。
- 实际进入经营页未发生百万像素级 getImageData；桌面旧透明扫描三张累计约 65ms（仅扫描循环，不含像素回读），现在由静态边界替代。未进行整段入场耗时的受控前后对比，不据此承诺总耗时降幅。
- 验证首页提前解码地图资源；阻断四张图的预加载，场景仍能经原 loader 重新加载并正常渲染，无运行时异常。未新增等待遮罩。
- 地图 6 项测试、typecheck、改动文件 ESLint、生产构建与 PWA 资源装配通过；保留既有大 JS 包提示。未重跑全量核心规则测试，本次不改 core。

## 经营页首帧黑闪修正

状态：done（用户反馈并要求继续修正）。UI 调整，不改 core。

- [x] shanhe-world 以注册表底图 center/cover 铺底，浅色底色兜底；避免画布初始化期间露出深绿。
- [x] Phaser mount 创建即 visibility:hidden，postBoot 注册 POST_RENDER，场景 ready 且完整首帧渲染后显示；后续实例复用改为保留渲染通知以协调 prepare，卸载时不显示旧 mount。
- [x] App 经营页不应用整页透明淡入；其他界面保持既有过渡。
- [x] 浏览器延迟场景素材、检查首帧前后画布可见性与底图，并验证地图交互；类型、lint、构建验证。

验证：Chromium 1440×900 与 844×390，阻断四张预加载图、延后场景城池加载，确认等待期间画布为 hidden、地图底图 center/cover、经营页无透明淡入；释放加载后画布 visible，点击城池均可打开菜单，未发生运行时异常。截图与报告在 artifacts/map-first-frame/。typecheck、改动文件 ESLint、格式与生产构建通过，保留既有大 JS 包提示。

## 经营地图提前就绪与实例复用

状态：done（用户要求实施）。TDD：否，不改 core；关键异步与生命周期通过实际浏览器验证。

- [x] 地图渲染输入缩窄为城市布局/归属、君主姓名、邻接与玩家身份；开局预热只读剧本摘要，不装配 GameState。
- [x] App 外围持有 UI 专用 WorldMapProvider，管理单个 Phaser 实例、隐藏预热挂载点与 attach/release/reset。地图提供完整帧 prepare、挂载点迁移、回调切换及暂停恢复；销毁/失败结束等待。
- [x] 开局选择变化预热完整城池场景，确认等待对应选择的完整帧再调用现有 newGame；防止取消、更改选择与重复点击造成过期开局。首页恢复同样在准备好完整地图后切页。
- [x] App 在战斗期间保留 WorldScreen，隐藏且暂停输入、渲染、键盘和弹窗；返回同步绘制最新模型后恢复可见，保留镜头。结束游戏清空旧实例，不保留旧对局。
- [x] 浏览器验证预热到正式经营 canvas 身份相同、首帧完整、快速确认/更改/取消、存档恢复、战斗往返实例与镜头保留、隐藏期间不逐帧渲染、缩放 resize 与新局清理；完成类型、lint、现有相关测试与构建。

实施与验证：

- WorldMapProvider 位于 SDK/反馈生命周期外，只持有一个 Phaser 视图与隐藏挂载点。开局预热只使用 scenarioPreview、lordsForScenario（新增君主驻城摘要 cityId）；正式对局仍在确认时按既有路径装配，未改 core。
- prepare 等待完整 POST_RENDER，预热一帧后休眠；经营页在布局阶段迁移既有画布并恢复输入/渲染。渲染内容比较只覆盖城位置/归属/名称、君主姓名、邻接及选中/候选状态，摘要切换到内容一致的 SDK 快照时保留既有城池、旗帜与文字；纯资源数值变化也不重建地图对象。
- Chromium 实测预热到开局 canvas 同一引用，38 座城池容器也全部同一引用；经营页 DOM 出现时画布已经 visible。单次本机检查点击至 DOM 切换约 55ms，非受控前后对比，不承诺所有设备零等待。准备未结束时留在选君主页，完整后一次切页。
- 1440×900 / 844×390：真实开局、城池点选、保存、结束、旧 canvas 清理和首页恢复通过；截屏与报告位于 artifacts/map-reuse/。
- 阻断资源验证快速确认不会先进入空地图；变更君主或返回时期后释放请求，旧确认不能开局；再确认只按最新选择开局。
- 隔离浏览器测试页经真实 SDK 派发 campaign/endMonth、retreat/resumeMonth：战斗期间经营地图 running=false、input=false，500ms 帧数不增加；返回同一 canvas、zoom 完全一致，输入/渲染恢复；resize 到 844×390 后仍复用并适配。此为生命周期验证，不宣称完整战斗操作回归。
- 类型检查、改动文件 ESLint（零错误/警告）、24 项相关既有测试（地图、开局数据、存档与路由）、生产构建及 PWA 装配通过；保留既有大 JS 包提示。没有重新执行全部核心规则测试。

## 素材目录调整

压缩后的头像、开局和山河素材直接存于 `public/art`，开发与生产使用同一路径；移除原图对比、压缩副本及其构建校验。
