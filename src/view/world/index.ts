import { decision, dialog, dialogHeader } from '../widgets/dialog'
import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js'
import type { Game, Action, DispatchResult } from '../../core'
import { cityChanges } from '../feedback/situation'
import { createWorldMap } from './map'
import { clear } from '../widgets/container'
import { confirmButton, option, buttonFrame, buttonFeedback } from '../widgets/button'
import { label } from '../widgets/text'
import { portrait } from '../widgets/portrait'
import { paper } from '../widgets/paper'
import { cityMenuLayout, cityPanelLayout } from './city-menu-layout'
import { COMMAND_GROUP_LABEL, STATUS_LABEL } from '../labels'
import {
  COMMAND_GROUPS,
  COMMAND_LABEL,
  type CommandGroup,
  type CommandDraft,
  advanceDraft,
  draftToAction,
  isAwaitingTargetCity,
  startCommand,
  stepBack,
  validTargetCityIds,
} from './command-draft'

import { canSaveGame, reportsFor } from '../../saves'
import { dossier, rows } from './dossier'
import { drawForm } from './form'
import { SHANHE_ART } from '../assets/registry'
import frames from '../assets/city-frames.json'

export function createWorld(
  game: Game,
  dispatch: (action: Action) => DispatchResult,
  save: () => void,
  end: () => void
) {
  const root = new Container(),
    hud = new Container()
  let legendTextures: Record<string, Texture> | null = null
  void Assets.load<Texture>(SHANHE_ART.cityAtlas)
    .then((atlas) => {
      if (root.destroyed) return
      legendTextures = Object.fromEntries(
        Object.entries(frames).map(([kind, frame]) => [
          kind,
          new Texture({
            source: atlas.source,
            frame: new Rectangle(frame.x, frame.y, frame.width, frame.height),
          }),
        ])
      )
      if (width && height) draw()
    })
    .catch(console.error)
  let width = 0,
    height = 0,
    selected: number | null = game.query.playerCities()[0]?.id ?? null,
    anchor = { x: 0, y: 0 },
    group: CommandGroup = 'develop'
  let panel: 'cities' | 'reports' | 'month' | 'details' | null = null,
    scouted: number | null = null
  let ending = false
  const campaignRoster = { offset: 0 }
  let formScroll: Record<string, { offset: number }> = {}
  let dossierView: { tab: number; offsets: Record<number, { offset: number }> } = {
    tab: 0,
    offsets: {},
  }
  const citiesScroll = { offset: 0 },
    reportsScroll = { offset: 0 }
  let draft: CommandDraft = { kind: 'idle' }
  let lastFlags = game.getSnapshot()
  let stopMarch: (() => void) | undefined
  function feedbackDone() {
    stopMarch?.()
    stopMarch = undefined
    const after = game.getSnapshot()
    if (lastFlags === after) return
    const changes = cityChanges(lastFlags, after)
    lastFlags = after
    if (changes.length) map.changeFlags(changes)
  }
  let seen = reportsFor(game)[0]
  const map = createWorldMap(game, select, () => {
    if (!isAwaitingTargetCity(draft) && (panel || draft.kind !== 'idle')) {
      if (!panel && draft.kind === 'pick-command') change({ kind: 'idle' })
      else cancel()
    }
  })
  const overlay = new Container()
  root.addChild(map.root, hud, overlay)
  function cancel() {
    formScroll = {}
    panel = null
    ending = false
    scouted = null
    draft = { kind: 'idle' }
    selected = null
    draw()
  }
  function change(next: CommandDraft) {
    if (draft.kind !== 'collect' || draft.command !== 'campaign') campaignRoster.offset = 0
    if (draft.kind !== 'collect' || next.kind !== 'collect' || draft.command !== next.command)
      formScroll = {}
    draft = next
    draw()
  }
  function back() {
    if (ending) {
      ending = false
      draw()
      return
    }
    if (panel || scouted !== null) {
      panel = null
      scouted = null
      draw()
    } else if (draft.kind === 'collect') change(stepBack(draft))
    else cancel()
  }
  function fire(action: Action) {
    if (!dispatch(action).ok) return
    if (action.type === 'campaign' && selected !== null)
      stopMarch = map.march(selected, action.targetCityId)
    if (action.type === 'scout') {
      scouted = action.targetCityId
      dossierView = { tab: 0, offsets: {} }
    }
    if (draft.kind === 'collect')
      draft = action.type === 'campaign' ? { kind: 'idle' } : startCommand(draft.command)
  }
  function select(id: number, x: number, y: number) {
    if (isAwaitingTargetCity(draft)) {
      const next = advanceDraft(draft, { slot: 'target-city', targetCityId: id })
      const action = draftToAction(next)
      if (action && action.type !== 'campaign') fire(action)
      else change(next)
      return
    }
    selected = id
    anchor = { x, y }
    panel = null
    group = 'develop'
    change({ kind: 'pick-command' })
  }
  function worldDialog(title: string, w: number, h: number, close: () => void = back) {
    const box = dialog(hud, width, height, w, h, close)
    dialogHeader(box, w, close, title, height < 550)
    return box
  }
  function draw() {
    clear(hud)
    clear(overlay)
    hud.interactiveChildren = !ending
    const s = game.getSnapshot(),
      query = game.query,
      viewport = { width, height }
    const awaiting = isAwaitingTargetCity(draft)
    const targets = awaiting
      ? validTargetCityIds(
          draft,
          Object.values(s.cities).map((c) => c.id),
          game.canDispatch
        )
      : null
    map.refresh(selected, targets)
    const reports = reportsFor(game)
    function openReports() {
      cancel()
      reportsScroll.offset = 0
      seen = reports[0]
      panel = 'reports'
      draw()
    }
    hud.addChild(
      new Graphics()
        .rect(11, 11, width - 22, height - 22)
        .stroke({ color: 0x916538, width: 1, alpha: 0.55 })
        .rect(16, 16, width - 32, height - 32)
        .stroke({ color: 0x916538, width: 1, alpha: 0.4 })
        .rect(22, 21, 26, 42)
        .fill(0x9a3826)
    )
    const compact = height < 550
    const titleY = compact ? 41 : 53
    label(hud, '三\n国', 35, 41, 15, 0xffedc7)
    const title = label(hud, '山河', compact ? 97 : 117, titleY, compact ? 38 : 58, 0x342c20)
    title.style.fontFamily = 'Calligraphy'
    if (!awaiting) {
      const date = hud.addChild(new Container())
      const numberSize = compact ? 19 : 24
      const unitSize = compact ? 11 : 14
      const addDatePart = (value: string, size: number, x: number) => {
        const part = label(date, value, x, 0, size, 0x342c20)
        part.style.fontFamily = title.style.fontFamily
        part.anchor.set(0, 1)
        return x + part.width
      }
      const yearEnd = addDatePart('年', unitSize, addDatePart(String(s.year), numberSize, 0) + 2)
      date.addChild(new Graphics().circle(yearEnd + 9, -numberSize / 2, 1.5).fill(0xb18b5e))
      const monthEnd = addDatePart(String(s.month), numberSize, yearEnd + 18)
      const dateWidth = addDatePart('月', unitSize, monthEnd + 2)
      date.position.set(title.x - dateWidth / 2, compact ? 90 : 117)
      const lord = hud.addChild(new Container())
      lord.position.set(14, height - 144)
      const legend = hud.addChild(new Container())
      legend.position.set(24, height - 32)
      ;(
        [
          ['我方', 'player'],
          ['敌方', 'enemy'],
          ['空城', 'empty'],
        ] as const
      ).forEach(([text, kind], i) => {
        const x = i * 52
        if (legendTextures) {
          const image = legend.addChild(new Sprite(legendTextures[kind]))
          image.width = 22
          image.height = 16.5
          image.position.set(x, 0)
        }
        label(legend, text, x + 34, 8, 10, 0x342c20)
      })
      const nameplate = lord.addChild(
        new Graphics().rect(36, 44, 144, 60).fill({ color: 0xffefcb, alpha: 0.42 })
      )
      portrait(lord, s.playerLordId, 0, 0, 110)
      label(lord, '主公', 119, 53, 11, 0x8a3928)
      label(lord, s.officers[s.playerLordId]?.name ?? '', 130, 75, 21, 0x342c20)
      label(lord, '治下 ' + query.playerCities().length + ' 城 ›', 138, 96, 13, 0x342c20)
      lord.eventMode = 'static'
      lord.cursor = 'pointer'
      lord.hitArea = new Rectangle(0, 0, 180, 110)
      buttonFeedback(lord, nameplate)
      lord.on('pointertap', () => {
        citiesScroll.offset = 0
        panel = 'cities'
        draw()
      })
      const month = hud.addChild(buttonFrame(146, 51))
      month.position.set(width - 169, height - 70)
      const canAdvance = game.canDispatch({ type: 'endMonth' }).ok
      const advance = label(month, '月末', 53, 25, 20, 0xf7e8c2)
      advance.alpha = canAdvance ? 1 : 0.5
      advance.eventMode = 'static'
      advance.cursor = canAdvance ? 'pointer' : 'default'
      advance.hitArea = new Rectangle(-51, -24, 99, 49)
      if (canAdvance) buttonFeedback(advance)
      advance.on('pointertap', () => {
        if (canAdvance) {
          cancel()
          dispatch({ type: 'endMonth' })
        }
      })
      month.addChild(
        new Graphics().moveTo(100, 12).lineTo(100, 39).stroke({ width: 1, color: 0xd5ad66 })
      )
      const toggle = label(month, '···', 121, 25, 22, 0xffdf99)
      toggle.eventMode = 'static'
      toggle.cursor = 'pointer'
      toggle.hitArea = new Rectangle(-20, -24, 43, 49)
      buttonFeedback(toggle)
      toggle.on('pointertap', () => {
        panel = panel === 'month' ? null : 'month'
        selected = null
        draft = { kind: 'idle' }
        draw()
      })
      if (panel === 'month') {
        const menu = paper(hud, width - 163, height - 222, 148, 148)
        option(menu, '军报', 8, 8, 132, 44, openReports)
        if (canSaveGame(s)) {
          option(menu, '保存游戏', 8, 53, 132, 44, () => {
            cancel()
            save()
          })
          option(menu, '结束游戏', 8, 98, 132, 44, () => {
            ending = true
            draw()
          })
        }
      } else if (reports[0] !== seen && draft.kind === 'idle')
        option(hud, '军报', width - 244, height - 66, 68, 44, openReports)
    }
    if (ending) {
      decision(
        overlay,
        width,
        height,
        '结束游戏',
        '返回首页后，未保存的进度将丢失。',
        '确认结束',
        back,
        end
      )
      return
    }
    const w = Math.min(width - 24, 760),
      h = Math.min(height - 24, 640)
    if (panel === 'cities') {
      const box = worldDialog('巡视城池', w, h)
      option(box, '全图', w - 96, 10, 80, 44, () => {
        map.overview()
        cancel()
      })
      const cities = query.playerCities()
      rows(
        box,
        w,
        h,
        56,
        cities.map((c) => {
          const harvest = query.income('agriculture', c.agriculture),
            tax = query.income('commerce', c.commerce)
          return `${c.name}  ${c.status === 'normal' ? '' : STATUS_LABEL[c.status]}  ${query.defendingOfficers(c.id).length} 将空闲  ${tax.month}月收税 ${tax.amount}  ${harvest.month}月收粮 ${harvest.amount} ›`
        }),
        (i) => {
          const id = cities[i]!.id
          map.focus(id)
          select(id, width / 2, height / 2)
        },
        citiesScroll
      )
      return
    }
    if (panel === 'reports') {
      rows(worldDialog('军报', w, h), w, h, 56, reports, undefined, reportsScroll)
      return
    }
    if (selected === null) return
    const city = s.cities[selected]!,
      mine = city.lordId === s.playerLordId
    if (panel === 'details' || scouted !== null) {
      const id = scouted ?? selected,
        dh = Math.min(h, 460)
      dossier(worldDialog(s.cities[id]!.name + ' · 城务卷宗', w, dh), w, dh, game, id, dossierView)
      return
    }
    if (draft.kind === 'collect') {
      const name = COMMAND_LABEL[draft.command]
      if (awaiting) {
        const action = draftToAction(draft)
        if (action?.type === 'campaign') {
          const reselect = () => {
            if (draft.kind === 'collect') {
              const { targetCityId: _, ...next } = draft
              change(next)
            }
          }
          const pw = Math.min(w, 520)
          const box = dialog(hud, width, height, pw, 210, reselect)
          label(box, city.name + ' → ' + s.cities[action.targetCityId]!.name, pw / 2, 48, 24)
          label(
            box,
            `主将 ${s.officers[action.officerIds[0]!]!.name} · ${action.officerIds.length} 将 · ${query.campaignPlan(city.id, action.officerIds).troops} 兵 · ${action.provisions} 粮`,
            pw / 2,
            100,
            18,
            0xf8f4dd,
            pw - 36
          )
          option(box, '重选目标', pw / 2 - 166, 145, 152, 45, reselect)
          confirmButton(box, '确认出征', pw / 2 + 14, 145, 152, 45, () => fire(action))
        } else {
          const tw = Math.min(w, 630)
          const tip = paper(hud, (width - tw) / 2, height - 74, tw, 62)
          const speaker =
            draft.command === 'scout'
              ? s.playerLordId
              : (draft.officerId ?? draft.officerIds?.[0] ?? s.playerLordId)
          portrait(tip, speaker, 6, 3, 56)
          const summary =
            draft.command === 'campaign' && draft.officerIds
              ? `${draft.officerIds.length} 将 · ${query.campaignPlan(city.id, draft.officerIds).troops} 兵 · ${draft.provisions} 粮`
              : name
          label(
            tip,
            `${s.officers[speaker]?.name ?? ''} · ${summary} · ${targets?.length ? '选择目标城' : '暂无可选城池'}`,
            (tw - 146) / 2,
            31,
            16,
            0xf8f4dd,
            tw - 285
          )
          option(tip, '上一步', tw - 210, 10, 94, 44, back)
          option(tip, '取消', tw - 108, 10, 94, 44, cancel)
        }
        return
      }
      const wide = ['executor', 'target-officer', 'captive', 'campaign-members', 'item'].includes(
        draft.awaiting
      )
      const size = cityPanelLayout(viewport, wide),
        fh = Math.min(h, wide ? 640 : draft.awaiting === 'provisions' ? 260 : 354)
      if (draft.awaiting === 'provisions') {
        const rosterWidth = cityPanelLayout(viewport, true).width
        const roster = worldDialog(city.name + ' · ' + name, rosterWidth, h)
        drawForm(
          roster,
          rosterWidth,
          h,
          game,
          selected,
          { ...draft, awaiting: 'campaign-members' },
          change,
          fire,
          campaignRoster,
          formScroll
        )
        roster.interactiveChildren = false
      }
      const title = draft.awaiting === 'provisions' ? '随军粮草' : name
      const form = worldDialog(city.name + ' · ' + title, size.width, fh)
      drawForm(
        form,
        size.width,
        fh,
        game,
        selected,
        draft,
        change,
        fire,
        campaignRoster,
        formScroll
      )
      return
    }
    if (draft.kind !== 'pick-command') return
    const box = cityMenuLayout(anchor, viewport, mine)
    const row = box.row
    const menu = paper(hud, box.x, box.y, box.width, box.height)
    label(menu, city.name, mine ? 54 : box.width / 2, 28, 24).style.fontFamily = 'Calligraphy'
    if (mine) {
      label(
        menu,
        (city.status === 'normal' ? '' : STATUS_LABEL[city.status] + '  ') +
          '金 ' +
          city.gold +
          '   粮 ' +
          city.food +
          '   备兵 ' +
          city.reserveTroops,
        222,
        28,
        15,
        0xc6e4d8,
        254
      )
      menu.addChild(
        new Graphics()
          .moveTo(16, 48)
          .lineTo(350, 48)
          .moveTo(182, 55)
          .lineTo(182, 54 + 5 * row)
          .stroke({ width: 1, color: 0xbbdfd1, alpha: 0.35 })
      )
    }
    if (!mine) {
      label(
        menu,
        '归属：' + (city.lordId === null ? '空城' : s.officers[city.lordId]!.name),
        108,
        64,
        18
      )
      label(menu, '请从己方城派将侦察。', 108, 98, 15)
      return
    }
    const columns = COMMAND_GROUPS[group].length > 5 ? 2 : 1
    const commandWidth = 164 / columns
    const commands = menu.addChild(new Container())
    commands.position.set(186, 54)
    commands.layout = {
      width: 164,
      height: row * 5,
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: 2,
      rowGap: 0,
      alignContent: 'flex-start',
    }
    for (const cmd of COMMAND_GROUPS[group]) {
      option(commands, COMMAND_LABEL[cmd], 0, 0, commandWidth - 2, row, () =>
        change(startCommand(cmd))
      ).layout = { width: commandWidth - 2, height: row }
    }
    ;(Object.keys(COMMAND_GROUPS) as CommandGroup[]).forEach((g, i) => {
      const choose = () => {
        if (group !== g) {
          group = g
          draw()
        }
      }
      option(menu, COMMAND_GROUP_LABEL[g], 16, 54 + i * row, 162, row, choose, group === g).on(
        'pointerenter',
        (e) => {
          if (e.pointerType === 'mouse') choose()
        }
      )
    })
    option(menu, '城池详情', 16, 54 + 4 * row, 162, row, () => {
      dossierView = { tab: 0, offsets: {} }
      panel = 'details'
      draw()
    })
  }
  function escape(e: KeyboardEvent) {
    if (root.visible && root.interactiveChildren && e.key === 'Escape') back()
  }
  window.addEventListener('keydown', escape)
  const unsubscribe = game.subscribe(() =>
    queueMicrotask(() => {
      if (!root.destroyed && !game.getSnapshot().activeBattle) draw()
    })
  )
  return {
    root,
    feedbackDone,
    resize(w: number, h: number) {
      width = w
      height = h
      map.resize(w, h)
      draw()
    },
    destroy() {
      window.removeEventListener('keydown', escape)
      unsubscribe()
      stopMarch?.()
      map.destroy()
      root.destroy({ children: true })
      if (legendTextures) Object.values(legendTextures).forEach((texture) => texture.destroy(false))
    },
  }
}
