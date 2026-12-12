# 水墨战斗开发文档

状态：done。承接用户批准的计划及 A 样图；用户授权实施。

## 接口与职责

- `battle-movement` 共用 Dijkstra 搜索，保留 `reachableTiles`，新增 `movementPath(state,battle,officerId,to): Position[]`，含起终点、不可达为空。
- `OutcomeEvent` 新增 `battle-step`（action/path/before/after/castSuccess）和 `battle-day`（before/after）只读演出记录。before/after 引用不可变战斗快照，事件不进 GameState。下令/AI 仍复用同一结算器；不增 RNG 调用。
- `store/selectors` 再导出路径与表现需要的合法性查询；store 不计算规则。
- `battle-screen` React 仅负责创建/销毁场景、传 store API。`battle-scene` 编排输入、菜单和演出；`battle-terrain` 管瓦片/水岸与确定性造型，`battle-presentation` 管交互草稿和查询，渲染层均只 import store。
- 战斗 dispatch 的反馈由场景即时消费，战场播放不受全局 toast 遮罩阻断；入场前非战斗队列仍排空。结果按钮仅在演出结束后可触发 resumeMonth。
- 临时 before/after 仅用于表现插值，不提供规则推进能力；销毁场景、续战、跳过时取消定时器和 Tween。

## 质量自检

接口复用 apply/canApply；寻路单源；无需事件总线或第二 store；地形规则与美术解耦；纯 TS 演出记录确定性；UI 生命周期可销毁。局部模块按地图/交互/表现职责分离，不新增通用框架。

## 测试边界与 TDD

核心 TDD：movementPath 的障碍/接敌停步/地形预算；reduceBattleWithEvents 的逐次记录与同 seed 状态/RNG不变。UI 不强制 TDD，测可撤销操作、目标合法性和瓦片邻接；浏览器验收实际交互。

## 任务清单

- [x] 路径查询与关键测试。
- [x] 玩家/AI/日界有序演出记录与回归。
- [x] A 风格瓦片、兵种素材及来源记录。
- [x] Phaser 战场、镜头、选择与全套菜单。
- [x] 动作/技能/敌军/日界演出、设置与跳过。
- [x] 入场、反馈、战果续月末接线及旧 UI 清理。
- [x] 桌面/横屏验收与项目检查。

## 验收记录（2026-12-12）

- Vitest：58 文件、633 测试通过；typecheck、lint、生产构建通过。lint 保留 10 条既有 Fast Refresh 警告；Phaser 共享包仍有大于 500 kB 的构建提示。
- Chromium 1440×900、844×390 实际点击：选将、移动预览/取消、非法目标提示、普攻、休息、技能列表逐层返回、指定目标技能、自身技能成功/失败、MP 扣除、敌军逐将播放与跳过、日界推进、撤退/胜利后 resumeMonth、七张地图、玩家防守均通过，无浏览器错误。
- Chromium 触屏模拟：触摸选将/原地菜单、双指缩放、拖动不误点、防守回合推进或即时胜负均通过。桌面缩为手机横屏时保持相对缩放并重新聚焦所选部队，菜单与部队不脱离。
- 正式剧本截图使用真实相邻敌城和稳定武将身份：公孙瓒对公孙度、地图 2。`review-desktop.png` 为移动范围、`review-action.png` 为人物旁菜单、`review-mobile.png` 为横屏菜单、`review-intro.png` 为 Phaser 对阵提示。其余技能和战果截图来自受控测试对局，不作为剧本身份/数值的验收证据。
- 所有旧战斗 SVG/React 菜单、详情、概览、战果、入场弹窗及专属视口实现已删除。经营页与守军/继位选择仍走原有入口；战斗内无生产 core 直导。
- 轻量重构：寻路仅一次实现；HUD、瓦片、纯交互查询与场景分离；演出设置仅为本地 UI 偏好，不入对局存档。技能按火/水/恢复/状态/风五个视觉族共享基础演出，不改变技能规则，不逐个复刻原版电影动画。

## 30 接口与查询收敛（2026-12-12）

Phaser 不再比对/逐条清理新反馈，不在派发前重复完整校验。技能选项与合法目标改查 core battleOptions，范围显示保持独立；演出和失败提示不变。 详见 [30 实施记录](../30-core-store-ui-refactor/dev.md)。
