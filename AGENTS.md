# AGENTS

## 开发方式

- 开发前阅读 [项目总纲](CONSTITUTION.md)；按任务需要查阅下方文档。
- 简单任务直接修改并验证；复杂任务先在对话中确认目标、方案和验收标准，再实施。
- 不强制创建编号功能目录、PRD 或开发文档，也不要求固定审批阶段。
- 架构、规则或使用方式变化时更新对应长期文档；普通修复不必新增文档。
- 单人开发，可维护性第一；保持文件与抽象最少，不提前设计扩展点。

## 架构边界

- 游戏规则只在纯 TypeScript core 中；UI 仅依赖 `src/core/index.ts` 公开的 SDK。
- 同一客户端各页面共用一个对局实例；禁止镜像对局状态。剧本装配、存储、消息消费和演出在 SDK 外部。
- 同一事实只存一处，派生属性通过查询读取；规则查询与实际执行共用规则来源。
- 保持不可变推进、确定性 RNG、失败原因顺序和反馈历史身份。行为保持型重构不得改变这些行为。
- 新版 UI 写在 src/view，纯 TypeScript + PixiJS 8、Layout、PixiUI，全游戏单 WebGL Canvas。竖持自动横屏，允许隐藏输入桥接。保留旧版 React + Phaser 供对照。

## PixiJS 渲染

- 在 `src/view` 优先使用 PixiJS 8 的绘制、遮罩、滤镜和纹理 API。图标、按钮轮廓等矢量图形用 `GraphicsContext`、`GraphicsPath` 或 `svg()`，按图形和样式复用上下文。圆端和圆角用 `stroke` 的 `cap`、`join` 明确指定。
- 渐变用 `FillGradient`，静态图层用 `renderer.generateTexture` 或 `RenderTexture` 合成。新增手写 Canvas 2D 前先核对当前版本的 Pixi API，确有必要时在代码中说明原因。
- 固定图形、渐变和图集帧在重绘间复用。共享资源由持有者管理生命周期，销毁单个节点时只释放它独占的资源。
- 场景切换前后台预载资源，独立资源并行加载。隐藏场景首次布局只计算尺寸和镜头，资源就绪后绘制一次。排查卡顿时分别测量资源等待、合成、首次显示和后续帧，记录设备、DPR 和渲染环境。

## 验证

- core 默认 TDD，只写关键规则与边界测试；UI 不强制新增单元测试。
- 按变更运行相关测试、类型检查和必要构建；界面变更操作真实流程，以桌面 2560×1271、手机横屏 885×406（DPR 3）校对受影响页面。
- 报告实际验证结果、发现的规则偏差和未完成的验证，不把测试通过等同于规则完整。
- 保留工作区已有改动，尊重并行任务的修改边界。

## 按需查阅

- [项目总纲](CONSTITUTION.md)：架构、SDK 契约、建模和质量要求。
- [术语表](CONTEXT.md)：领域概念与规则术语。
- [核心规则实现约束](docs/core-rules.md)：命令、派生状态、月末、战斗与 AI 的边界。
- [经营指令与提示规则](docs/business-command-rules.md)、[手动存档](docs/manual-saves.md)。
- [美术规范](docs/art-bible.md)、[头像维护](docs/officer-portraits.md)、[场景素材维护](docs/scene-assets.md)。
- [发布技能](.agents/skills/release/SKILL.md)：发布、部署验证与回退。
- [剧本数据历史审计](docs/scenario-data-audit.md)、[原版历史差异](docs/original-differences.md)：仅供来源追溯，不作为当前待办。
