import { Container, Graphics, Text, Ticker } from 'pixi.js'
import { SKILL_DEFS, type BattleState, type Position } from '../../core'
import { BATTLE_STATUS_LABEL } from '../../ui/labels'
import { TILE } from './terrain'
import { battleText } from './text'

export function createEffects(
  world: Container,
  figures: Map<number, Container>,
  width: () => number,
  zoom: () => number,
  speed: () => number
) {
  const effects = world.addChild(new Container())
  let dead = false
  const animationWaits = new Set<() => void>()
  const animate = (duration: number, update: (t: number) => void) =>
    new Promise<void>((resolve) => {
      if (dead) {
        resolve()
        return
      }
      let elapsed = 0
      const finish = () => {
        Ticker.shared.remove(tick)
        animationWaits.delete(finish)
        resolve()
      }
      const tick = (ticker: Ticker) => {
        if (dead) {
          finish()
          return
        }
        elapsed += ticker.deltaMS
        const rate = speed()
        const t = Math.min(1, elapsed / (rate === 0 ? 1 : duration * rate))
        update(t)
        if (t === 1) finish()
      }
      animationWaits.add(finish)
      Ticker.shared.add(tick)
    })
  const move = async (figure: Container, path: readonly Position[]) => {
    for (const step of path) {
      const x = figure.x,
        y = figure.y
      await animate(110, (t) =>
        figure.position.set(
          x + ((step.x + 0.5) * TILE - x) * t,
          y + ((step.y + 0.5) * TILE - y) * t
        )
      )
      if (dead) return
    }
  }
  const changes = async (before: BattleState, after: BattleState) => {
    if (dead) return
    const labels: Text[] = []
    for (const u of Object.values(before.units)) {
      const next = after.units[u.officerId]
      if (!next) continue
      const delta = next.troops - u.troops
      const detail = [
        delta ? (delta > 0 ? '+' : '') + delta : '',
        next.mp !== u.mp ? `计谋 ${next.mp - u.mp > 0 ? '+' : ''}${next.mp - u.mp}` : '',
        next.status !== u.status ? BATTLE_STATUS_LABEL[next.status] : '',
        next.level > u.level ? `升至${next.level}级` : '',
      ]
        .filter(Boolean)
        .join(' · ')
      if (detail) {
        const node = battleText(width())(
          effects,
          detail,
          (next.pos.x + 0.5) * TILE,
          (next.pos.y + 0.2) * TILE,
          24,
          delta > 0 ? 0x245d53 : 0x99452f
        )
        node.anchor.set(0.5)
        node.scale.set(Math.max(1, 1 / zoom()))
        node.style.stroke = { color: 0xf7efd9, width: 3 }
        labels.push(node)
      }
    }
    if (labels.length)
      await animate(650, (t) =>
        labels.forEach((n) => {
          n.alpha = 1 - t * 0.7
          n.y -= 0.35
        })
      )
    labels.forEach((n) => {
      if (!n.destroyed) n.destroy()
    })
  }
  const strike = async (from: Position, target: Position, skillId?: number, ranged = false) => {
    if (dead) return
    const a = { x: (from.x + 0.5) * TILE, y: (from.y + 0.5) * TILE },
      b = { x: (target.x + 0.5) * TILE, y: (target.y + 0.5) * TILE },
      scale = Math.max(1, 1 / zoom())
    const effect = new Graphics()
    effects.addChild(effect)
    const def = skillId === undefined ? null : SKILL_DEFS[skillId]!
    const family = !def
      ? null
      : def.status === 'confused'
        ? 'seal'
        : def.target === 'ally'
          ? 'heal'
          : def.name.includes('火')
            ? 'fire'
            : def.name.includes('水') || def.name.includes('海')
              ? 'water'
              : def.status
                ? 'seal'
                : 'wind'
    const color = family
      ? { fire: 0xba7147, water: 0x6c98ad, heal: 0x6b916b, seal: 0xa27063, wind: 0x9aab9f }[family]
      : 0xa15f48
    if (family || ranged) {
      await animate(210, (t) => {
        effect.clear()
        const x = a.x + (b.x - a.x) * t,
          y = a.y + (b.y - a.y) * t
        if (family) effect.circle(x, y, 8 * scale).fill({ color, alpha: 0.8 })
        else {
          const angle = Math.atan2(b.y - a.y, b.x - a.x)
          effect
            .moveTo(x - Math.cos(angle) * 23 * scale, y - Math.sin(angle) * 23 * scale)
            .lineTo(x, y)
            .stroke({ color: 0x5b5541, width: 3 * scale })
        }
      })
    } else {
      const figure = [...figures.values()].find(
        (f) => Math.abs(f.x - a.x) < 1 && Math.abs(f.y - a.y) < 1
      )
      if (figure) {
        const length = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))
        await animate(190, (t) => {
          const d = Math.sin(t * Math.PI) * 14
          figure.position.set(a.x + ((b.x - a.x) / length) * d, a.y + ((b.y - a.y) / length) * d)
        })
      }
    }
    if (dead) return
    await animate(family ? 420 : 260, (t) => {
      effect.clear()
      const r = (9 + t * (family === 'wind' ? 36 : 24)) * scale
      effect
        .ellipse(b.x, b.y, r, family === 'water' ? r * 0.55 : r)
        .fill({ color, alpha: 0.2 * (1 - t) })
        .stroke({ color, width: 2 * scale, alpha: 1 - t })
      if (family) {
        for (let i = 0; i < 6; i++) {
          const rise = family === 'fire' || family === 'heal',
            angle = (i * Math.PI) / 3,
            x = b.x + (rise ? (i * 7 - 18) * scale : Math.cos(angle) * 36 * t * scale),
            y =
              b.y +
              (rise
                ? 10 - (30 + (i % 3) * 12) * t
                : Math.sin(angle) * (family === 'water' ? 14 : 36) * t) *
                scale
          effect
            .ellipse(
              x,
              y,
              (family === 'water' ? 6 : 3) * scale,
              (family === 'fire' ? 8 : 3) * scale
            )
            .fill({ color, alpha: 1 - t })
        }
      } else if (!ranged)
        effect
          .moveTo(b.x - 18 * scale, b.y + 25 * scale)
          .lineTo(b.x + 18 * scale, b.y - 25 * scale)
          .stroke({ color, width: 6 * scale, alpha: 1 - t })
    })
    if (!effect.destroyed) effect.destroy()
  }
  return {
    animate,
    move,
    changes,
    strike,
    destroy() {
      dead = true
      for (const finish of [...animationWaits]) finish()
    },
  }
}
