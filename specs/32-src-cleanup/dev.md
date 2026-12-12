# src 清理开发文档

状态：done。

## 实施清单

- 删除 labels 中无调用的 personalityLabel、专属标签表和类型导入；仅本文件使用的内部声明取消导出。SDK 公共入口、动态加载入口和跨模块使用者保留。
- 删除 refactor-replay、config-tables、command-metadata、city-menu-layout、act-draft、number-stepper 六份测试及前三者对应快照。
- 删除 battle-presentation 中的哈希快照用例与快照文件，保留直接行为断言。
- 将 refactor-replay 中多条件失败原因优先级的独立断言移入 economy/command.test.ts。
- 删除 game.test.ts 重复的 reclaim/commerce/endMonth 成功冒烟及经营 canApply 转发校验；保留反馈契约、组合操作、确定性和阶段流程。
- 不改核心独立公式与边界用例，不新增替代历史快照的测试框架或抽象。

## 验证

基线：180 个 src 文件、66 个测试文件、673 项测试通过。

完成后运行 npm test、npm run typecheck、npm run lint、npm run build、npm run check:scenarios，并检查改动文件格式、残留引用和孤立快照。统计 src 的文件、用例和物理行净减少量；生产变化仅死代码与导出可见性，不涉及视觉行为，不以单测代替浏览器验收。

## 实施结果（2026-12-12）

- src 文件 180 → 170：删除六份测试与四份快照；净减少 506 物理行（按 git diff --numstat 的删除减新增统计，含测试和快照，不含规格文档）。
- 测试 673 → 644，净减少 29 项；game.test.ts 删除 11 项重复冒烟/预判转发测试；多条件失败优先级断言已原样迁入经营 command 测试。
- 删除 personalityLabel 及其专属数据；29 个仅本模块使用的声明取消 export，保留实现。SDK 公共入口及动态 createBattleScene 入口未改。
- 以 main.tsx、SDK 公共入口及剩余测试为根重新检查静态导入、再导出和六处动态导入；没有孤立文件或快照。world/fixture.ts 仍被测试使用，vite-env.d.ts 为编译声明，均保留。
- npm test：60 个文件、644 项全部通过；typecheck、check:scenarios、build 通过；lint 零错误，保留既有 Dialog Fast Refresh 警告。构建保留既有大于 500 kB 的 chunk 提示。
- 改动的 src 文件和本规格格式检查、git diff --check 通过。未进行浏览器检查；本次没有调整运行时 UI 或规则。
- 未修改现有 public/art/officers 的头像工作；恢复检查产生的已跟踪 tsbuildinfo，避免提交构建缓存。
