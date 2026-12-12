// 原版 src/baye/sconst.h + data/sgby-reset/strings.json；保留标点、空格与资源名。
// 仅 UI 文案，不参与对局 RNG。
export const ORIGINAL_TEXT = {
  NOTE_STR1: '已达农业上限', // 52
  NOTE_STR2: '已达商业上限', // 53
  NOTE_STR3: '敌方城池', // 54
  NOTE_STR4: '无法到达', // 55
  NOTE_STR5: '无人占领城池', // 56
  NOTE_STR6: '无兵可分配', // 57
  NOTE_STR7: '我方城池', // 58
  NOTE_STR8: '无足够金钱', // 59
  NOTE_STR9: '该将体力不足', // 60
  NOTE_STR10: '防灾已达上限', // 61
  DATE_TIME_STR1: '公元', // 62
  DATE_TIME_STR2: '年', // 63
  DATE_TIME_STR3: '月  ', // 64
  GOODS_ATRR_STR0: '  名  称  ', // 65
  GOODS_ATRR_STR1: '用法', // 66
  GOODS_ATRR_STR2: '武力', // 67
  GOODS_ATRR_STR3: '智力', // 68
  GOODS_ATRR_STR4: '移动', // 69
  GOODS_ATRR_STR5: '兵种', // 70
  GOODS_USEFLAG0: '装备', // 71
  GOODS_USEFLAG1: '使用', // 72
  GOODS_ARM1: '水兵', // 73
  GOODS_ARM2: '玄兵', // 74
  GOODS_ARM3: '极兵', // 75
  ALLP_O_STR: ' 姓  名 命令目标时间', // 76
  NONE_O_STR: '         --  --  -- ', // 77
  STR_KING: '君主 ', // 78
  STR_DEAD: ' 遭劫', // 79
  STR_MAKENEWKING: '请拥立新君', // 80
  STR_BEKING: ' 成为君主', // 81
  STR_BEKINGED: ' 被策反成为君主', // 82
  STR_OVER: ' 势力灭亡', // 83
  STR_NOPERSON: '城中无空闲武将', // 84
  STR_NOGOODS: '该将无道具', // 85
  STR_CNOGOODS: '城中无道具', // 86
  STR_FULLGOODS: '该将道具已满', // 87
  STR_NOCAPTIVES: '城中无俘虏', // 88
  STR_GAMELOST: '我军全军覆没', // 89
  STR_GAMEWON: '我军大获全胜', // 90
  STR_WON: ' 战斗胜利', // 91
  STR_LOST: ' 战斗失败', // 92
  STR_OBJ: '选择目标', // 93
  STR_ARMOUT: '部队已出发', // 94
  STR_WONP: ' 我愿加入，为主公效力！', // 95
  STR_NOFIGHTER: '无可出征武将', // 96
  STR_ATTACKC: '军队进攻', // 97
  STR_OURS: '我方', // 98
  STR_GETGOODS: '城中找到 ', // 99
  STR_HEARPERSON: '听说城中有位贤者，可惜臣未能访到。', // 100
  STR_GETNOTHING: '什么也没找到……', // 101
  STR_GETSOME1: '城中找到金钱 ', // 102
  STR_GETSOME2: '城中找到粮食 ', // 103
  STR_FIGHT_NOTE1: '军 vs ', // 104
  STR_FIGHT_NOTE2: '军', // 105
  STR_CAV_NOTE1: ' 成为俘虏', // 106
  STR_CAV_NOTE2: ' 等成为俘虏', // 107
  STR_PERSONOVER: ' 战死', // 108
  STR_CANNOTUSE: '该将条件无法使用', // 109
  STR_INDUCENOTE: ' 势力归降 ', // 110
  STR_RP1: '  出现  ', // 111
  STR_RP2: '，须尽快治理。', // 112
  STR_RP3: ' 农业开发度变为 ', // 113
  STR_RP4: ' (+', // 114
  STR_RP5: ')。', // 115
  STR_RP6: ' 商业开发度变为 ', // 116
  STR_RP7: ' 民忠变为 ', // 117
  STR_RP8: ' 城市状态正常，防灾变为 ', // 118
  STR_RP9: '物资运送完毕。', // 119
  STR_RP10: '途中遇到山贼，所输送物质被抢劫一空！', // 120
  MENU_FUNCSTR: '策略结束存储进度结束游戏', // 121
  P_SAY_STR1: '哼！我岂是贪生怕死之徒！', // 122
  P_SAY_STR2: '你还是少费唇舌，我是不会背信弃义的！', // 123
  P_SAY_STR3: '就凭你要我归降，笑话！', // 124
  P_SAY_STR4: '哈……，来吧，十八年后又是一条好汉！', // 125
  P_SAY_STR5: '死，我岂会恐惧？', // 126
  P_SAY_STR6: '天命吾身踏黄泉，定起万军夺阴巢！', // 127
  P_SAY_STR7: '一片忠诚，竟遭此待遇……', // 128
  P_SAY_STR8: '长此以往，人心难留……', // 129
  P_SAY_STR9: '主公此举自有道理，我却无法理解……', // 130
  P_SAY_STR10: '我决不会辜负主公对我的期望！', // 131
  P_SAY_STR11: '请期待我日后的表现！', // 132
  P_SAY_STR12: '臣定鞠躬尽瘁，以报答主公之恩！', // 133
  P_SAY_STR13: '某愿效死忠。', // 134
  P_SAY_STR14: '在下不才，蒙明公不弃，愿效犬马之劳。', // 135
  P_SAY_STR15: '某虽不才，愿为主公效劳。', // 136
  P_SAY_STR16: '请主公期待我的表现吧。', // 137
  P_SAY_STR17: '只凭你我交情，不足以讨论天下大事，请回吧。', // 138
  P_SAY_STR18: '什么鸡鸣狗盗之徒，也想让我为你效力？', // 139
  P_SAY_STR19: '某的能力还不足以担当重任，足下另请高明吧。', // 140
  P_SAY_STR20: '比在下高明之士众多，明公何必舍良才择朽木？', // 141
  P_SAY_STR21: '此事便交给我，有利的消息我都会带回来。', // 142
  P_SAY_STR22: '属下这就动身，主公就静待佳音吧。', // 143
  P_SAY_STR23: '属下会留心各种消息，以期有所得。', // 144
  P_SAY_STR24: '我去城中访贤，各位费心留守了。', // 145
  P_SAY_STR25: '好的人才，要亲自去找才行。', // 146
  P_SAY_STR26: '为了今后大业，城中看看也非坏事。', // 147
  P_SAY_STR27: '我虽不愿如此，但也是不得已。', // 148
  P_SAY_STR28: '掠得金钱 ', // 149
  P_SAY_STR29: '；夺得粮食 ', // 150
  P_SAY_STR30: '。', // 151
  P_SAY_STR31: '马上出发。', // 152
  P_SAY_STR32: '此事不必再说，战场上分高低！', // 153
  P_SAY_STR33: '你快回去备好兵马，我到战场上再答复你。', // 154
  P_SAY_STR34: '笑话，该投降的是你们吧！', // 155
  P_SAY_STR35: '大胆！竟敢小看我，滚回去喜好脖子！', // 156
  P_SAY_STR36: '事到如今，也只好降了……', // 157
  P_SAY_STR37: '此乃天命，请明公善待我的部属和百姓。', // 158
  P_SAY_STR38: '为了避免生灵涂炭，降也是无可奈何……', // 159
  P_SAY_STR39: '我乃竭诚投降，请明公勿疑！', // 160
  P_SAY_STR40: '主公恩情，永铭于心……', // 161
  P_SAY_STR41: '凭我的三寸不烂之舌，定让他回心转意。', // 162
} as const

// 原版 src/citycmd.c 内嵌 GBK 对话，按原数组顺序转录。
export const ORIGINAL_DIALOGS = {
  alienateSuccess: [
    '主多疑而不用，吾当如何处之！',
    '赏罚不明，何以服众！',
    '优柔寡断，非明主之像！',
    '鼠目寸光，岂为明主邪！',
  ],
  alienateFailure: ['天选之子，吾誓死守护！', '鼠辈安敢行此卑鄙之事!', '疏不间亲，阁下自重！'],
  enticeSuccess: [
    '良禽择木而栖，贤臣择主而仕',
    '伏处一方，唯待明主，其在君乎?',
    '闻君贤名久矣，愿为君牵马坠镫！',
    '固所愿也，不敢请尔!',
    '赴汤蹈火，在所不辞！',
  ],
  enticeFailure: ['燕雀安知鸿鹄之志哉!', '无能之辈，焉敢如此！', '忠臣不仕二主！'],
  instigateSuccess: ['王侯将相，宁有种乎！', '揭竿而起，为民请命！', '积粮聚兵，逐鹿天下！'],
  instigateFailure: ['君臣相得，岂屑小所可趁也！', '赤胆忠心，誓佐明主定天下！'],
} as const
