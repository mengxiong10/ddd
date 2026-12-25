# 三国·山河

一款水墨风格的纯前端、单机回合制三国策略游戏。选择剧本与君主，通过经营城池、招揽武将、调兵出征和战棋对战争夺天下。

## 游戏内容

- 四个历史时期剧本、38 座城池，可选择剧本中的君主开局，其余势力由 AI 控制。
- 城池经营、征兵、道具赏赐、武将搜寻、俘虏处置与外交指令，按月推进经营与出征结算。
- 32×32 战棋地图，包含兵种、地形、天气、计谋与战斗 AI。
- 三个本地手动存档位，可从首页恢复对局；存档保存在当前浏览器的 localStorage 中。
- 支持安装为 PWA，全部运行资源缓存完成后可离线游玩；新版本下载完成后由玩家确认更新。

全程使用横屏布局，手机竖持时自动旋转游戏画面，无需手动旋转。需要浏览器支持 WebGL。

## 本地运行

使用 Node.js 22.12 或更新的 Node.js 22 版本，以及 pnpm 10.33.0（版本见 `package.json`）。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

默认访问 <http://localhost:8888>，实际地址以终端输出为准。

构建并预览生产版本：

```bash
pnpm build
pnpm preview
```

构建产物位于 `dist/`。PWA 离线与更新流程应在生产构建预览或 HTTPS 部署中验证。

## 常用命令

| 命令                       | 用途                             |
| -------------------------- | -------------------------------- |
| `pnpm dev`                 | 启动开发服务器                   |
| `pnpm build`               | 校验素材、检查类型并构建生产版本 |
| `pnpm preview`             | 本地预览构建产物                 |
| `pnpm typecheck`           | TypeScript 类型检查              |
| `pnpm lint`                | ESLint 检查                      |
| `pnpm test`                | 运行 Vitest 测试                 |
| `pnpm test:watch`          | 监听模式运行测试                 |
| `pnpm test:release`        | 检查发布脚本与发布资源处理       |
| `pnpm format:check`        | 检查格式                         |
| `pnpm art:portraits`       | 根据独立头像重新生成图集与索引   |
| `pnpm art:portraits:check` | 检查头像图集是否与源图一致       |
| `pnpm art:scenes:check`    | 检查场景素材及帧表               |

修改头像后需显式重新生成图集；构建只校验与打包，不编码图片。详见[头像维护](docs/officer-portraits.md)与[场景素材维护](docs/scene-assets.md)。

## 项目结构与架构

技术栈为 TypeScript、PixiJS 8、PixiJS Layout、PixiUI、Vite 与 Vitest。游戏从封面到战场复用一个 WebGL 画布。开发模式下 `/legacy.html` 可运行保留的 React + Phaser 旧版，新旧版共用本地存档。

```text
src/
  core/                 纯 TypeScript 游戏规则与对局 SDK
    economy/            经营命令与月末效果
    military/           战斗、技能及战后处理
    world/              城池、武将、归属与派生查询
    turn/               月末推进与暂停恢复
    ai/                 AI 经营与出征决策
    shared/             共享类型与随机数
    index.ts            SDK 公共入口
  data/scenarios/       剧本装配与初始状态
    generated/          直接维护的剧本 JSON 数据
  view/                 PixiJS 入口、控件、开局、经营、战斗与客户端反馈
  ui/                   旧版界面、可复用的无框架逻辑和资源索引
  saves.ts              浏览器本地存档读写
public/art/             美术素材、头像与图集
scripts/                素材维护及版本发布脚本
docs/                   长期规则、维护说明与美术参考
```

对局由 `createGame` 创建的无框架 SDK 实例持有，经营与战斗共用实例。UI 通过 `src/core/index.ts` 读取只读快照、查询规则及派发命令；游戏规则集中在 core，剧本加载、存储、中文反馈与演出在外部处理。

## 开发约定

开发前阅读 [AGENTS.md](AGENTS.md)与[项目总纲](CONSTITUTION.md)，按需查阅[术语表](CONTEXT.md)及相关规则文档。简单任务直接修改并验证；复杂任务先在对话中确认目标、方案和验收标准，再实施。不强制创建 PRD、开发文档或编号功能目录。架构、规则或使用方式变化时更新对应长期文档。

SDK 契约见项目总纲，领域实现约束见[核心规则](docs/core-rules.md)，存档约定见[手动存档](docs/manual-saves.md)。

剧本数据直接维护在 `src/data/scenarios/generated/`，保留已有城池、武将与道具的数字 ID。经营规则说明见[经营指令规则](docs/business-command-rules.md)。

## 发布

工作区需干净，且已配置可推送的 `origin`。以下命令先运行质量检查与构建，再递增版本、创建提交和 tag，并推送至远端 `release` 分支：

```bash
pnpm release patch
```

也支持 `minor`、`major` 或明确版本号，如 `pnpm release 0.2.0`。仅执行发布预检可使用 `pnpm release patch --dry-run`；该命令仍会访问远端并运行检查，但不会创建版本提交、tag 或推送。

`release` 分支推送后触发 GitHub Actions 部署 GitHub Pages。仓库需将 Pages 来源设为 GitHub Actions，并允许 `release` 分支部署到 `github-pages` 环境。部署结果以 Actions 工作流为准。

确认 GitHub Pages 部署成功后，在同一发布提交上运行 `npm run deploy:hsk`，本地构建并更新花生壳现有托管资源。需要已安装 `hsk-cli`、Python 3，并配置有文件托管权限的花生壳 API Key；密钥不写入项目。花生壳构建使用域名根路径，供 https://sanguoshanhe.gicp.fun/ 访问。

部署至子路径时设置 `PAGES_BASE_PATH`（例如 `/ddd/`）；Pages 工作流会自动传入该路径。生产素材文件名自动包含内容哈希，更新时应部署完整 `dist/`。
