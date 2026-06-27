/**
 * 只有尚未确认入场的新战斗才保留大地图背景。战斗内反馈不能卸载战斗屏，
 * 否则地图视口与行动草稿等本地交互状态都会被重置。
 */
export function shouldGateBattle(battlePresent: boolean, needIntro: boolean): boolean {
  return battlePresent && needIntro
}
