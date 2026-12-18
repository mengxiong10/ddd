# AGENTS

开发前必读 [CONSTITUTION.md](CONSTITUTION.md)（项目总纲）与 [CONTEXT.md](CONTEXT.md)（术语，若已存在）。
所有开发按 `specs/NN-<feature>/` 下的 `prd.md` 与 `dev.md` 约束进行，不要绕过文档直接堆代码。

## 架构红线

- **对局 SDK（`31-game-sdk`）**：core 公共入口为 `src/core/index.ts`，工厂 `createGame` 创建无框架实例，公开深只读快照、稳定规则查询、玩家预判/dispatch 和 subscribe。UI 禁止导入 core 内部模块；不向 UI 暴露纯规则执行器。React 使用 Context + useSyncExternalStore，Phaser 共用实例；无统一 GameStore、Zustand 或镜像对局状态。SDK 固定历史反馈身份，客户端管理消息消费、中文和演出，战斗结束后显式续月末。剧本装配与存储读写在 SDK 外部。

- 依赖方向单向：对局推进为 `ui → core 公共 SDK → 内部纯规则`；外部开局装配调用 `data/scenarios` 后向 SDK 注入初始状态。core 只推进已初始化的 `GameState`，不持有、枚举或加载具体剧本。
- `src/core/` 为纯 TS，禁止 import React / Zustand / 任何 UI。
- 游戏规则只写在 `core`；SDK 实例持有对局与配置；`ui` 只渲染、管理表现状态与派发 action，存储读写在外部。
- `core` 内部按限界上下文组织（world / economy / military / turn / ai / shared），采用 **DDD-lite（函数式）**：聚合=数据类型+纯函数、值对象、领域服务、统一语言。
- 不引入仓储/应用层/事件总线/实体 class；YAGNI，出现真实需求前不提前抽象。
- 跨上下文协调只走 `core/game.ts` 的 `apply` 总入口委派；上下文之间不互相深耦合。
- **统一命令入口（`29-config-driven-refactor`）**：经营命令不再导出 `canX` 或重复的校验/扣费下令包装。`economy/index.ts` 的 `SPECS` 同条声明有序 `checks`、纯 `effect`、`pending` 与可选月末 `run`；`economy/command.ts` 统一构造上下文、预判和执行。`canApply/canDispatch` 仅读同一检查表，真实执行只检查一次，失败保留 state 原引用与空事件；不得通过执行后回滚实现预判。
- **命令配置与成本（`29-config-driven-refactor`）**：`SPECS` 的 key 即 action type，检查按顺序返回首个 `ReasonCode`；通过后统一固定扣费 → 领域效果 → 入队。固定成本为 `GameConfig.costs[命令] = readonly [gold, stamina]`，免费命令默认零成本；征兵/交易/输送/随军粮草的变量资源由领域公式处理，与固定费用各扣一次。动态上限使用扣除固定成本后的预算，UI 只读取 SDK 实例查询。`economyMonthRun` 从同表收集 run，未声明 run 的即时占人命令月末为空操作。Action/PendingCommand 保留判别式形状，不存重复 commandType。
- 占人指令只传 `officerId`（不传 `cityId`）：作用城 = `officer.cityId`（单一真相源）。`scout` 例外，额外带真输入 `targetCityId`（被侦察的敌城）。
- 归属（只能指挥自己的将）在 SDK 的玩家入口统一校验；底层 `apply` 保持极简、actor-agnostic。`canDispatch/dispatch` 共用 SDK 归属检查，普通执行人按 `officer.lordId===state.playerLordId`，出征逐名校验；现存敌将优先返回 `not-player-officer`，缺失实体仍由原规则返回原因。AI 保留内部路径，只对自己麾下武将造 action。`lordId` 不作为 Action 字段。
- **所有占人指令均入队** `GameState.pendingCommands`（带 `type` 的判别式并集），由 `turn` 层经 `economy/registry` 的 `economyMonthRun` 表按 `type` 分派执行（与 `game.apply` 经同表 `can/call` 分派同构）：有月末效果者执行其 `run`（掠夺/移动/输送/搜寻/招降/外交）；**即时生效指令**（开垦/招商/出巡/治理/交易/侦察/征兵）效果已于下令时结算，无 `run`、月末为空操作、仅作占用标记。**占用中为派生**（`world/queries.isBusy` = 被某条 pending command 引用），不存 `Officer.busy`——**占人=入队、释放=出队**（详见下方"占用为派生"红线）。月末顺序固定：`pendingCommands → settle（收粮/收税）→ 体力恢复 → 月份+1`（队列在月末清空即所有派生占用归零，无独立"回城"置位步骤）。`pendingCommands` 内部两趟执行：先所有非 `campaign`（掠夺/即时类等）按入队序，再所有 `campaign`（出征）按入队序。
- **俘虏为派生状态、不存字段**：`officer.lordId !== 所在城.lordId` 即俘虏（`world/queries.isCaptive`）。"在任武将"（`officersInCity(onlyAvailable)`）排除俘虏；占领只改 `city.lordId`，守军原地自动成俘虏。**占人例外（武将月末改变位置）**：出征——胜方进驻目标城、败方按战后命运被俘/逃跑/战死（`cityId` 由 `military/aftermath.resolveCampaignOutcome` 改写）；移动——月末落到目标己方城（`cityId` 由 `executeMove` 改写）。两者位置均由月末执行改写、turn 层无特例。`pendingCommands` 非 campaign 趟含掠夺/移动/输送，campaign 趟含出征。
- **城邻接拓扑放 `GameState.adjacency`**（值对象，fixture 播种）：非全局常量、不进 config，使 `apply/canApply` 签名不变、可注入测试、随存档序列化。
- **道具加成只经 `queries.effectiveOfficer` 收敛**：道具对武力/智力的加成是派生，不写回 `Officer` 存储字段。所有用到武力/智力的公式（带兵量、开垦/招商增量、掠夺产出、重选君主智力比较）输入一律取 `effectiveOfficer(state, officerId)`，`troopCapacity(o)` 等纯公式签名不变。新增此类公式时同样吃有效值。
- **武将忠诚派生君主恒 100**：`Officer.loyalty` 为存储字段，但对外读取走 `queries.officerLoyalty`——君主（`officer.lordId===officer.id`）恒返回 100（即便经重选君主换人也成立），赏赐/没收对君主跳过写入。
- **即时·不占人指令**：赏赐/没收（及分配）效果在下令瞬间结算，**不入 `pendingCommands`（故 `isBusy` 派生为假、不占用）、不耗 RNG**，且**不校验占用**（君主对武将下令，武将本月仍可被其他指令占用）。归属（己方）由 SDK 玩家入口校验，底层规则不重复校验。
- **登场/在野/未发现（`06-debut-search`，`20-original-scenarios` 统一模型）**：本剧本的现存与未来武将/道具从开局起均在 `GameState.officers/items`，不设独立待登场池。未登场由位置为空派生：`Officer.cityId=null`、独立待登场道具 `Item.holder=null`；二者必带 `appearanceConditions={birth,recruiterId,cityId}`。`world/debut.runDebuts` 在月末「月份+1」后按武将数字 id 升序、再按独立道具数字 id 升序处理，武将判 `year≥birth+16`、道具判 `year≥birth`，指定城为空时随机选城并消费 RNG。`Officer.lordId=null` 仍表示无主；只有已登场且位于城市的无主武将才是在野候选。未登场实体不参与城市、指令、战斗或搜寻。
- **未登场武将装备直接持有（`20-original-scenarios`）**：装备从开局起进入 `GameState.items`，holder 直接指向未登场武将并保留 `equipSeq`、`discovered=true`；道具随持有者不可操作，武将登场只填 `cityId`，装备自然生效，不做二次物化。
- **性格单值双表解读**：`Officer.personality`（`0..4`）单存一处；君主表（和平/大义/奸诈/狂人/冒进）/普通武将表（忠义/大志/贪财/怕死/卤莽）由 `lordId===id` 派生切换、不另存第二份；重选君主后新君主自动改用君主表解读其原值。文字标签属 UI，不入 core。
- **无己方执行人的处置类指令归属口径**：处斩/流放（目标可能是敌方俘虏，无己方执行人）按**作用城归属**（`city.lordId===playerLordId`）在 SDK 玩家派发口校验，区别于占人指令按执行人归属（`officer.lordId===playerLordId`）；底层规则执行器仍 actor-agnostic、不校验归属。
- **下令 vs 战斗结算分上下文**：所有指令的**下令阶段**（`checks`/`effect`：校验、扣本城资源、占人、入队）归 `economy/`，形态一致、与指令面板对应；**战斗的战中/战后结算**（`military/battle` + `military/aftermath`：战斗、占领、败军命运、君主遭劫）归 `military/`。两半经 `game.apply`、`turn/pending` 两个既有分派点接线，互不 import。经营领域的月末执行（掠夺破坏本城、收粮收税）仍就近留 `economy/`。
- **城状态自治月末事件归 `world/`（`09-city-disaster`）**：灾害破坏/生成/恢复**不挂在任何玩家指令上**、只读写 `City` 的状态/防灾值/资源字段，故归 `world/disaster.runDisasters`，区别于「挂在指令延后效果上的月末执行（掠夺破坏/收粮收税）就近留 `economy/`」。判据：月末某段逻辑是否是某条玩家指令的延后效果——是→economy，否（城状态自治）→world。`City.status`（`'normal'|'famine'|'drought'|'flood'|'riot'`）与 `disasterPrevention` 为不可派生的城自治真相、必存；破坏的逐字段变换（`applyDisasterDamage`）与 `ravage` 同位收敛在 `world/city.ts`，`disaster.ts` 只管 RNG 判定与按城（id 升序）遍历编排。月末固定顺序**纯追加**为 `pendingCommands → settle → 体力恢复 → 月份+1 → 登场 → 灾害（runDisasters）`，不挪动既有步骤、不改 6/10 收粮与 3/6/9/12 收税日历。治理指令的下令阶段照旧归 `economy/govern`。
- **外交指令归经营·月末（`10-diplomacy`）**：招揽/离间/策反/劝降四条 `占人 ✓ · 效果=月末`，下令阶段与月末执行（含 territorial `lordId`/`cityId` 改写）就近收敛于 `economy/diplomacy.ts`，沿用招降在 economy 改归属的先例，**不**触 `military`/`world/succession`。目标用 `targetOfficerId`（敌方武将/太守/君主），`PendingCommand`/`Action` 四分支同形。招揽/离间/策反共用三关（智力差→忠诚→性格，内部 `runThreeGates` 去重）、劝降另套关（城池压制+智力差+君主性格、无忠诚关）。
- **太守为派生（`world/queries.governorOf`，`10-diplomacy`）**：某城太守 = 君主正驻该城则为君主、否则本城在任武将中有效智力最高者（平局取 id 最小）；零存储字段。策反目标须为**非君主太守** → 君主即太守时不可策反 → 分裂城永不含原君主 → **策反不触发重选君主**（结构上免除接 succession）。
- **core actor-agnostic 的显式例外（`10-diplomacy`）**：劝降「玩家君主免疫」是**游戏规则**（非归属校验），`executeInduce` 显式读 `state.playerLordId`、目标为玩家君主即失败（防 AI 劝降玩家君主）。此为底层规则的显式例外；SDK 入口另按 31 校验玩家归属，AI 仍按自身策略读取玩家身份。
- **兵种=基础存储 + 有效派生（`11-troop-types`，`20-original-scenarios` 扩展）**：`Officer.troopType` 只存**基础兵种**（fixture 可信播种、不跑 >105 门槛）；**有效兵种**与**移动力**经 `queries.effectiveTroopType`/`officerMovement` 派生、**不写回 Officer**，与 `effectiveOfficer`（有效武力/智力）同构。有效兵种 = 基础兵种被所持「改兵种」道具按装备先后依次覆盖（后者覆盖前者）、门槛（玄兵智力>105/极兵武力>105）取 `effectiveOfficer` 的有效值实时判定（故没收道具会回退）。改兵种字段 `0..6`：`0` 不改、`1` 水军、`2` 玄兵、`3` 极兵、`4` 骑兵、`5` 步兵、`6` 弓兵；仅玄/极有属性门槛。兵种规则收敛在纯模块 `world/troop-type.ts`（移动力表/门槛常量/`resolveOverride`）。下游（战斗）需要时**临场读** `effectiveTroopType`，不预埋。
- **原版剧本稳定数字身份与共享目录（`20-original-scenarios`）**：剧本数据直接维护在 `src/data/scenarios/generated/`，共享 `cities/officers/items/adjacency` 与四份时期状态由 `src/data/scenarios/index.ts` 合并、创建初始 `GameState`。core 不枚举或加载具体剧本。`CityId/OfficerId/ItemId` 均为从 1 开始的普通 number、各自独立编号空间，既有数字 ID 保持稳定。所有按 id 的遍历、RNG 消费与平局规则采用数字升序。单剧本同一道具至多一件。
- **原版共享地图数据（`20-original-scenarios` 扩展）**：`City.x/y` 是跨剧本固定的 `12×9` 世界网格坐标，只服务布局与开战时派生攻击方向，不派生邻接；出征可达性仍唯一读取 `GameState.adjacency`。`City.battleMapId` 引用稳定数字 `BattleMapId 1..7`，同城跨剧本固定。七张 `32×32` 纯地形地图直接维护在 `src/data/scenarios/generated/`，由 `createScenarioState` 构造 `GameState.battleMaps` 注入 core；core 不 import 具体地图。`BattleMap` 只存地形，唯一 `city` 格直接作为胜负点；攻方出生点按出发城相对目标城的八方向、守方出生点按城池格，在开战时依原版 `dFgtIntPos` 动态计算；禁止 `plains` 生产占位或未知 id 静默回退。
- **空城是可占领领土（`20-original-scenarios`）**：`City.lordId=null` 表示未归属，不造中立君主；空城跳过 AI 与灾害且不消费对应 RNG，仍按既有规则收粮/收税。移动仍只允许己方城，空城只能经出征占领。
- **装备顺序经 `holder.equipSeq`、不拆归属模型（`11-troop-types`）**：保留 `ItemHolder` 判别式（属城 XOR 属将的结构安全不变），officer 分支加 `equipSeq` 表达装备先后；`itemsOfOfficer` 按 `equipSeq` 升序返回。**唯一**写 officer-holder 的路径是 `economy/reward`，由它算 `nextEquipSeq = 1 + 该将现有最大 seq`（首件 0）。不新增「装备/卸下」指令——沿用赏赐/没收为装备/卸下事件。
- **战斗为 `apply` 之上的交互式子对局（`12-battle`）**：玩家参与的出征不再月末同步速算，而是把 `endMonth` 改为**可重入**——遇玩家 campaign 时挂起为 `GameState.activeBattle`（非空=月末停在战斗中）、经离散 `BattleAction` 逐步推进、分胜负后由 `turn.resumeMonth` 写回（每单位兵力/经验/等级 + 复用 04 抽出的 `military.resolveCampaignOutcome` 做占城/俘虏/重选君主）并续跑剩余 campaign/月末尾段。剩余 campaign 队列即「续战清单」，无额外续点标记。战斗专属 action 经 `{type:'battle',action}` **单包装**委派 `military/battle`，`{type:'resumeMonth'}` 委派 `turn`；**`military` 不反向 import `turn`**（battle reducer 只推进战斗、置 `outcome`，写回+续月末归 turn 调 military）。**确定性红线已收窄（`13-battle-skills`）**：仅「无技能的 12-battle 子集」确定性、不耗对局 RNG；启用技能后战斗**消耗 `GameState.rng`**（技能成功率、天气逐日刷新、人物状态每日判定），`reduceBattle`/日循环读取并推进 `state.rng`、整局同 seed 可复现。对手方本切片仍不行动（仅「玩家进攻」可达，防守/AI 施法结构预留）。
- **战斗技能（计谋）为 `military/battle` 的纯规则增量（`13-battle-skills`）**：MP 仅活在 `BattleUnit` 快照、开战由 `floor((floor(智力×80/100)+floor(sqrt(武力)/2)+等级)×体力/100)` 派生（吃有效武力/智力）、**战后不写回 Officer**（本作不建 HP 模型，扣的仍是兵力）。施法是 `act` 的第三种终结动作 `cast`（与 attack/rest 同级、结束本日），混乱/石阵单位不可操作、禁咒单位不可选 cast。可用性四关=技能在「天气/施法者地形/目标地形/目标兵种」对应倍率**均≠0**（`0`=不可用），效果走 5 步逐 `floor` 倍率链。技能解锁 `floor(默认数×等级/21)+1`（默认按兵种、按列表序封顶）；个人技能=`Officer` fixture、君主技能=派生（君主额外得谍报30），二者不受解锁公式限制。纳入 27 技（去 `21遁甲/26潜踪/28急行`）；人物状态建模 `混乱/禁咒/定身/奇门/石阵/死亡(=击溃)`，每天开头刷天气→状态判定（`RandInt(0,59)<floor(智力/2)`，石阵先损兵 1/8）两步**纯插入**日循环、不动 12 既有顺序。单位在 `BattleUnit` 快照中演进、`concludeBattle` 才写回 `Officer`（不在战中污染持久态）。`死亡` 为 `status` 的一支、是击溃唯一真相（去掉旧 `routed` 字段）。技能纯规则新增三叶模块——`military/battle-weather`（天气类型/维序/刷新）+ `military/battle-status`（可控状态/谓词/石阵损兵/每日判定）+ `military/battle-skill`（技能表/9×9 掩码/默认·君主技能/MP·解锁·倍率链·四关·成功率公式），与 12 的 `battle-map`/`battle-combat`/`battle-movement` 同级，`military/battle` 仍只编排（`startDay` 统一开局/每日开头：刷天气→状态判定+石阵损兵→重置行动→胜负，第 1 天经 `turn` 调用）。`Officer.personalSkills` 用 `number[]` 而非 `SkillId` 以避免 `world→military` 反向依赖。
- **完整战后处理收敛 `military/aftermath.resolveCampaignOutcome`（`14-campaign-aftermath`）**：12 留下的极简战后逻辑深化为 6 步——①胜方存活单位进驻目标城 ②`attackerWins` 占城（仍 keep 模型，只翻 `city.lordId`）③败军逐人命运（`processDefeatedArmy`）④遭劫君主处置（`resolveStrickenLord`）⑤目标城 `applyBattleDamage`（无条件战损：农/商/金 floor×0.95、民忠 floor×0.90，不碰粮/后备兵/人口）⑥目标城 `food=mergedFood`（覆盖式粮草合并，非累加）。**唯一调用方是 `battle.concludeBattle`**（从 `BattleState` 组装 `CampaignOutcome` 结构入参：`attackerWins`/`attackerLord`/目标城/双方参战名单/`mergedFood`，其中 `attackerLord` 与攻/守名单均由 `units`+`Officer.lordId` 派生、`BattleState` 不再单存——瘦身去掉 `provisions`/`defenderLord`/`officerIds`/`attackerLord`）；已删不可达的 `executeCampaign` 速算死代码（`campaign.ts`→`aftermath.ts` 改名）。**占城必在败军处理之前**——故败方「逃跑」只能逃向其势力**其余存活城**（占下最后一城→无城可逃）。
- **确定性红线再收窄：`resolveCampaignOutcome` 也消耗 `GameState.rng`（`14-campaign-aftermath`）**。败军逐人命运（按数字 officerId 升序、吃有效智力）：①`RandInt(0,99)>有效智力`→被俘（进目标城、兵清零、`lordId` 不变=派生俘虏）②否则取 `citiesOfLord(其 lordId)`（按数字 id 升序）随机一座→逃跑成功（保留兵、非俘虏）③无城→逃跑失败：`RandInt(0,99)===0`→战死（道具 `discover(holdByCity(目标城))`、officer 永久删除），否则被俘。整局同 seed 仍可复现。
- **重选君主拆 actor-agnostic 纯工具 + 显式 `playerLordId` 例外（`14-campaign-aftermath`）**：`world/succession` 改为纯工具（`successionCandidates`/`pickSuccessor`/`promoteLord`/`canChooseSuccessor`，候选=该势力非俘虏非自身武将、自动选取有效智力最高平局 id 最小、`promoteLord` 把势力城+非俘虏武将归新君且新君忠诚 100、`oldLord===playerLordId` 时一并迁 `playerLordId`），**不读 `playerLordId`**；删旧 `resolveSuccession`。「AI 自动立新君 vs 玩家手动选」的分支由 `aftermath.resolveStrickenLord` 读 `state.playerLordId` 决定——这是 core actor-agnostic 的**第二处显式游戏规则例外**（同 10 劝降玩家君主免疫）。遭劫君主无城/无候选→灭亡（不立新君）；君主战死被删也能触发（守卫不依赖 `isCaptive`）。
- **玩家决策暂停态 `GameState.pendingSuccession`（`14-campaign-aftermath`，类比 `activeBattle`）**：玩家君主遭劫时 `resolveStrickenLord` 不换主、只设 `pendingSuccession={lordId}`（窄态、候选动态派生），`resumeMonth` 检测到即提前返回（月份不推进）；新 action `{type:'chooseSuccessor',officerId}` 委派 `turn.chooseSuccessor`——`promoteLord` 兑现换主→清空 `pendingSuccession`→续跑 `advanceCampaigns`（可重入：同月剩余 campaign 可再起战斗）。`endMonth`/`canApply` 在 `pendingSuccession` 非空时拒绝推进。纯同步、无 Promise。`turn` import `world/succession`（`promoteLord`/`canChooseSuccessor`）+ `military`（`concludeBattle`），`military/aftermath` 不 import `turn`。
- **AI 经营走「作弊简化下令 + 复用月末执行」（`15-ai-economy`）**：`core/ai/aiTakeTurn`（月末 `endMonth` 最前、玩家命令之前）对每座非玩家城（`lordId≠playerLordId`）按**君主性格**选内政/外交/军备一条路径，逐在任武将（按 id 升序）随机生成命令。AI 是**作弊简化路径**：固定成长（开垦/招商 +200、出巡民忠+4·人口+100、治理防灾+4）、不扣金/体力、不吃智力公式、**不走玩家经营检查表**；AI 下令 = 立即施加固定效果（含**即时**招降/处斩，区别于玩家月末四关模型）或经 `busyEnqueue` 只 push `PendingCommand`（占用由队列派生，不存 `Officer.busy`），不调用会扣成本的玩家统一执行器。**月末结算复用现有 `executeSearch/executeMove/executeDiplomacy/…`**（单一月末结算源）。全程消费 `GameState.rng`、城与武将均按 id 升序遍历、同 seed 可复现；AI 出征由 `16-ai-campaign` 在军备路径追加。布局仿 `military/battle`：`ai.ts` 编排 + `ai-shared.ts`（破环共享助手）+ `ai-internal/diplomacy/military.ts` 三叶；`ai/*` 单向依赖 economy/world/shared，不被反向依赖。
- **战斗 AI 为 `military/battle` 三拆 + 决策/结算分离（`17-battle-ai`）**：`military/battle` 拆为**编排 `battle.ts` + 核心 `battle-core.ts` + 对手决策 `battle-ai.ts`**，依赖单向——`battle →{battle-core, battle-ai}`、`battle-ai → battle-core`（运行时）、`battle-movement → battle-core`（仅 `import type`），`battle-core` 不反向 import `battle`/`battle-ai`；`battle.ts` **再导出**核心类型与 `canBattle`，外部 `from './military/battle'` 零改动。`endDay` 对手方不再 no-op：`advanceDay` 先跑 `runOpponentTurn`（循环 `battle-ai.nextOpponentAction` **决策** + `battle-core.applyActResolved` **应用**，每步即时胜负）再扣粮进下一天。**决策与结算分离**——`battle-ai` 只选将/选落点/选动作（消费 rng 于技能筛与简单选技、不结算），`applyActResolved` 是从旧 `applyAct` 抽出的「已校验即应用」核心（去 player 门），`canBattle` 仍仅校验玩家方。AI 目标点纯由模式定（`attack`=玩家主将格扑主将、`defend`=城池格中心推城），**选位只算普攻预估伤害（主将视作∞）不评估技能收益**、按兵种派生攻击优先(非玄)/技能优先(玄)与简单/最佳选技、跳过 self 技能、**从不撤退**；全程消费 `GameState.rng`、确定性可复现。AI vs AI 仍走 `16` 速算（不进地图战），本切片只动对手方、不实现玩家方 AI 托管。
- **占用为派生、不存字段**：武将"本月被占用"由 `world/queries.isBusy(state, officerId)` 派生——即"被某条 `pendingCommands` 引用"（`campaign` 看 `officerIds` 成员、其余看 `officerId`），**不存 `Officer.busy`**。**原因**：占人指令一律入队后，"占用中"与"被某条 pending command 引用"是同一事实，独立存储 `busy` 会与队列形成双写、易失同步（守军判定即因此出过 bug）。据此：**占人=入队**（指令只 push command、不写占用位）、**释放=出队**（`runNonCampaignPending` 过滤非 campaign、`dropFirstCampaign` 移除 campaign、月末 `settle` 清空队列三处天然归零，不写任何"置占用为假"、不做尾段全量清空）。即时生效指令（开垦/招商/出巡/治理/交易/侦察/征兵）入各自 `type`、月末分支为空操作，仅作占用标记。命令 `checks` 与 `officersInCity(onlyAvailable)` 一律读 `isBusy`；守军 `defendingOfficers` 因此收敛为 `officersInCity(onlyAvailable)`。与俘虏/太守/君主忠诚同属"派生不存字段"族。
- **命令反馈零中文（`18-command-feedback`，`29-config-driven-refactor` 统一入口）**：失败为 `ReasonCode`，成功/月末/系统结果为 `OutcomeEvent`；中文与多变体台词仅在 UI。事件与 state 并列返回 `WithEvents<GameState>`，不进 GameState/存档、不消费对局 RNG。统一下令结果为 `CommandResult = CommandCheck & WithEvents<GameState>`；经营命令由统一执行器构造 commandOk/commandFail，`applyWithEvents` 直接转发，`apply` 只取 state。阶段动作由领域执行器自报告 CommandResult，game 直接转发；预判独立、真实执行只校验一次（30）。仅为携数据/决结果分支产事件，不产纯确认 command-issued；AI 月末结果同样产事件，玩家可见性在 UI 过滤。继位暂停与成功事件继续由原发生点产出，不加入战斗逐单位明细。

- **上层接入红线（`31-game-sdk` 替代 19 的 store 必经约定）**：UI 通过 SDK 公共入口读取类型与常量、经实例读快照/查询/派发。公共 dispatch 返回 `DispatchResult`（ok/reason/events/可选历史身份），最新状态经 getSnapshot 读取；内部 `CommandResult` 仍含 state。消息 Provider 只持客户端反馈队列和自增 id，不持第二份对局；非 battle 的确认/失败/月末结果由客户端包装入队，battle 演出直接消费结果，不能先入经营队列再删除。中文、台词随机和可见性过滤只在 UI，SDK 不挑台词、不额外耗 RNG。

## 流程

- 手机横屏呈现（2026-12-15，24 修订）：不再 CSS 强制旋转；竖屏覆盖横置提示并保留页面/对局，点击文档全屏后尝试方向锁定，失败允许手动横置。React/Phaser 共用实际容器与安全区，Portal 随文档进入全屏；PWA 配置 fullscreen/landscape。手机小高度时期页始终保留插画和地图，君主名录保持单列。

- **水墨山河渲染（`23-shanhe-world-migration`）**：正式经营页使用 React 控件 + Phaser 4 地图，统一消费正式 SDK 实例；城池两级级联菜单就近展开并按空间翻转，参数与详情用卷宗浮层。App 统一管理战斗入场、反馈和暂停流程。

spec-init → spec-prd（PRD）→ spec-dev（开发文档+质量自检）→ spec-build（实现）→ spec-refactor（重构）

## 功能列表

| 功能                                   | PRD                                 | 开发文档                            | 状态 |
| -------------------------------------- | ----------------------------------- | ----------------------------------- | ---- |
| 经营循环 economy-loop                  | specs/01-economy-loop/prd.md        | specs/01-economy-loop/dev.md        | done |
| 兵力系统 troops                        | specs/02-troops/prd.md              | specs/02-troops/dev.md              | done |
| 掠夺/侦察 plunder-scout                | specs/03-plunder-scout/prd.md       | specs/03-plunder-scout/dev.md       | done |
| 出征 campaign                          | specs/04-campaign/prd.md            | specs/04-campaign/dev.md            | done |
| 道具系统 items                         | specs/05-items/prd.md               | specs/05-items/dev.md               | done |
| 登场与搜寻 debut-search                | specs/06-debut-search/prd.md        | specs/06-debut-search/dev.md        | done |
| 城务指令 city-commands                 | specs/07-city-commands/prd.md       | specs/07-city-commands/dev.md       | done |
| 性格与俘虏流转 personality-captive     | specs/08-personality-captive/prd.md | specs/08-personality-captive/dev.md | done |
| 城市灾害 city-disaster                 | specs/09-city-disaster/prd.md       | specs/09-city-disaster/dev.md       | done |
| 外交 diplomacy                         | specs/10-diplomacy/prd.md           | specs/10-diplomacy/dev.md           | done |
| 兵种系统 troop-types                   | specs/11-troop-types/prd.md         | specs/11-troop-types/dev.md         | done |
| 战斗系统 battle                        | specs/12-battle/prd.md              | specs/12-battle/dev.md              | done |
| 战斗技能 battle-skills                 | specs/13-battle-skills/prd.md       | specs/13-battle-skills/dev.md       | done |
| 完整战后处理 campaign-aftermath        | specs/14-campaign-aftermath/prd.md  | specs/14-campaign-aftermath/dev.md  | done |
| AI 经营 ai-economy                     | specs/15-ai-economy/prd.md          | specs/15-ai-economy/dev.md          | done |
| AI 出征 ai-campaign                    | specs/16-ai-campaign/prd.md         | specs/16-ai-campaign/dev.md         | done |
| 战斗 AI battle-ai                      | specs/17-battle-ai/prd.md           | specs/17-battle-ai/dev.md           | done |
| 命令反馈 command-feedback              | specs/18-command-feedback/prd.md    | specs/18-command-feedback/dev.md    | done |
| store/UI 接入 store-ui                 | specs/19-store-ui/prd.md            | specs/19-store-ui/dev.md            | done |
| 原版四剧本 original-scenarios          | specs/20-original-scenarios/prd.md  | specs/20-original-scenarios/dev.md  | done |
| 主流程 UI main-flow-ui                 | specs/21-main-flow-ui/prd.md        | specs/21-main-flow-ui/dev.md        | done |
| 水墨山河经营页原型 shanhe-ui-prototype | specs/22-shanhe-ui-prototype/prd.md | specs/22-shanhe-ui-prototype/dev.md | done |

| 水墨经营页正式迁移 shanhe-world-migration | specs/23-shanhe-world-migration/prd.md | specs/23-shanhe-world-migration/dev.md | done |
| 水墨开局三页 shanhe-opening-flow | specs/24-shanhe-opening-flow/prd.md | specs/24-shanhe-opening-flow/dev.md | done |
| 水墨战斗 shanhe-battle | specs/25-shanhe-battle/prd.md | specs/25-shanhe-battle/dev.md | done |
| 水墨经营卷宗 shanhe-world-dialogs | specs/26-shanhe-world-dialogs/prd.md | specs/26-shanhe-world-dialogs/dev.md | done |

| 经营页原版消息 world-messages | specs/27-world-messages/prd.md | specs/27-world-messages/dev.md | done |
| 行为保持型精简 codebase-simplification | specs/28-codebase-simplification/prd.md | specs/28-codebase-simplification/dev.md | done |
| 配置驱动重构 config-driven-refactor | specs/29-config-driven-refactor/prd.md | specs/29-config-driven-refactor/dev.md | done |

| Core/store/UI 接口收敛 | specs/30-core-store-ui-refactor/prd.md | specs/30-core-store-ui-refactor/dev.md | done |
| 对局 SDK game-sdk | specs/31-game-sdk/prd.md | specs/31-game-sdk/dev.md | ready |
| src 无用代码与测试清理 src-cleanup | specs/32-src-cleanup/prd.md | specs/32-src-cleanup/dev.md | done |

| PWA 与版本发布 pwa-release | specs/34-pwa-release/prd.md | specs/34-pwa-release/dev.md | done |
| 手动存档 manual-saves | specs/35-manual-saves/prd.md | specs/35-manual-saves/dev.md | done |
| 经营与战斗提示补齐 presentation-completion | specs/36-presentation-completion/prd.md | specs/36-presentation-completion/dev.md | done |

状态：draft（写 PRD 中）→ ready（开发文档已批准）→ done（已实现）

战斗专属渲染约定（25）：战场及全部战斗控件、提示由 Phaser 绘制，React 仅挂载。表现事件与 state 并列，禁止写入存档或额外消费对局 RNG。

## 30 接口与查询收敛

- 战斗事件随 dispatch 返回，由 Phaser 单路消费；不得先入经营队列再逐条删除。resumeMonth 等月末动作的经营/系统报告仍正常入队。
- 守军推荐与人数上限由 military/battle 提供，UI 经 SDK 实例查询调用；显式空选表示弃守，选中子集不自动补人。
- 战斗技能可用性、失败原因与合法目标统一经 core battleOptions 查询；范围展示仍与合法目标分开，UI 不拼装候选动作循环验证规则。
- 反馈身份只采集本批引用，before 优先、after 补充，台词随机时机仍由 UI 管理。装备派生只按不可变 Officer/items 引用复用；缓存为 WeakMap，不进 GameState，返回装备数组不暴露内部缓存。
