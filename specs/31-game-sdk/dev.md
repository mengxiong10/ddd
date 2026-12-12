# 对局 SDK 开发文档

状态：ready。用户已明确要求完成开发方案后继续实现，沿用已确认设计，不另设确认步骤。

## 方案概述

工厂返回闭包持有状态的 Game 接口，内部继续调用现有纯函数。公开入口收敛类型、常量与实例能力，不再把内部执行器或带 state 的规则查询直接暴露给 UI。删除 store，React 的实例传递、订阅和客户端消息分别由 Context、useSyncExternalStore 和专用消息 Provider 承担。

## 接口设计

- `createGame(initialState: GameState, config?: GameConfig): Game`。
- `Game.getSnapshot(): ReadonlyGameState`；`Game.query: GameQueries`；`Game.canDispatch(action: Action): CommandCheck`；`Game.dispatch(action: Action): DispatchResult`；`Game.subscribe(listener: () => void): () => void`。
- `DispatchResult` 提供 ok/reason/events 及可选历史身份，不附可写状态，也不持有待消费队列。身份语义沿用现有按批引用采集。战斗不构建经营反馈身份。
- 初始状态与配置在创建时复制，提交快照与对外查询结果递归冻结；输入对象不能通过别名改变实例。旧快照仍可读。实例不提供 setState 或配置写入口。
- 玩家入口先检查可识别的现存执行人/作用城归属，再走内部检查；缺失实体留内部原有错误。新增 `not-player-officer`、`not-player-city`。己方合法输入保持既有规则错误顺序；有现存敌方执行人的混合非法输入优先归属错误。阶段动作的阶段与名单守卫沿用现有规则。预判和执行共用入口归属检查，执行不重复调用 canApply。
- 查询按当前实例状态绑定，不要求 UI 传 GameState；普通城池、武将、指令上限、候选身份查询复用现有公式。战斗查询可显式接受不可变演出/预览 BattleState，不修改实时态；地形几何查询也从实例获取。
- 查询按参数与不可变依赖引用缓存；相同参数与依赖返回同一结果，对更新后的计算结果复用未变化的只读结构。缓存归实例、不进存档，随当前状态更新淘汰陈旧输入。
- 状态变更同步提交后通知，无变化/失败不通知；取消订阅幂等。事件仅随派发返回，不能因为状态通知而再次消费事件。监听回调只用于读取/安排界面更新。
- React 的实例 Provider 支持外部注入与应用开局切换；新局创建新实例并重挂载消息作用域，清除旧消息和订阅。useGameQuery 订阅稳定查询结果；局部表现状态不进 SDK。
- 客户端 dispatch 包装只负责把非 battle 返回结果转成消息项；Phaser 同时接收 Game 与该包装，battle 单路消费返回事件，resumeMonth 仍产生经营消息。

## 模块职责与文件

- 新增 `src/core/index.ts`：唯一 SDK 公共入口；`session.ts`：实例、归属与提交；`queries.ts`：绑定规则查询与引用缓存；`feedback.ts`：历史身份；`readonly.ts`：只读与冻结支持。新增关键 SDK 测试。
- 新增 `src/ui/game-context.ts`：实例生命周期及 React 订阅；`src/ui/feedback/provider.ts`：客户端消息队列与命令包装。消息项类型在客户端模块。
- 删除 `src/store/`，原测试按职责迁至 SDK 与客户端；修改 App、开局、经营表单/名册、暂停、战斗场景/HUD/表现查询和消息测试。剧本预览直接依赖 data 公共入口，不绕 SDK 加载剧本。
- 修改依赖与锁文件，移除 Zustand；同步根文档与 PRD 状态，不改冻结回放及原版生成数据。

## 要测的行为

- [ ] 无头创建、输入别名隔离、实例隔离、失败原引用与 RNG、同步提交/取消订阅。
- [ ] 敌将/混合出征/敌城处置拒绝、己城敌俘可处置、预判执行一致、AI/纯规则不受玩家入口约束。
- [ ] 查询引用稳定与失效、嵌套只读、不可污染缓存，战斗选项与原规则相同。
- [ ] 历史反馈在删除/易主/继位后正确，战斗事件单路消费，失败与月末消息正常。
- [ ] React 注入及切换作用域、取消旧订阅；无头全流程回归与桌面/横屏浏览器检查。

## 任务清单

- [x] SDK 创建、玩家入口与关键测试。
- [x] 公共查询、只读契约和历史身份。
- [x] React/Phaser 端到端接入，消息移交客户端，删除 store/Zustand。
- [ ] 关键回归、类型/lint/格式/剧本/构建检查、浏览器检查与文档收尾。

## TDD

是，仅 SDK 新增核心契约使用逐项红绿循环；既有纯规则由冻结回放保护，UI 只保留关键适配测试，不逐组件补测试。

## 质量自检与风险

接口只覆盖实际消费者，无实体 class、镜像状态、事件总线、通用仓储或独立发布工具。规则变化仍只改所属领域，表现变化只改客户端。缓存/冻结不能引入状态写入或 RNG 消费；战斗演出查询必须兼容中间战场，不能误读最终实时战场。深冻结需复用已冻结分支，避免每次全量遍历。输入复制仅创建时执行。归属修复是明确授权的行为差异，其他差异必须报告。若浏览器工具不可用，应明确记录验证缺口。

## 调用示例

```ts
import { createGame } from '../../core'

const game = createGame(initialState)
const unsubscribe = game.subscribe(() => render(game.getSnapshot()))
const candidates = game.query.officersInCity(cityId, { onlyAvailable: true })
const action = { type: 'reclaim', officerId: candidates[0]!.id } as const
const check = game.canDispatch(action)
const result = game.dispatch(action)
// result 包含 ok/reason/events/context；表现层决定如何消费。
unsubscribe()
```

React 用 `useCurrentGame` 读完整快照，或 `useGameQuery(q => q.playerCities())` 订阅稳定查询结果；`useFeedback().dispatch` 在调用 SDK 后仅为非战斗命令追加客户端消息，Phaser 直接读取同一实例并接收该消息包装回调用于续月末。SDK 不依赖此回调。
