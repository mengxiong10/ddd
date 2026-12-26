import { describe, it, expect, vi, afterEach } from 'vitest'
import { createGame, type GameState } from '../../core'
import { feedbackItems, type FeedbackItem } from './queue'
import { createInitialState } from '../../core/world/fixture'
import type { Action, OutcomeEvent } from '../../core'
import { feedbackMessages as formatMessages, reasonText } from './messages'
const feedbackMessages = (item: FeedbackItem, state: GameState) =>
  formatMessages(item, createGame(state))

function reportingGame({ initialGame }: { initialGame: GameState }) {
  const game = createGame(initialGame)
  let feedback: readonly FeedbackItem[] = []
  let nextId = 1
  return {
    getSnapshot: game.getSnapshot,
    get feedback() {
      return feedback
    },
    clearFeedback() {
      feedback = []
    },
    dispatch(action: Action) {
      const result = game.dispatch(action)
      const items = feedbackItems(action, result, nextId)
      nextId += items.length
      feedback = [...feedback, ...items]
      return result
    },
  }
}

const game = createInitialState(1)
const eventItem = (event: OutcomeEvent): FeedbackItem => ({
  id: 1,
  payload: { kind: 'event', event },
})
const issuedItem = (action: Action): FeedbackItem => ({
  id: 1,
  payload: { kind: 'issued', action },
})
afterEach(() => vi.restoreAllMocks())

describe('原版经营消息', () => {
  it('自动交战合并出征提示，战后俘虏使用单复数文案', () => {
    const messages = feedbackMessages(
      eventItem({
        kind: 'campaign-started',
        attackerLordId: 1,
        defenderLordId: 6,
        cityId: 3,
        meeting: true,
        interactive: false,
      }),
      game
    )
    expect(messages.map((m) => m.text)).toEqual(['我方军队进攻许昌 · 对阵曹操军'])
    expect(messages[0]?.campaignCity).toBe('许昌')
    expect(
      feedbackMessages(
        eventItem({
          kind: 'campaign-started',
          attackerLordId: 1,
          defenderLordId: 6,
          cityId: 3,
          meeting: true,
          interactive: true,
        }),
        game
      )
    ).toEqual([])
    expect(
      feedbackMessages(
        eventItem({
          kind: 'campaign-started',
          attackerLordId: 1,
          defenderLordId: null,
          cityId: 3,
          meeting: false,
          interactive: false,
        }),
        game
      )[0]?.text
    ).toBe('我方军队进攻许昌')
    expect(
      feedbackMessages(
        eventItem({
          kind: 'campaign-captives',
          officerId: 4,
          count: 2,
        }),
        game
      )[0]?.text
    ).toBe('关羽 等成为俘虏')
  })
  it('侦察己方、移动空城与粮草不足使用原版校验原文', () => {
    expect(reasonText('target-not-enemy-city')).toBe('我方城池')
    expect(reasonText('food-insufficient')).toBe('粮草不足')
    const store = reportingGame({
      initialGame: { ...game, cities: { ...game.cities, 2: { ...game.cities[2]!, lordId: null } } },
    })
    expect(store.dispatch({ type: 'move', officerId: 1, targetCityId: 2 }).ok).toBe(false)
    expect(feedbackMessages(store.feedback[0]!, store.getSnapshot())[0]?.text).toBe('无人占领城池')
  })
  it('搜寻人才分两段，先执行将报告再人才回应；不改 state 或 RNG', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const before = JSON.stringify(game)
    const messages = feedbackMessages(
      eventItem({ kind: 'search-recruited', officerId: 2, cityId: 1, targetId: 11 }),
      game
    )
    expect(messages).toEqual([
      { text: '城中找到 赵云', speaker: { id: 2, name: '诸葛亮' }, duration: 3000 },
      { text: '某愿效死忠。', speaker: { id: 11, name: '赵云' }, duration: 3000 },
    ])
    expect(JSON.stringify(game)).toBe(before)
  })
  it('听闻与见面拒绝的搜寻报告不同', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const event = {
      kind: 'search-found-not-recruited',
      officerId: 2,
      cityId: 1,
      targetId: 11,
    } as const
    expect(
      feedbackMessages(eventItem({ ...event, encounter: 'heard' }), game).map((m) => m.text)
    ).toEqual(['听说城中有位贤者，可惜臣未能访到。'])
    const refused = feedbackMessages(eventItem({ ...event, encounter: 'refused' }), game)
    expect(refused.map((m) => m.speaker?.id)).toEqual([2, 11])
    expect(refused[1]?.text).toBe('只凭你我交情，不足以讨论天下大事，请回吧。')
  })
  it.each([
    [true, 81, '主多疑而不用，吾当如何处之！'],
    [true, 80, '赏罚不明，何以服众！'],
    [true, 60, '优柔寡断，非明主之像！'],
    [true, 40, '鼠目寸光，岂为明主邪！'],
    [false, 81, '天选之子，吾誓死守护！'],
    [false, 80, '鼠辈安敢行此卑鄙之事!'],
    [false, 60, '疏不间亲，阁下自重！'],
  ])('离间 %s / 忠诚 %s 使用事件时点台词', (success, targetLoyalty, text) => {
    const messages = feedbackMessages(
      eventItem({
        kind: 'diplomacy-result',
        command: 'alienate',
        officerId: 2,
        targetOfficerId: 7,
        success,
        targetLoyalty,
      }),
      game
    )
    expect(messages[0]).toEqual({ text, speaker: { id: 7, name: '荀彧' }, duration: 3000 })
  })
  it('完整保留招揽五句与劝降成功/失败各四句的标点', () => {
    for (const [command, success, lines] of [
      [
        'entice',
        true,
        [
          '良禽择木而栖，贤臣择主而仕',
          '伏处一方，唯待明主，其在君乎?',
          '闻君贤名久矣，愿为君牵马坠镫！',
          '固所愿也，不敢请尔!',
          '赴汤蹈火，在所不辞！',
        ],
      ],
      [
        'induce',
        true,
        [
          '事到如今，也只好降了……',
          '此乃天命，请明公善待我的部属和百姓。',
          '为了避免生灵涂炭，降也是无可奈何……',
          '我乃竭诚投降，请明公勿疑！',
        ],
      ],
      [
        'induce',
        false,
        [
          '此事不必再说，战场上分高低！',
          '你快回去备好兵马，我到战场上再答复你。',
          '笑话，该投降的是你们吧！',
          '大胆！竟敢小看我，滚回去喜好脖子！',
        ],
      ],
    ] as const) {
      const random = vi.spyOn(Math, 'random')
      for (let i = 0; i < lines.length; i++) {
        random.mockReturnValue((i + 0.1) / lines.length)
        const messages = feedbackMessages(
          eventItem({
            kind: 'diplomacy-result',
            command,
            officerId: 2,
            targetOfficerId: 6,
            success,
          }),
          game
        )
        expect(messages[0]?.text).toBe(lines[i])
        expect(messages[0]?.speaker?.id).toBe(6)
      }
      random.mockRestore()
    }
  })
  it('处斩后仍显示被斩者姓名与头像身份', () => {
    const state = {
      ...game,
      officers: { ...game.officers, 7: { ...game.officers[7]!, cityId: 1 } },
    }
    const store = reportingGame({ initialGame: state })
    store.dispatch({ type: 'behead', captiveId: 7 })
    expect(feedbackMessages(store.feedback[0]!, store.getSnapshot())[0]?.speaker).toEqual({
      id: 7,
      name: '荀彧',
    })
  })
  it('赏赐、没收、宴请玩家君主静默，其余目标发言', () => {
    for (const type of ['reward', 'confiscate', 'banquet'] as const) {
      expect(feedbackMessages(issuedItem({ type, officerId: 1, itemId: 1 }), game)).toEqual([])
      expect(
        feedbackMessages(issuedItem({ type, officerId: 2, itemId: 1 }), game)[0]?.speaker?.id
      ).toBe(2)
    }
  })
  it('数值和系统消息保留原版空格及标点，出征由主将传令', () => {
    expect(
      feedbackMessages(
        eventItem({
          kind: 'develop-done',
          attr: 'agriculture',
          officerId: 2,
          cityId: 1,
          newValue: 332,
          delta: 32,
        }),
        game
      )[0]?.text
    ).toBe(' 农业开发度变为 332 (+32)。6月预计收粮 +8。')
    expect(
      feedbackMessages(
        issuedItem({ type: 'campaign', officerIds: [1], targetCityId: 3, provisions: 100 }),
        game
      )
    ).toEqual([
      { text: '诸军随我，兴复山河！进军许昌！', speaker: { id: 1, name: '刘备' }, duration: 2000 },
    ])
    expect(
      feedbackMessages(
        eventItem({ kind: 'suborn-result', officerId: 1, captiveId: 7, success: true }),
        game
      )[0]
    ).toEqual({ text: ' 我愿加入，为主公效力！', speaker: { id: 7, name: '荀彧' }, duration: 3000 })
  })
  it('消息可见性使用执行时归属；原版外交只展示玩家发出的命令', () => {
    expect(
      feedbackMessages(
        eventItem({
          kind: 'plunder-done',
          officerId: 7,
          cityId: 3,
          goldGained: 10,
          foodGained: 20,
          actorLordId: 1,
        }),
        game
      )
    ).toHaveLength(1)
    expect(
      feedbackMessages(
        eventItem({
          kind: 'diplomacy-result',
          command: 'entice',
          officerId: 7,
          targetOfficerId: 2,
          success: false,
          actorLordId: 6,
        }),
        game
      )
    ).toEqual([])
    expect(
      feedbackMessages(eventItem({ kind: 'lord-surrendered', fromLordId: 6, toLordId: 1 }), game)
    ).toEqual([])
  })
  it('同次续月末发生玩家继位时，旧君主与新君主的历史消息均可见', () => {
    const store = reportingGame({ initialGame: game })
    store.dispatch({ type: 'plunder', officerId: 1 })
    const context = store.feedback[0]!.context!
    const next = { ...game, playerLordId: 2 }
    for (const actorLordId of [1, 2]) {
      const item = {
        ...eventItem({
          kind: 'plunder-done',
          officerId: 3,
          cityId: 1,
          goldGained: 10,
          foodGained: 20,
          actorLordId,
        }),
        context,
      }
      expect(feedbackMessages(item, next)).toHaveLength(1)
    }
  })
  it('灾害由太守报告，无太守或敌城不报告', () => {
    const event = {
      kind: 'city-disaster',
      cityId: 1,
      status: 'flood',
      cityLordId: 1,
      reporterId: 2,
    } as const
    expect(feedbackMessages(eventItem(event), game)[0]).toEqual({
      text: '成都  出现  水灾，须尽快治理。',
      speaker: { id: 2, name: '诸葛亮' },
      duration: 3000,
    })
    expect(feedbackMessages(eventItem({ ...event, reporterId: null }), game)).toEqual([])
    expect(feedbackMessages(eventItem({ ...event, cityLordId: 6 }), game)).toEqual([])
  })
})

it('按引用快照与原全量身份快照产生相同历史消息（包含删除与月末易主）', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.25)
  for (let seed = 1; seed <= 8; seed++) {
    const initial = createInitialState(seed)
    const store = reportingGame({
      initialGame: {
        ...initial,
        officers: {
          ...initial.officers,
          7: { ...initial.officers[7]!, cityId: 1 },
        },
      },
    })
    for (const action of [
      { type: 'behead', captiveId: 7 },
      { type: 'reclaim', officerId: 2 },
      { type: 'search', officerId: 3 },
      { type: 'plunder', officerId: 4 },
      { type: 'reward', officerId: 5, itemId: 1 },
      { type: 'move', officerId: 5, targetCityId: 3 },
      { type: 'endMonth' },
    ] satisfies Action[]) {
      store.clearFeedback()
      const before = store.getSnapshot()
      store.dispatch(action)
      const after = store.getSnapshot()
      const officers = Object.values({ ...after.officers, ...before.officers })
      const cities = Object.values({ ...after.cities, ...before.cities })
      const full = {
        playerLordId: before.playerLordId,
        officers: Object.fromEntries(
          officers.map((o) => [o.id, { name: o.name, lordId: o.lordId }])
        ),
        cityNames: Object.fromEntries(cities.map((c) => [c.id, c.name])),
        cityLords: Object.fromEntries(cities.map((c) => [c.id, c.lordId])),
        itemNames: Object.fromEntries(
          Object.values({ ...after.items, ...before.items }).map((i) => [i.id, i.name])
        ),
      }
      // 显示时实体已改名/易主，仍必须使用派发时身份。
      const later = {
        ...after,
        officers: Object.fromEntries(
          Object.values(after.officers).map((o) => [o.id, { ...o, name: '后来姓名', lordId: null }])
        ),
        cities: Object.fromEntries(
          Object.values(after.cities).map((c) => [c.id, { ...c, name: '后来城名' }])
        ),
      }
      for (const item of store.feedback) {
        expect(feedbackMessages(item, later)).toEqual(
          feedbackMessages({ ...item, context: full }, later)
        )
      }
    }
  }
})
