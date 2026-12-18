import { useState } from 'react'
import { Crown, Swords, Sparkles, ShieldAlert, Flag } from 'lucide-react'
import { useCurrentGame, useGameInstance, useGameLifecycle } from './game-context'
import { useFeedback } from './feedback/provider'
import { MAX_BATTLE_UNITS, type CityId, type OfficerId } from '../core'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from './components/ui/dialog'
import { Button } from './components/ui/button'
import { Checkbox } from './components/ui/checkbox'
import { Badge } from './components/ui/badge'

/** 最后一城失守后结束本局，已有的手动存档仍可从首页读取。 */
function GameOverDialog({ won }: { readonly won: boolean }) {
  const { endGame } = useGameLifecycle()
  return (
    <Dialog open>
      <DialogContent
        showClose={false}
        className="shanhe-council"
        overlayClassName="shanhe-council-overlay"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        aria-describedby="game-over-description"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">
            <Flag className={`size-5 ${won ? 'text-gold' : 'text-destructive'}`} />
            {won ? '我军大获全胜' : '我军全军覆没'}
          </DialogTitle>
        </DialogHeader>
        <p id="game-over-description" className="text-sm text-muted-foreground">
          {won ? '天下已统一。' : '我方已失去最后一座城池，本局结束。'}
        </p>
        <DialogFooter className="shanhe-council-footer">
          <Button onClick={endGame}>返回首页</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** 玩家君主遭劫 → 拥立新君（强制模态、必选其一、无取消）。 */
function SuccessionDialog({ lordId }: { readonly lordId: OfficerId }) {
  const game = useCurrentGame()
  const { dispatch } = useFeedback()
  const { query } = useGameInstance()
  const candidates = query.successionCandidates(lordId)
  return (
    <Dialog open>
      <DialogContent
        showClose={false}
        className="shanhe-council"
        overlayClassName="shanhe-council-overlay"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">
            <Crown className="size-5 text-gold" />
            请拥立新君
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          君主 {game.officers[lordId]?.name ?? lordId} 遭劫，择一继位：
        </p>
        <div className="shanhe-council-list">
          {candidates.map((o) => {
            const eff = query.effectiveOfficer(o.id)
            const isGov = query.governorOf(o.cityId ?? -1)?.id === o.id
            return (
              <button
                type="button"
                key={o.id}
                className="shanhe-council-candidate"
                onClick={() => dispatch({ type: 'chooseSuccessor', officerId: o.id })}
              >
                <span className="flex items-center gap-2 font-medium">
                  {o.name}
                  {isGov && <Badge variant="secondary">太守</Badge>}
                </span>
                <span className="flex items-center gap-2.5 text-xs text-muted-foreground tabular-nums">
                  <span className="flex items-center gap-0.5">
                    <Swords className="size-3" />
                    {eff.force}
                  </span>
                  <span className="flex items-center gap-0.5">
                    <Sparkles className="size-3" />
                    {eff.intelligence}
                  </span>
                </span>
              </button>
            )
          })}
          {candidates.length === 0 && <p className="text-sm">已无可立之人，势力将灭亡。</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** AI 进攻我方城 → 选守军（默认勾选推荐守军，可增删；出战 / 弃守）。 */
function DefenseDialog({ targetCityId }: { readonly targetCityId: CityId }) {
  const game = useCurrentGame()
  const { dispatch } = useFeedback()
  const { query } = useGameInstance()
  const candidates = query.defendingOfficers(targetCityId)
  const gov = query.governorOf(targetCityId)
  const [picked, setPicked] = useState<readonly OfficerId[]>(() =>
    query.recommendedDefenderIds(targetCityId)
  )
  const toggle = (id: OfficerId) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  return (
    <Dialog open>
      <DialogContent
        showClose={false}
        className="shanhe-council"
        overlayClassName="shanhe-council-overlay"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">
            <ShieldAlert className="size-5 text-destructive" />
            敌军来犯 · {game.cities[targetCityId]?.name ?? targetCityId}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          选择出战守军（最多 {MAX_BATTLE_UNITS}），已选 {picked.length}/{MAX_BATTLE_UNITS}
        </p>
        <div className="shanhe-council-list">
          {candidates.map((o) => (
            <label
              key={o.id}
              className={`shanhe-council-candidate ${picked.includes(o.id) ? 'is-selected' : ''}`}
            >
              <Checkbox
                checked={picked.includes(o.id)}
                disabled={!picked.includes(o.id) && picked.length >= MAX_BATTLE_UNITS}
                onCheckedChange={() => toggle(o.id)}
              />
              <span className="flex flex-1 items-center gap-2 text-sm">
                <span className="font-medium">{o.name}</span>
                {gov?.id === o.id && <Badge variant="secondary">太守</Badge>}
                <span className="ml-auto flex items-center gap-0.5 text-xs text-muted-foreground tabular-nums">
                  <Swords className="size-3" />
                  {o.troops}
                </span>
              </span>
            </label>
          ))}
          {candidates.length === 0 && <p className="text-sm">城中无可战守军。</p>}
        </div>
        <DialogFooter className="shanhe-council-footer">
          <Button
            variant="outline"
            onClick={() => dispatch({ type: 'chooseDefenders', officerIds: [] })}
          >
            弃守（直接占城）
          </Button>
          <Button
            disabled={picked.length === 0}
            onClick={() => dispatch({ type: 'chooseDefenders', officerIds: picked })}
          >
            出战
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** 暂停态总入口：按 SDK 快照暴露的暂停态择一渲染（强制模态，叠在大地图屏上）。 */
export function PauseDialogs() {
  const game = useCurrentGame()
  const { query } = useGameInstance()
  const { feedback } = useFeedback()
  const feedbackPending = feedback.length > 0
  if (feedbackPending) return null
  if (game.pendingSuccession) return <SuccessionDialog lordId={game.pendingSuccession.lordId} />
  if (game.pendingDefense) return <DefenseDialog targetCityId={game.pendingDefense.targetCityId} />
  if (!game.activeBattle && query.playerCities().length === 0) return <GameOverDialog won={false} />
  if (
    !game.activeBattle &&
    !Object.values(game.cities).some(
      (city) => city.lordId !== null && city.lordId !== game.playerLordId
    )
  )
    return <GameOverDialog won />
  return null
}
