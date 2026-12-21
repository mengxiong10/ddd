import Phaser from 'phaser'
import type { City, CityId, GameState } from '../../core'
import { STATUS_LABEL } from '../labels'
import type { MenuPoint } from './city-menu-layout'
import { BATTLE_ART, SHANHE_ART, decodedWorldImage } from '../assets/registry'
import cityFrames from '../assets/city-frames.json'
import { canvasScale, canvasSize, syncCanvasSize } from '../phaser-viewport'
import { clampMapZoom, mapCoverScale, wheelZoomFactor } from '../map-zoom'
import {
  WORLD_WIDTH as WIDTH,
  WORLD_HEIGHT as HEIGHT,
  worldCityPosition as position,
  roadsForMap,
  CITY_SCALE,
  lordSurname,
} from './shanhe-map-view'

export interface ShanheMapModel {
  readonly game: {
    readonly cities: Readonly<
      Record<
        CityId,
        Pick<City, 'id' | 'name' | 'x' | 'y' | 'lordId'> & Partial<Pick<City, 'status'>>
      >
    >
    readonly officers: Readonly<Record<number, { readonly name: string }>>
    readonly adjacency: GameState['adjacency']
    readonly playerLordId: number
  }
  readonly selectedCityId: CityId | null
  readonly targetCityIds: readonly CityId[] | null
}

type FlagChange = { id: CityId; text: string; delta: number }
export interface MapCallbacks {
  select(cityId: CityId, anchor: MenuPoint): void
  dismiss(): void
  error(): void
}

const sameIds = (a: readonly number[] | null, b: readonly number[] | null) =>
  a === b || (a !== null && b !== null && a.length === b.length && a.every((id, i) => id === b[i]))

/** 预热摘要与 SDK 快照可画出同一帧；接用实例时不重建城池、旗帜与文字。 */
function sameDrawing(a: ShanheMapModel, b: ShanheMapModel): boolean {
  if (
    a.selectedCityId !== b.selectedCityId ||
    !sameIds(a.targetCityIds, b.targetCityIds) ||
    a.game.playerLordId !== b.game.playerLordId
  )
    return false
  const cities = Object.values(a.game.cities)
  if (cities.length !== Object.keys(b.game.cities).length) return false
  return cities.every((city) => {
    const next = b.game.cities[city.id]
    return (
      next !== undefined &&
      city.name === next.name &&
      city.x === next.x &&
      city.y === next.y &&
      city.lordId === next.lordId &&
      (city.status ?? 'normal') === (next.status ?? 'normal') &&
      (city.lordId === null ||
        a.game.officers[city.lordId]?.name === b.game.officers[city.lordId]?.name) &&
      sameIds(a.game.adjacency[city.id] ?? [], b.game.adjacency[city.id] ?? [])
    )
  })
}

const polygon = (points: readonly MenuPoint[]) =>
  points.map(({ x, y }) => new Phaser.Math.Vector2(x, y))

// 仅用于旗帜、地面标识和文字；建筑颜色来自三态城池图集，不叠加整体染色。
const CITY_COLORS = {
  player: { ink: 0x245d53, label: '#244e45' },
  enemy: { ink: 0x99452f, label: '#6a3828' },
  empty: { ink: 0x596b60, label: '#3b5148' },
} as const

/** 图集在显式生成阶段完成裁边与归一化，入场只登记三态帧。 */
function prepareCityTextures(scene: Phaser.Scene) {
  const texture = scene.textures.get('castle-atlas')
  for (const kind of ['player', 'enemy', 'empty'] as const) {
    const frame = cityFrames[kind]
    texture.add(`city-${kind}`, 0, frame.x, frame.y, frame.width, frame.height)
  }
}

export function createShanheMap(
  host: HTMLElement,
  initial: ShanheMapModel,
  callbacks: MapCallbacks
) {
  // StrictMode 会立即销毁再挂载；独立绝对定位容器避免待销毁 canvas 改变新实例的输入边界。
  const mount = document.createElement('div')
  // GPU 画布在完整首帧前保持隐藏，由同镜头的 CSS 底图承接初始化。
  Object.assign(mount.style, { position: 'absolute', inset: '0', visibility: 'hidden' })
  host.appendChild(mount)
  let model = initial
  let ready = false
  let destroyed = false
  let failed = false
  let active = true
  let dirty = false
  let renderedModel: ShanheMapModel | null = null
  const waiting = new Set<(ok: boolean) => void>()
  function complete(ok: boolean) {
    for (const resolve of waiting) resolve(ok)
    waiting.clear()
  }

  const vector = (point: MenuPoint) => new Phaser.Math.Vector2(point.x, point.y)
  const roadCurve = (road: ReturnType<typeof roadsForMap>[number]) =>
    new Phaser.Curves.CubicBezier(
      vector(road.start),
      vector(road.control1),
      vector(road.control2),
      vector(road.end)
    )
  class ShanheScene extends Phaser.Scene {
    private roads!: Phaser.GameObjects.Graphics
    private cities!: Phaser.GameObjects.Container
    private down: MenuPoint | null = null
    private dragging = false
    private pinching = false
    private lastPinch = 0
    private selectionPulse: Phaser.Tweens.Tween | null = null

    private effects = new Set<() => void>()
    private clearEffects() {
      for (const stop of this.effects) stop()
    }
    private animate(duration: number, frame: (t: number) => void, cleanup: () => void) {
      const clock = { t: 0 }
      const stop = () => {
        if (!this.effects.delete(stop)) return
        this.tweens.killTweensOf(clock)
        cleanup()
      }
      this.effects.add(stop)
      this.tweens.add({
        targets: clock,
        t: 1,
        duration,
        onUpdate: () => frame(clock.t),
        onComplete: stop,
      })
      frame(0)
      return stop
    }
    march(from: CityId, to: CityId) {
      const road = roadsForMap(model.game.cities, model.game.adjacency).find(
        (r) => r.from === Math.min(from, to) && r.to === Math.max(from, to)
      )
      if (!road || !this.textures.exists('column')) return
      const path = roadCurve(road)
      const left =
        position(model.game.cities[from]!.x, model.game.cities[from]!.y).x >
        position(model.game.cities[to]!.x, model.game.cities[to]!.y).x
      const group = this.add.container(0, 0)
      const riders = [1, 0, 0].map((frame, i) => {
        const unit = this.add
          .image(0, 0, 'column', frame)
          .setDisplaySize(i ? 40 : 56, i ? 40 : 56)
          .setFlipX(left)
          .setOrigin(0.5, 0.9)
        group.addAt(unit, 0)
        return unit
      })
      const banner = this.add.graphics().lineStyle(2, 0x423321).lineBetween(0, 0, 0, -45)
      banner.fillStyle(0x174e43).fillTriangle(0, -45, left ? 24 : -24, -42, 0, -30)
      group.add(banner)
      return this.animate(
        1680,
        (t) => {
          riders.forEach((unit, i) => {
            const progress = Phaser.Math.Clamp(t * 1.39 - i * 0.195, 0, 1)
            const p = path.getPointAt(from === road.from ? progress : 1 - progress)
            unit
              .setAlpha(Math.min(1, progress * 9, (1 - progress) * 8))
              .setPosition(p.x, p.y + (i === 1 ? 5 : 0) + Math.sin(progress * 32) * 2)
          })
          banner.setPosition(riders[0]!.x, riders[0]!.y - 5).setAlpha(riders[0]!.alpha)
        },
        () => group.destroy()
      )
    }
    changeFlags(changes: FlagChange[]) {
      const camera = this.cameras.main
      const scale = 1 / (camera.zoom * this.scale.zoom)
      let captioned = false
      for (const { id, text } of [...changes].sort(
        (a, b) => Math.abs(b.delta) - Math.abs(a.delta)
      )) {
        const node = this.cities.getByName('city-' + id) as Phaser.GameObjects.Container | null
        if (!node) continue
        const flag = node.getByName('standard') as Phaser.GameObjects.Container | null
        const own = model.game.cities[id]!.lordId === model.game.playerLordId
        const ring = this.add.ellipse(0, 12, 88, 48).setStrokeStyle(5, own ? 0x245d53 : 0x99452f)
        node.addAt(ring, 0)
        let caption: Phaser.GameObjects.Text | undefined
        if (!captioned && camera.worldView.contains(node.x, node.y)) {
          captioned = true
          const y = node.y + (node.y - camera.worldView.top < 80 * scale ? 50 : -60) * scale
          caption = this.add
            .text(node.x, y, text, {
              fontSize: '14px',
              fontFamily: 'serif',
              resolution: 2,
              backgroundColor: own ? '#245d53' : '#893926',
              color: '#fff3d2',
              padding: { x: 9, y: 5 },
            })
            .setOrigin(0.5)
            .setScale(scale)
          const margin = (caption.width / 2 + 10) * scale
          caption.x = Phaser.Math.Clamp(
            node.x,
            camera.worldView.left + margin,
            camera.worldView.right - margin
          )
        }
        this.animate(
          1800,
          (t) => {
            const lift = Phaser.Math.Easing.Cubic.Out(Math.min(1, t * 2))
            flag
              ?.setY(27 * (1 - lift))
              .setAlpha(lift)
              .setScale(1 + Math.sin(t * Math.PI) * 0.6)
            caption?.setAlpha(Math.min(1, t * 8, (1 - t) * 6))
            ring.setScale(1 + t).setAlpha(1 - t)
          },
          () => {
            flag?.setY(0).setAlpha(1).setScale(1)
            caption?.destroy()
            ring.destroy()
          }
        )
      }
    }
    preload() {
      for (const [key, url] of [
        ['shanhe-map', SHANHE_ART.landscape],
        ['castle-atlas', SHANHE_ART.cityAtlas],
      ] as const) {
        const image = decodedWorldImage(url)
        if (image) this.textures.addImage(key, image)
        else this.load.image(key, url)
      }
      this.load.on('loaderror', (file: Phaser.Loader.File) => {
        if (file.key === 'column') return
        failed = true
        complete(false)
        callbacks.error()
      })
    }

    create() {
      if (destroyed || failed) return
      prepareCityTextures(this)
      this.add.rectangle(0, 0, WIDTH, HEIGHT, 0xeee1c4).setOrigin(0)
      this.add.image(0, 0, 'shanhe-map').setOrigin(0).setDisplaySize(WIDTH, HEIGHT)
      this.roads = this.add.graphics()
      this.cities = this.add.container(0, 0)
      // 行军图集按需复用战场素材，地图首帧不等它。
      this.load.spritesheet('column', BATTLE_ART.units, { frameWidth: 256, frameHeight: 256 })
      this.load.start()
      this.input.addPointer(1)
      this.input.enabled = active
      this.input.mouse?.disableContextMenu()
      this.resetView(true)
      this.scale.on('resize', this.resize, this)
      this.events.once('shutdown', () => this.scale.off('resize', this.resize, this))
      this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.clearEffects()
        this.down = { x: pointer.x, y: pointer.y }
        this.dragging = false
        this.pinching = this.input.pointer1.isDown && this.input.pointer2.isDown
        this.lastPinch = 0
      })
      this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => this.move(pointer))
      this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => this.up(pointer))
      this.input.on('pointerupoutside', () => {
        this.down = null
        this.dragging = false
        this.pinching = false
      })
      this.input.on(
        'wheel',
        (_pointer: Phaser.Input.Pointer, _objects: unknown[], _dx: number, dy: number) => {
          callbacks.dismiss()
          this.zoom(this.cameras.main.zoom * wheelZoomFactor(dy))
        }
      )
      ready = true
      this.paint()
    }

    private resize() {
      callbacks.dismiss()
      this.scale.updateBounds()
      this.resetView(true)
    }

    resetView(overview = false, cityId = model.selectedCityId) {
      const camera = this.cameras.main
      const cover = mapCoverScale(this.scale.width, this.scale.height, WIDTH, HEIGHT)
      const selected = cityId === null ? null : model.game.cities[cityId]
      const focus = selected ? position(selected.x, selected.y) : { x: WIDTH / 2, y: HEIGHT / 2 }
      camera.setBounds(0, 0, WIDTH, HEIGHT)
      camera.setZoom(overview ? cover : cover * (canvasSize(this).width < 1000 ? 2 : 1.8))
      camera.centerOn(overview ? WIDTH / 2 : focus.x, overview ? HEIGHT / 2 : focus.y)
      camera.preRender()
      if (ready) this.paint()
    }

    private zoom(value: number) {
      const cover = mapCoverScale(this.scale.width, this.scale.height, WIDTH, HEIGHT)
      this.cameras.main.setZoom(clampMapZoom(value, cover))
      this.cameras.main.preRender()
      this.paint()
    }

    private move(pointer: Phaser.Input.Pointer) {
      if (!pointer.isDown || !this.down) return
      const a = this.input.pointer1
      const b = this.input.pointer2
      if (a.isDown && b.isDown) {
        const distance = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
        if (!this.pinching || !this.lastPinch) callbacks.dismiss()
        this.pinching = true
        if (this.lastPinch) this.zoom((this.cameras.main.zoom * distance) / this.lastPinch)
        this.lastPinch = distance
        return
      }
      if (this.pinching) return
      if (
        !this.dragging &&
        Math.hypot(pointer.x - this.down.x, pointer.y - this.down.y) > 8 / this.scale.zoom
      ) {
        this.dragging = true
        callbacks.dismiss()
      }
      if (this.dragging) {
        const camera = this.cameras.main
        camera.scrollX -= (pointer.x - pointer.prevPosition.x) / camera.zoom
        camera.scrollY -= (pointer.y - pointer.prevPosition.y) / camera.zoom
      }
    }

    private up(pointer: Phaser.Input.Pointer) {
      const click = this.down && !this.dragging && !this.pinching
      const wasPinching = this.pinching
      const remaining = [this.input.pointer1, this.input.pointer2].find((p) => p.isDown)
      if (wasPinching && remaining) {
        // 双指缩放后，保留手指可立即继续拖动，且不会被当成点城。
        this.down = { x: remaining.x, y: remaining.y }
        this.dragging = true
        this.pinching = false
        this.lastPinch = 0
        return
      }
      this.down = null
      this.pinching = false
      this.lastPinch = 0
      if (!click) return
      const camera = this.cameras.main
      camera.preRender()
      const world = camera.getWorldPoint(pointer.x, pointer.y)
      const scale = camera.zoom * this.scale.zoom * CITY_SCALE
      const city = Object.values(model.game.cities)
        .map((city) => {
          const p = position(city.x, city.y)
          const dx = (world.x - p.x) * camera.zoom * this.scale.zoom
          const dy = (world.y - p.y) * camera.zoom * this.scale.zoom
          const body =
            Math.abs(dx) <= Math.max(42 * scale, 22) &&
            dy >= -Math.max(30 * scale, 22) &&
            dy <= Math.max(58 * scale, 22)
          const banner =
            city.lordId !== null &&
            dx >= -3 * scale &&
            dx <= 34 * scale &&
            dy >= -52 * scale &&
            dy <= -30 * scale
          return { city, distance: Math.hypot(dx, dy), hit: body || banner }
        })
        .filter((candidate) => candidate.hit)
        .sort((a, b) => a.distance - b.distance || a.city.id - b.city.id)[0]
      if (!city) {
        callbacks.dismiss()
        return
      }
      if (model.targetCityIds && !model.targetCityIds.includes(city.city.id)) return
      const p = position(city.city.x, city.city.y)
      callbacks.select(city.city.id, {
        x: (p.x - camera.worldView.x) * camera.zoom * this.scale.zoom,
        y: (p.y - camera.worldView.y) * camera.zoom * this.scale.zoom,
      })
    }

    private compactOverview() {
      const cover = mapCoverScale(this.scale.width, this.scale.height, WIDTH, HEIGHT)
      return canvasSize(this).width < 1000 && this.cameras.main.zoom <= cover * 1.15
    }

    paint() {
      if (!ready) return
      dirty = false
      this.clearEffects()
      this.selectionPulse?.remove()
      this.selectionPulse = null
      this.roads.clear()
      this.cities.removeAll(true)
      const compact = this.compactOverview()
      // 参考舆图的细墨点线；仍使用同一邻接与避让曲线，始终画在城池之下。
      for (const road of roadsForMap(model.game.cities, model.game.adjacency)) {
        const points = roadCurve(road).getDistancePoints(7)
        const neighbor =
          road.from === model.selectedCityId
            ? road.to
            : road.to === model.selectedCityId
              ? road.from
              : null
        const activeRoute =
          neighbor !== null && (!model.targetCityIds || model.targetCityIds.includes(neighbor))
        if (activeRoute) {
          this.roads.lineStyle(8, 0xffefbd, 0.85).strokePoints(points)
          this.roads.lineStyle(4, 0x833722, 0.97).strokePoints(points)
        } else {
          this.roads.fillStyle(0x71583c, model.targetCityIds ? 0.32 : 0.76)
          for (const point of points) this.roads.fillCircle(point.x, point.y, compact ? 2.25 : 1.65)
        }
      }
      for (const city of Object.values(model.game.cities).sort((a, b) => a.id - b.id)) {
        const p = position(city.x, city.y)
        const mine = city.lordId === model.game.playerLordId
        const empty = city.lordId === null
        const kind = empty ? 'empty' : mine ? 'player' : 'enemy'
        const colors = CITY_COLORS[kind]
        // 固定世界尺寸：城池、旗帜和城名同组，全部只随相机缩放，无逆缩放补偿。
        const node = this.add.container(p.x, p.y).setScale(CITY_SCALE).setName(`city-${city.id}`)
        const highlighted =
          city.id === model.selectedCityId || model.targetCityIds?.includes(city.id)
        if (highlighted) {
          const selected = city.id === model.selectedCityId
          const halo = this.add
            .ellipse(0, 17, 80, 35, selected ? 0xf2ad35 : 0xf4d47b, selected ? 0.42 : 0.26)
            .setStrokeStyle(selected ? 3 : 1.5, selected ? 0xb43f25 : 0xcaa153, 0.95)
          node.add(halo)
          if (
            city.id === model.selectedCityId &&
            !window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ) {
            // 与全屏入口保持相同的两秒缩放、明暗呼吸节奏。
            halo.setAlpha(0.45).setScale(0.82)
            this.selectionPulse = this.tweens.add({
              targets: halo,
              alpha: 1,
              scaleX: 1.18,
              scaleY: 1.18,
              duration: 1000,
              ease: 'Sine.easeInOut',
              yoyo: true,
              repeat: -1,
            })
          }
        }
        node.add(this.add.image(0, 2, 'castle-atlas', `city-${kind}`).setDisplaySize(80, 60))
        if (!empty) {
          const surname = lordSurname(model.game.officers[city.lordId!]?.name ?? '')
          const flagWidth = surname.length > 1 ? 32 : 23
          const flag = this.add.graphics()
          const outline = polygon([
            { x: 1, y: -49 },
            { x: flagWidth, y: -49 },
            { x: flagWidth - 3, y: -40 },
            { x: flagWidth, y: -31 },
            { x: 1, y: -31 },
          ])
          flag.lineStyle(1.5, 0x413b2d).lineBetween(0, -22, 0, -51)
          flag.fillStyle(colors.ink).fillPoints(outline, true)
          flag.lineStyle(0.8, 0x413b2d, 0.9).strokePoints(outline, true)
          const standard = this.add.container(0, 0, [flag]).setName('standard')
          node.add(standard)
          standard.add(
            this.add
              .text((flagWidth - 1) / 2, -40, surname, {
                fontFamily: '"Noto Serif SC", "Songti SC", serif',
                fontSize: surname.length > 1 ? '12px' : '14px',
                fontStyle: 'bold',
                color: '#fff0c9',
                resolution: 2,
              })
              .setOrigin(0.5)
              .setName('lord-surname')
          )
        }
        const hazard =
          mine && city.status && city.status !== 'normal' ? STATUS_LABEL[city.status] : null
        if (hazard) {
          node.add(
            this.add
              .text(-28, -34, '!', {
                fontSize: '30px',
                fontStyle: 'bold',
                backgroundColor: '#933324',
                color: '#fff4cd',
                padding: { x: 6 },
                resolution: 2,
              })
              .setOrigin(0.5)
          )
        }
        const showName = !compact || mine || highlighted
        if (compact && showName) {
          const scale = this.cameras.main.zoom * this.scale.zoom * CITY_SCALE
          node.add(
            this.add
              .text(0, 32 + 6 / scale, city.name, {
                fontSize: '32px',
                fontStyle: 'bold',
                fontFamily: 'serif',
                color: hazard ? '#922916' : colors.label,
                stroke: '#fff0cb',
                strokeThickness: 6,
                resolution: 2,
              })
              .setOrigin(0.5)
              .setScale(11 / (32 * scale))
          )
        }
        if (showName && !compact) {
          const labelWidth = city.name.length * 15 + 20
          const selectedName = city.id === model.selectedCityId
          if (!empty) {
            const plaque = this.add.graphics()
            plaque
              .fillStyle(selectedName ? 0x963f30 : 0xeee0b6, selectedName ? 0.4 : 0.2)
              .fillPoints(
                polygon([
                  { x: -labelWidth / 2, y: 34 },
                  { x: labelWidth / 2, y: 34 },
                  { x: labelWidth / 2 + 3, y: 45 },
                  { x: labelWidth / 2, y: 56 },
                  { x: -labelWidth / 2, y: 56 },
                  { x: -labelWidth / 2 - 3, y: 45 },
                ]),
                true
              )
            plaque
              .lineStyle(0.8, 0xa88b50, selectedName ? 0.3 : 0.14)
              .strokeRect(-labelWidth / 2 + 2, 36, labelWidth - 4, 18)
            node.add(plaque)
          }
          node.add(
            this.add
              .text(0, 45, city.name, {
                fontFamily: '"Noto Serif SC", "Songti SC", serif',
                fontSize: '20px',
                fontStyle: 'bold',
                resolution: 2,
                color: selectedName ? '#542e22' : empty ? '#3b5148' : colors.label,
                stroke: '#f3e5c1',
                strokeThickness: 2,
              })
              .setOrigin(0.5)
              .setAlpha(1)
          )
        }
        if (model.targetCityIds && !model.targetCityIds.includes(city.id)) node.setAlpha(0.62)
        this.cities.add(node)
      }
    }
  }

  const scene = new ShanheScene('shanhe-world')
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: mount,
    backgroundColor: '#c8c6a4',
    scene: [scene],
    scale: canvasScale(host),
    render: { antialias: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
    input: { activePointers: 3 },
    callbacks: {
      postBoot: (instance) => {
        instance.canvas.setAttribute('aria-label', '水墨山河经营地图，可拖动缩放，点击城池下令')
        instance.events.on(Phaser.Core.Events.POST_RENDER, () => {
          if (!ready || destroyed) return
          mount.style.visibility = 'visible'
          renderedModel = model
          complete(true)
          if (!active) instance.loop.sleep()
        })
      },
    },
  })
  const syncSize = () => {
    if (!ready || destroyed) return
    syncCanvasSize(game, mount)
  }
  const resizeObserver = new ResizeObserver(syncSize)
  resizeObserver.observe(mount)
  const onVisible = () => {
    if (document.visibilityState === 'visible') syncSize()
  }
  document.addEventListener('visibilitychange', onVisible)
  document.addEventListener('fullscreenchange', syncSize)
  window.addEventListener('resize', syncSize)
  return {
    update(next: ShanheMapModel) {
      if (model === next) return
      const targetStart = next.targetCityIds && !model.targetCityIds
      const redraw = !sameDrawing(model, next)
      model = next
      if (!redraw) return
      dirty = true
      if (ready && active) {
        if (
          targetStart &&
          scene.cameras.main.zoom <=
            mapCoverScale(scene.scale.width, scene.scale.height, WIDTH, HEIGHT) * 1.15
        )
          scene.resetView()
        else scene.paint()
      }
    },
    /** 等最新模型完整绘制后才允许切页；预热时只绘一帧，随后休眠。 */
    prepare(next: ShanheMapModel): Promise<boolean> {
      if (destroyed || failed) return Promise.resolve(false)
      if (renderedModel === next && !dirty) return Promise.resolve(true)
      this.update(next)
      const rendered = new Promise<boolean>((resolve) => waiting.add(resolve))
      if (ready) {
        if (dirty) scene.paint()
        game.loop.wake()
      }
      return rendered
    },
    attach(nextHost: HTMLElement, nextCallbacks: MapCallbacks) {
      callbacks = nextCallbacks
      if (mount.parentElement === nextHost) return
      mount.style.visibility = 'hidden'
      nextHost.appendChild(mount)
      if (ready) syncSize()
    },
    setActive(next: boolean) {
      active = next
      if (!ready || destroyed) return
      scene.input.enabled = active
      if (active) {
        // wake 会同步 tick；休眠期间变更的模型在浏览器显示画布前刷新。
        if (dirty) scene.paint()
        syncSize()
        game.loop.wake()
      } else {
        game.loop.sleep()
      }
    },
    march(from: CityId, to: CityId) {
      if (ready && active && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        return scene.march(from, to)
    },
    changeFlags(changes: FlagChange[]) {
      if (ready && active && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        scene.changeFlags(changes)
    },
    locate(id: CityId) {
      if (!ready) return
      scene.resetView(false, id)
      const city = model.game.cities[id]!
      const p = position(city.x, city.y)
      const camera = scene.cameras.main
      return {
        x: (p.x - camera.worldView.x) * camera.zoom * scene.scale.zoom,
        y: (p.y - camera.worldView.y) * camera.zoom * scene.scale.zoom,
      }
    },
    resetView() {
      if (ready) {
        callbacks.dismiss()
        scene.resetView()
      }
    },
    overview() {
      if (ready) {
        callbacks.dismiss()
        scene.resetView(true)
      }
    },
    destroy() {
      destroyed = true
      resizeObserver.disconnect()
      document.removeEventListener('visibilitychange', onVisible)
      document.removeEventListener('fullscreenchange', syncSize)
      window.removeEventListener('resize', syncSize)
      complete(false)
      ready = false
      mount.remove()
      // Phaser 延至下一帧执行 destroy；休眠实例需唤醒才能真正释放 WebGL。
      game.destroy(true)
      if (game.isBooted && !game.loop.running) game.loop.wake()
    },
  }
}
