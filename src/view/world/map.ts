import { cityAt, curve, sampleRoads, type Point } from './map-geometry'
import { bindMapGestures } from './map-gestures'
import { Assets, Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js'
import type { Game } from '../../core'
import { STATUS_LABEL } from '../labels'
import { BATTLE_ART, SHANHE_ART } from '../assets/registry'
import type { cityChanges } from '../feedback/situation'
import frames from '../assets/city-frames.json'
import {
  CITY_SCALE,
  WORLD_WIDTH as W,
  WORLD_HEIGHT as H,
  worldCityPosition as position,
  lordSurname,
} from './shanhe-map-view'
import { clampMapZoom, mapCoverScale } from '../map-zoom'
import {
  FACTION_PLAYER,
  FACTION_ENEMY,
  FACTION_PLAYER_DARK,
  FACTION_ENEMY_DARK,
} from '../faction-colors'

const sameIds = (a: readonly number[] | null, b: readonly number[] | null) =>
  a === b || (a !== null && b !== null && a.length === b.length && a.every((id, i) => id === b[i]))
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function createWorldMap(
  game: Game,
  onCity: (id: number, x: number, y: number) => void,
  onBlank: () => void
) {
  const root = new Container(),
    world = new Container(),
    roads = new Graphics(),
    cities = new Container(),
    effectsLayer = new Container()
  world.addChild(new Graphics().rect(0, 0, W, H).fill(0xeee1c4), roads, cities, effectsLayer)
  root.addChild(world)
  cities.sortableChildren = true
  root.eventMode = 'static'
  let width = 1,
    height = 1,
    zoom = 1,
    selected: number | null = null
  let targets: readonly number[] | null = null,
    dead = false,
    initialized = false
  let textures: Record<string, Texture> | null = null
  const cityNodes = new Map<
    number,
    { node: Container; halo: Graphics; standard: Container; name: Text; key: string }
  >()
  let lastVisual = ''
  let drawnRoads = '',
    geometryKey = '',
    wasCompact: boolean | null = null,
    drawnZoom = 0
  let roadGeometry: ReturnType<typeof sampleRoads> = []
  let animation = 0
  const effects = new Set<{
    start: number
    duration: number
    frame: (t: number) => void
    cleanup: () => void
  }>()
  const visible = () => {
    for (let n: Container | null = root; n; n = n.parent) if (!n.visible) return false
    return true
  }
  function animateFrame(now: number) {
    animation = 0
    if (dead) return
    if (visible()) {
      const wave = (1 - Math.cos(((now % 2000) * Math.PI) / 1000)) / 2
      for (const [id, city] of cityNodes) {
        if (id === selected) {
          city.halo.alpha = 0.45 + wave * 0.55
          city.halo.scale.set(0.82 + wave * 0.36)
        } else if (targets?.includes(id)) city.halo.alpha = 0.45 + wave * 0.55
      }
    }
    for (const e of [...effects]) {
      const t = Math.min(1, (now - e.start) / e.duration)
      e.frame(t)
      if (t === 1) {
        effects.delete(e)
        e.cleanup()
      }
    }
    if (effects.size || (!reducedMotion() && (selected !== null || targets?.length)))
      animation = requestAnimationFrame(animateFrame)
  }
  const schedule = () => {
    if (!animation && !dead && !reducedMotion()) animation = requestAnimationFrame(animateFrame)
  }
  const animate = (duration: number, frame: (t: number) => void, cleanup: () => void) => {
    if (dead || reducedMotion()) {
      cleanup()
      return () => {}
    }
    const e = { start: performance.now(), duration, frame, cleanup }
    const stop = () => {
      if (effects.delete(e)) cleanup()
    }
    effects.add(e)
    frame(0)
    schedule()
    return stop
  }
  const clamp = () => {
    world.scale.set(zoom)
    world.x = Math.min(0, Math.max(width - W * zoom, world.x))
    world.y = Math.min(0, Math.max(height - H * zoom, world.y))
  }
  const paint = () => {
    const state = game.getSnapshot()
    const compact = width < 1000 && zoom <= mapCoverScale(width, height, W, H) * 1.15
    const nextGeometry = Object.values(state.cities)
      .map((c) => `${c.id}:${c.x},${c.y}:${(state.adjacency[c.id] ?? []).join(',')}`)
      .join(';')
    if (nextGeometry !== geometryKey) {
      geometryKey = nextGeometry
      roadGeometry = sampleRoads(state)
    }
    const roadKey = `${geometryKey}|${selected}|${targets?.join(',') ?? '-'}|${compact}`
    if (roadKey !== drawnRoads) {
      drawnRoads = roadKey
      roads.clear()
      for (const { road, points } of roadGeometry) {
        const neighbor = road.from === selected ? road.to : road.to === selected ? road.from : null
        const active = neighbor !== null && (!targets || targets.includes(neighbor))
        if (active) {
          for (const [size, color, alpha] of [
            [8, 0xffefbd, 0.85],
            [4, 0x833722, 0.97],
          ] as const) {
            roads.moveTo(points[0]!.x, points[0]!.y)
            points.slice(1).forEach((p) => roads.lineTo(p.x, p.y))
            roads.stroke({ width: size, color, alpha })
          }
        } else
          for (const p of points)
            roads
              .circle(p.x, p.y, compact ? 2.25 : 1.65)
              .fill({ color: 0x71583c, alpha: targets ? 0.32 : 0.76 })
      }
    }
    for (const city of Object.values(state.cities)) {
      const p = position(city.x, city.y),
        own = city.lordId === state.playerLordId,
        empty = city.lordId === null
      const kind = empty ? 'empty' : own ? 'player' : 'enemy'
      const color = own ? FACTION_PLAYER : empty ? 0x596b60 : FACTION_ENEMY
      const labelColor = own ? FACTION_PLAYER_DARK : empty ? 0x3b5148 : FACTION_ENEMY_DARK
      const surname =
        city.lordId === null ? '' : lordSurname(state.officers[city.lordId]?.name ?? '')
      const key = `${city.name}|${city.x}|${city.y}|${kind}|${surname}|${city.status}|${!!textures}|${compact}`
      let item = cityNodes.get(city.id)
      if (!item || item.key !== key) {
        item?.node.destroy({ children: true })
        const node = cities.addChild(new Container())
        node.zIndex = city.id
        node.position.set(p.x, p.y)
        node.scale.set(CITY_SCALE)
        const halo = node.addChild(new Graphics())
        if (textures) {
          const image = node.addChild(new Sprite(textures[kind]))
          image.anchor.set(0.5)
          image.position.set(0, 2)
          image.width = 80
          image.height = 60
        }
        const standard = node.addChild(new Container())
        if (!empty) {
          const fw = surname.length > 1 ? 32 : 23
          standard.addChild(
            new Graphics()
              .moveTo(0, -22)
              .lineTo(0, -51)
              .stroke({ color: 0x413b2d, width: 1.5 })
              .poly([1, -49, fw, -49, fw - 3, -40, fw, -31, 1, -31])
              .fill(color)
              .stroke({ color: 0x413b2d, width: 0.8 })
          )
          const flag = standard.addChild(
            new Text({
              text: surname,
              style: {
                fontFamily: 'Shanhe, serif',
                fontSize: surname.length > 1 ? 12 : 14,
                fontWeight: 'bold',
                fill: 0xfff0c9,
              },
            })
          )
          flag.anchor.set(0.5)
          flag.position.set((fw - 1) / 2, -40)
        }
        if (own && city.status !== 'normal') {
          const hazard = new Text({
            text: '!',
            style: { fontSize: 30, fontWeight: 'bold', fill: 0xfff4cd },
          })
          hazard.position.set(-28, -34)
          hazard.anchor.set(0.5)
          hazard.label = STATUS_LABEL[city.status]
          node.addChild(new Graphics().rect(-40, -52, 24, 36).fill(0x933324), hazard)
        }
        const plate = node.addChild(new Graphics())
        plate.label = 'plate'
        const name = node.addChild(
          new Text({
            text: city.name,
            style: {
              fontFamily: 'Shanhe, serif',
              fontSize: 20,
              fontWeight: 'bold',
              fill: labelColor,
              stroke: { color: 0xf3e5c1, width: 2 },
            },
          })
        )
        name.anchor.set(0.5)
        item = { node, halo, standard, name, key }
        cityNodes.set(city.id, item)
      }
      const picked = city.id === selected,
        highlighted = picked || !!targets?.includes(city.id)
      item.halo.clear()
      item.halo.visible = highlighted
      item.halo.alpha = 1
      item.halo.scale.set(1)
      if (highlighted)
        item.halo
          .ellipse(0, 17, 40, 17.5)
          .fill({ color: picked ? 0xf2ad35 : 0xf4d47b, alpha: picked ? 0.42 : 0.26 })
          .stroke({ color: picked ? 0xb43f25 : 0xcaa153, width: picked ? 3 : 1.5, alpha: 0.95 })
      item.node.alpha = targets && !targets.includes(city.id) ? 0.62 : 1
      const plate = item.node.getChildByLabel('plate') as Graphics
      plate.clear()
      if (!compact && !empty) {
        const lw = city.name.length * 15 + 20
        plate
          .poly([-lw / 2, 34, lw / 2, 34, lw / 2 + 3, 45, lw / 2, 56, -lw / 2, 56, -lw / 2 - 3, 45])
          .fill({ color: picked ? 0x963f30 : 0xeee0b6, alpha: picked ? 0.4 : 0.2 })
          .rect(-lw / 2 + 2, 36, lw - 4, 18)
          .stroke({ color: 0xa88b50, alpha: picked ? 0.3 : 0.14, width: 0.8 })
      }
      item.name.visible = !compact || own || highlighted
      item.name.style.fill = picked ? 0x542e22 : labelColor
      if (wasCompact !== compact || drawnZoom !== zoom || item.name.y === 0) {
        item.name.y = compact ? 32 + 6 / (zoom * CITY_SCALE) : 45
        item.name.scale.set(compact ? 11 / (20 * zoom * CITY_SCALE) : 1)
      }
    }
    for (const [id, item] of cityNodes)
      if (!state.cities[id]) {
        item.node.destroy({ children: true })
        cityNodes.delete(id)
      }
    wasCompact = compact
    drawnZoom = zoom
    schedule()
  }
  const changeZoom = (value: number, anchor: Point = { x: width / 2, y: height / 2 }) => {
    const next = clampMapZoom(value, mapCoverScale(width, height, W, H))
    if (next === zoom) return
    const ratio = next / zoom
    world.x = anchor.x - (anchor.x - world.x) * ratio
    world.y = anchor.y - (anchor.y - world.y) * ratio
    zoom = next
    clamp()
    paint()
  }
  const gestures = bindMapGestures(
    root,
    world,
    () => zoom,
    changeZoom,
    clamp,
    onBlank,
    (click) => {
      const hit = cityAt(game.getSnapshot().cities, click, world, zoom)
      if (!hit) onBlank()
      else if (!targets || targets.includes(hit.city.id))
        onCity(hit.city.id, world.x + hit.p.x * zoom, world.y + hit.p.y * zoom)
    }
  )
  void Assets.load<Texture>(SHANHE_ART.landscape)
    .then((texture) => {
      if (dead) return
      const sprite = new Sprite(texture)
      sprite.width = W
      sprite.height = H
      world.addChildAt(sprite, 1)
    })
    .catch(console.error)
  void Assets.load<Texture>(SHANHE_ART.cityAtlas)
    .then((texture) => {
      if (dead) return
      // Mipmaps avoid aliasing the 320px castle frames into 20px overview icons.
      texture.source.autoGenerateMipmaps = true
      texture.source.scaleMode = 'linear'
      texture.source.updateMipmaps()
      textures = Object.fromEntries(
        Object.entries(frames).map(([kind, f]) => [
          kind,
          new Texture({
            source: texture.source,
            frame: new Rectangle(f.x, f.y, f.width, f.height),
          }),
        ])
      )
      paint()
    })
    .catch(console.error)
  const riderFrames: Texture[] = []
  const ridersReady = Assets.load<Texture>(BATTLE_ART.units)
    .then((texture) => {
      if (dead) return
      for (let i = 0; i < 2; i++)
        riderFrames.push(
          new Texture({ source: texture.source, frame: new Rectangle(i * 256, 0, 256, 256) })
        )
    })
    .catch(console.error)
  function focus(id: number) {
    const city = game.getSnapshot().cities[id]
    if (!city) return
    const p = position(city.x, city.y)
    zoom = clampMapZoom(
      mapCoverScale(width, height, W, H) * (width < 1000 ? 2 : 1.8),
      mapCoverScale(width, height, W, H)
    )
    world.position.set(width / 2 - p.x * zoom, height / 2 - p.y * zoom)
    clamp()
    paint()
  }
  return {
    root,
    resize(w: number, h: number) {
      if (width === w && height === h && initialized) return
      const center = { x: (width / 2 - world.x) / zoom, y: (height / 2 - world.y) / zoom }
      const ratio = zoom / mapCoverScale(width, height, W, H)
      width = w
      height = h
      root.hitArea = new Rectangle(0, 0, w, h)
      zoom = clampMapZoom(
        mapCoverScale(w, h, W, H) * (initialized ? ratio : 1),
        mapCoverScale(w, h, W, H)
      )
      world.position.set(
        w / 2 - (initialized ? center.x : W / 2) * zoom,
        h / 2 - (initialized ? center.y : H / 2) * zoom
      )
      gestures.clear()
      initialized = true
      clamp()
      paint()
    },
    refresh(id: number | null, next: readonly number[] | null) {
      const state = game.getSnapshot()
      const visual = Object.values(state.cities)
        .map(
          (c) =>
            `${c.id}:${c.name}:${c.x}:${c.y}:${c.lordId}:${c.status}:${c.lordId === null ? '' : state.officers[c.lordId]?.name}`
        )
        .join('|')
      const key =
        visual +
        '|' +
        state.playerLordId +
        '|' +
        Object.entries(state.adjacency)
          .map(([id, ids]) => `${id}:${ids.join(',')}`)
          .join(';')
      const changed = key !== lastVisual || id !== selected || !sameIds(targets, next)
      const startTarget = next !== null && targets === null
      lastVisual = key
      selected = id
      targets = next === null ? null : [...next]
      if (!changed) return
      if (startTarget && id !== null && zoom <= mapCoverScale(width, height, W, H) * 1.15) focus(id)
      else paint()
    },
    overview() {
      zoom = mapCoverScale(width, height, W, H)
      world.position.set((width - W * zoom) / 2, (height - H * zoom) / 2)
      clamp()
      paint()
    },
    focus,
    march(from: number, to: number): () => void {
      let cancelled = false,
        stop = () => {}
      void ridersReady.then(() => {
        if (cancelled || dead || reducedMotion() || riderFrames.length < 2) return
        const road = roadGeometry.find(
          ({ road }) => road.from === Math.min(from, to) && road.to === Math.max(from, to)
        )?.road
        if (!road) return
        const group = effectsLayer.addChild(new Container()),
          left =
            position(game.getSnapshot().cities[from]!.x, game.getSnapshot().cities[from]!.y).x >
            position(game.getSnapshot().cities[to]!.x, game.getSnapshot().cities[to]!.y).x
        const riders = [1, 0, 0].map((frame, i) => {
          const unit = new Sprite(riderFrames[frame])
          unit.anchor.set(0.5, 0.9)
          unit.width = unit.height = i ? 40 : 56
          if (left) unit.scale.x *= -1
          group.addChildAt(unit, 0)
          return unit
        })
        const banner = group.addChild(
          new Graphics()
            .moveTo(0, 0)
            .lineTo(0, -45)
            .stroke({ color: 0x423321, width: 2 })
            .poly([0, -45, left ? 24 : -24, -42, 0, -30])
            .fill(FACTION_PLAYER)
        )
        stop = animate(
          1680,
          (t) => {
            riders.forEach((unit, i) => {
              const progress = Math.max(0, Math.min(1, t * 1.39 - i * 0.195)),
                p = curve(road, from === road.from ? progress : 1 - progress)
              unit.alpha = Math.min(1, progress * 9, (1 - progress) * 8)
              unit.position.set(p.x, p.y + (i === 1 ? 5 : 0) + Math.sin(progress * 32) * 2)
            })
            banner.position.set(riders[0]!.x, riders[0]!.y - 5)
            banner.alpha = riders[0]!.alpha
          },
          () => group.destroy({ children: true })
        )
      })
      return () => {
        cancelled = true
        stop()
      }
    },
    changeFlags(changes: ReturnType<typeof cityChanges>): void {
      paint()
      if (reducedMotion()) return
      let captioned = false
      for (const { id, text } of [...changes].sort(
        (a, b) => Math.abs(b.delta) - Math.abs(a.delta)
      )) {
        const item = cityNodes.get(id)
        if (!item) continue
        const own = game.getSnapshot().cities[id]?.lordId === game.getSnapshot().playerLordId
        const ring = effectsLayer.addChild(
          new Graphics()
            .ellipse(0, 12, 44 * CITY_SCALE, 24 * CITY_SCALE)
            .stroke({ width: 5 * CITY_SCALE, color: own ? FACTION_PLAYER : FACTION_ENEMY })
        )
        ring.position.copyFrom(item.node.position)
        let caption: Container | null = null
        const sx = world.x + item.node.x * zoom,
          sy = world.y + item.node.y * zoom
        if (!captioned && sx >= 0 && sx <= width && sy >= 0 && sy <= height) {
          captioned = true
          caption = root.addChild(new Container())
          const title = new Text({
            text,
            style: { fontFamily: 'Shanhe, serif', fontSize: 14, fill: 0xfff3d2 },
          })
          title.anchor.set(0.5)
          caption.addChild(
            new Graphics()
              .rect(
                -title.width / 2 - 9,
                -title.height / 2 - 5,
                title.width + 18,
                title.height + 10
              )
              .fill(own ? FACTION_PLAYER : FACTION_ENEMY),
            title
          )
          caption.position.set(
            Math.max(title.width / 2 + 19, Math.min(width - title.width / 2 - 19, sx)),
            sy < 80 ? sy + 50 : sy - 60
          )
        }
        animate(
          1800,
          (t) => {
            const lift = 1 - (1 - Math.min(1, t * 2)) ** 3
            if (!item.standard.destroyed) {
              item.standard.y = 27 * (1 - lift)
              item.standard.alpha = lift
              item.standard.scale.set(1 + Math.sin(t * Math.PI) * 0.6)
            }
            if (caption) caption.alpha = Math.min(1, t * 8, (1 - t) * 6)
            ring.scale.set(1 + t)
            ring.alpha = 1 - t
          },
          () => {
            if (!item.standard.destroyed) {
              item.standard.y = 0
              item.standard.alpha = 1
              item.standard.scale.set(1)
            }
            caption?.destroy({ children: true })
            ring.destroy()
          }
        )
      }
    },
    destroy() {
      dead = true
      gestures.clear()
      cancelAnimationFrame(animation)
      for (const e of effects) e.cleanup()
      effects.clear()
      root.destroy({ children: true })
      cityNodes.clear()
      if (textures) Object.values(textures).forEach((texture) => texture.destroy(false))
      riderFrames.forEach((texture) => texture.destroy(false))
    },
  }
}
