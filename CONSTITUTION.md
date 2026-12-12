# 项目总纲（CONSTITUTION）

## 最高原则

单人开发；可维护性第一；文件与抽象最少；低改动放大；不提前抽象（YAGNI）。

## 项目目标

一款纯前端、单机、回合制策略游戏：以三国为背景，玩家通过**经营**（获取金钱与兵力）与**战斗**（回合制战棋）逐步占领州郡，**统一全国即胜利**。

## 技术栈

- 语言：TypeScript（严格模式）
- 框架/构建：React + Vite；地图与场景表现采用 Phaser 4
- 样式/组件：Tailwind CSS + shadcn/ui
- 状态管理：Zustand
- 持久化：localStorage（本地存档）
- 测试：Vitest（核心逻辑单测）

## 架构原则

React 负责文字、菜单、名册、输入框与弹层；Phaser 4 负责地图、城池、镜头与场景动效。引擎仅属于渲染层，不承载规则或第二份游戏状态。此决定替代原先禁止游戏引擎的约定（见 `22-shanhe-ui-prototype`）；经营页经 `23-shanhe-world-migration` 正式接入，开局三页经 `24-shanhe-opening-flow` 迁移，战斗界面经 `25-shanhe-battle` 全面迁移为 Phaser（含菜单、详情、提示与演出），React 仅挂载；此处是 React 控件分工的战斗专属例外。君主页只读预览以 Canvas 在透明绘图上叠加真实城池，时期页采用绘制的势力示意位图：

- **游戏核心 `src/core/`**：纯 TypeScript，**禁止 import React / Zustand / 任何 UI**。
  - core 只推进已初始化的 `GameState`；不持有、枚举或加载具体剧本数据。
  - 不可变状态推进：`apply(state, action) -> newState`，纯函数、确定性、可单测。
  - 所有规则归此层：经营产出、兵力增长、战斗结算、AI 决策、胜负判定。
  - 随机性通过可注入的 seed/RNG，保证可复现、可测。
- **状态层 `src/store/`**：Zustand store 持有 core 状态、派发 action、对接 localStorage 存档。**不写游戏规则**。Zustand store 即"应用服务层"，不再额外引入应用层。
- **渲染层 `src/ui/`**：React + shadcn/ui 控件、Phaser 场景；仅经 store 读状态与派发 action。**不写游戏规则**。

依赖方向严格单向：对局推进为 `ui → store → core`；开局数据为 `store → data/scenarios → core`。core 不反向依赖任何上层或具体剧本。

## core 内部组织：DDD-lite（函数式）

为防止 `economy.ts` / `ai.ts` 等单文件膨胀成"上帝文件"，`core` 内部按 **限界上下文（bounded context）** 划分，但只取轻量 DDD：

- 采用：**限界上下文分模块 + 聚合 + 值对象 + 领域服务 + 统一语言（沉淀到 `CONTEXT.md`）**。
- **不采用**：仓储（Repository）、应用/基础设施分层、领域事件总线、ORM、贫血/充血实体类。出现真实需求（如第二个事件消费者）前不提前引入，遵循 YAGNI。
- **聚合用函数式实现**：聚合 = 数据类型 + 一组对其操作的纯函数（含不变量校验），契合不可变状态总纲；不使用 class 实体。
- 跨上下文协调保持薄：`game.ts` 的 `apply` 作为总入口，委派给各上下文的命令处理函数。

## 代码与目录约定

```
src/
  core/                  # 纯 TS 游戏核心（无 UI 依赖），按限界上下文组织
    shared/              # 跨上下文值对象/基础类型：Resources、Position、Id、rng
    world/               # 上下文：地图/归属/城池
      city.ts            #   聚合 City + 不变量
      officer.ts         #   聚合 Officer（君主即 Officer，归属用 lordId）
      adjacency.ts       #   州郡邻接图（值对象）
    economy/             # 上下文：经营（金钱/兵力产出、征兵——领域服务）
    military/            # 上下文：部队/战棋战斗
      army.ts            #   聚合 Army / Unit
      battlefield.ts     #   战棋棋盘（值对象）
      battle.ts          #   战斗结算（领域服务）
      movement.ts
    turn/                # 上下文：回合调度
    ai/                  # AI 决策（经营 + 战斗）
    game-state.ts        # 根状态 GameState（聚合各上下文状态）
    game.ts              # apply(state, action) 总入口，编排各上下文
    *.test.ts            # 与被测文件同级
  data/
    scenarios/           # 运行时剧本目录与初始 GameState 装配（向下依赖 core）
      generated/         # 生成产物，禁止手改
  store/                 # Zustand store + 存档
  ui/
    components/ui/        # shadcn 生成的基础组件
    ...                  # 业务组件（地图、城池面板、战棋界面等）
  App.tsx
  main.tsx
```

- 命名：类型 PascalCase；函数/变量 camelCase；文件 kebab-case 或与导出主体一致。
- 模块组织：deep modules——小接口、深实现；每个上下文自带类型与规则，就近放置，不设全局 `types.ts` 巨石，不堆空泛 utils。

## 数据建模原则（经验）

- **单一真相源、禁止冗余状态**：同一事实只存一处。能由其它字段派生的，就用派生函数（selector）求得，不另存一份。
  - 反例（已踩坑）：`City.officerIds` 与 `Officer.cityId` 同时存归属——双向冗余，易不一致。已删除 `officerIds`，统一用 `officersInCity`（基于 `Officer.cityId`）反推。
  - 规则：新增字段前先问"它能否从已有状态推出？"能则不存，写成 selector。双向引用（A 存 B 列表且 B 存 A 引用）默认禁止，只保留其一。

## 配置 vs 内联常量（取舍）

数值放哪要取舍，**`GameConfig` 只收敛极少量平衡旋钮，绝不塞进游戏规则**：

- **进 `GameConfig`（平衡旋钮，仅限三类）**：①玩家行动的**扁平成本**与②**恢复速率**——开垦/招商/征兵的金、体力消耗，每月体力恢复；③**AI 难度旋钮**——简单标量的 AI 行为概率/速度（如 `aiLevelUpRate`），无公式身份、便于整体调难度并在测试注入。它们均为简单标量。
- **内联为领域模块常量（规则身份）**：一切**公式系数 / 除数 / 转化率**、**结算日历**、**固定量纲上限**都属游戏规则——收粮/收税除数、开垦增量公式与随机幅度、征兵的民忠/金转化率、带兵量公式系数（`等级×100+武力×10+智力×10`）、收粮/收税月份、百分制上限 `100`（体力/民忠）。就近放在所属上下文文件、命名清晰。
- **字面量（琐碎守卫）**：`≥1` 门槛、`≥0` 下限等。
- **领域数据**（随对局/各实例不同，如各城农业/商业上限）：放聚合字段（`City`），既不进 config 也不做全局常量。
- 判据一句话：**扁平成本/恢复 → config；公式·除数·转化率·日历·量纲上限 → 内联。改它就是改游戏规则 → 必内联；要平衡请调输入（城属性/上限、起始资源、上述成本旋钮），而非改规则。**

## 测试与质量线

- 默认 TDD：**是，但仅限游戏核心** `src/core/`（经营产出、战斗结算、AI、胜负判定）；UI 不强制测试。
- 测什么：核心规则的关键行为与边界，少而精，不追覆盖率。
- core 必须保持可在无浏览器环境下运行与测试（纯函数 + 可注入 RNG）。

## 范围边界（第一版 MVP）

- 做：38 城多势力节点地图；每局由玩家选择一位君主，其余现存君主均由 AI 控制；经营（征兵/产金等）+ 回合制战棋 + 占领；占领全部城池即胜利；localStorage 存档。
- 战棋规模约束：**棋盘 32×32、双方单位数 ≤ 10/方**（`12-battle` 放宽，替代早期 ≤8×6/≤6 方的占位约束）。
- 不做（第一版）：科技树、武将养成、音效、联机、复杂剧情。
