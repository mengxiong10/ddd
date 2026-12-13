import Phaser from 'phaser'
import type { City, CityId, GameState } from '../../core'
import type { MenuPoint } from './city-menu-layout'
import { SHANHE_ART, decodedWorldImage } from '../assets/registry'
import cityFrames from '../assets/city-frames.json'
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
    readonly cities: Readonly<Record<CityId, Pick<City, 'id' | 'name' | 'x' | 'y' | 'lordId'>>>
    readonly officers: Readonly<Record<number, { readonly name: string }>>
    readonly adjacency: GameState['adjacency']
    readonly playerLordId: number
  }
  readonly selectedCityId: CityId | null
  readonly targetCityIds: readonly CityId[] | null
}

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
      (city.lordId === null ||
        a.game.officers[city.lordId]?.name === b.game.officers[city.lordId]?.name) &&
      sameIds(a.game.adjacency[city.id] ?? [], b.game.adjacency[city.id] ?? [])
    )
  })
}

const polygon = (points: readonly MenuPoint[]) =>
  points.map(({ x, y }) => new Phaser.Math.Vector2(x, y))

// 仅用于旗帜、地面标识和文字；建筑颜色来自三张独立 PNG，不叠加整体染色。
const CITY_COLORS = {
  player: { ink: 0x245d53, ground: 0x639e87, label: '#244e45' },
  enemy: { ink: 0x99452f, ground: 0xb96742, label: '#6a3828' },
  empty: { ink: 0x596b60, ground: 0xf8edcf, label: '#3b5148' },
} as const

/** 各图按建筑透明边界归一化，避免生成素材的画布留白影响世界尺寸与中心。 */
function prepareCityTextures(scene: Phaser.Scene) {
  for (const kind of ['player', 'enemy', 'empty'] as const) {
    const image = scene.textures.get(`castle-${kind}`).getSourceImage() as HTMLImageElement
    const frame = cityFrames[kind]
    const texture = scene.textures.createCanvas(`city-${kind}`, 320, 240)!
    texture.context.imageSmoothingEnabled = true
    texture.context.imageSmoothingQuality = 'high'
    texture.context.drawImage(image, frame.x, frame.y, frame.width, frame.height, 0, 0, 320, 240)
    texture.refresh()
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

  class ShanheScene extends Phaser.Scene {
    private roads!: Phaser.GameObjects.Graphics
    private cities!: Phaser.GameObjects.Container
    private down: MenuPoint | null = null
    private dragging = false
    private pinching = false
    private lastPinch = 0
    private selectionPulse: Phaser.Tweens.Tween | null = null

    preload() {
      for (const [key, url] of [
        ['shanhe-map', SHANHE_ART.landscape],
        ['castle-player', SHANHE_ART.cityPlayer],
        ['castle-enemy', SHANHE_ART.cityEnemy],
        ['castle-empty', SHANHE_ART.cityEmpty],
      ] as const) {
        const image = decodedWorldImage(url)
        if (image) this.textures.addImage(key, image)
        else this.load.image(key, url)
      }
      this.load.on('loaderror', () => {
        failed = true
        complete(false)
        callbacks.error()
      })
    }

    create() {
      if (destroyed || failed) return
      prepareCityTextures(this)
      this.add.image(0, 0, 'shanhe-map').setOrigin(0).setDisplaySize(WIDTH, HEIGHT)
      this.roads = this.add.graphics()
      this.cities = this.add.container(0, 0)
      this.input.addPointer(1)
      this.input.enabled = active
      this.input.mouse?.disableContextMenu()
      this.resetView(true)
      this.scale.on('resize', this.resize, this)
      this.events.once('shutdown', () => this.scale.off('resize', this.resize, this))
      this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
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
          this.zoom(this.cameras.main.zoom * Math.exp(-dy * 0.001))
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

    resetView(overview = false) {
      const camera = this.cameras.main
      const cover = Math.max(this.scale.width / WIDTH, this.scale.height / HEIGHT)
      const selected =
        model.selectedCityId === null ? null : model.game.cities[model.selectedCityId]
      const focus = selected ? position(selected.x, selected.y) : { x: WIDTH / 2, y: HEIGHT / 2 }
      camera.setBounds(0, 0, WIDTH, HEIGHT)
      camera.setZoom(overview ? cover : cover * (this.scale.width < 1000 ? 2 : 1.8))
      camera.centerOn(overview ? WIDTH / 2 : focus.x, overview ? HEIGHT / 2 : focus.y)
      camera.preRender()
      if (ready) this.paint()
    }

    private zoom(value: number) {
      const min = Math.max(this.scale.width / WIDTH, this.scale.height / HEIGHT)
      const max = Math.max(this.scale.width / WIDTH, this.scale.height / HEIGHT) * 2.8
      this.cameras.main.setZoom(Phaser.Math.Clamp(value, min, max))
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
      if (!this.dragging && Math.hypot(pointer.x - this.down.x, pointer.y - this.down.y) > 8) {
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
      const scale = camera.zoom * CITY_SCALE
      const city = Object.values(model.game.cities)
        .map((city) => {
          const p = position(city.x, city.y)
          const dx = (world.x - p.x) * camera.zoom
          const dy = (world.y - p.y) * camera.zoom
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
        x: (p.x - camera.worldView.x) * camera.zoom,
        y: (p.y - camera.worldView.y) * camera.zoom,
      })
    }

    private compactOverview() {
      const cover = Math.max(this.scale.width / WIDTH, this.scale.height / HEIGHT)
      return this.scale.width < 1000 && this.cameras.main.zoom <= cover * 1.15
    }

    paint() {
      if (!ready) return
      dirty = false
      this.selectionPulse?.remove()
      this.roads.clear()
      this.cities.removeAll(true)
      const compact = this.compactOverview()
      // 道路始终在城池之下。粗暗边 + 浅土色路面，让转弯看起来像地图上的道路。
      for (const road of roadsForMap(model.game.cities, model.game.adjacency)) {
        const vector = (point: MenuPoint) => new Phaser.Math.Vector2(point.x, point.y)
        const points = new Phaser.Curves.CubicBezier(
          vector(road.start),
          vector(road.control1),
          vector(road.control2),
          vector(road.end)
        ).getSpacedPoints(30)
        this.roads.lineStyle(4.5, 0x645638, 0.36).strokePoints(points, false)
        this.roads.lineStyle(2.2, 0xd5b982, 0.95).strokePoints(points, false)
      }
      for (const city of Object.values(model.game.cities).sort((a, b) => a.id - b.id)) {
        const p = position(city.x, city.y)
        const mine = city.lordId === model.game.playerLordId
        const empty = city.lordId === null
        const kind = empty ? 'empty' : mine ? 'player' : 'enemy'
        const colors = CITY_COLORS[kind]
        // 固定世界尺寸：城池、旗帜和城名同组，全部只随相机缩放，无逆缩放补偿。
        const node = this.add.container(p.x, p.y).setScale(CITY_SCALE).setName(`city-${city.id}`)
        if (!empty) {
          node.add(
            this.add
              .ellipse(0, 23, 82, 28, colors.ground, 0.32)
              .setStrokeStyle(1.5, colors.ink, 0.65)
          )
        }
        const highlighted =
          city.id === model.selectedCityId || model.targetCityIds?.includes(city.id)
        if (highlighted) {
          const halo = this.add
            .ellipse(0, 17, 80, 35, 0xf4d47b, 0.26)
            .setStrokeStyle(1.5, 0xcaa153, 0.95)
          node.add(halo)
          if (
            city.id === model.selectedCityId &&
            !window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ) {
            this.selectionPulse = this.tweens.add({
              targets: halo,
              alpha: 0.55,
              duration: 1300,
              yoyo: true,
              repeat: -1,
            })
          }
        }
        node.add(this.add.image(0, 2, `city-${kind}`).setDisplaySize(80, 60))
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
          node.add(flag)
          node.add(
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
        const showName =
          !compact || city.id === model.selectedCityId || model.targetCityIds?.includes(city.id)
        if (showName) {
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
                fontSize: '18px',
                color: selectedName ? '#542e22' : empty ? '#707361' : colors.label,
                stroke: '#f3e5c1',
                strokeThickness: empty ? 0 : 1,
              })
              .setOrigin(0.5)
              .setAlpha(selectedName ? 0.96 : 0.9)
          )
        }
        if (model.targetCityIds && !model.targetCityIds.includes(city.id)) node.setAlpha(0.38)
        this.cities.add(node)
      }
    }
  }

  const scene = new ShanheScene('shanhe-world')
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: mount,
    width: host.clientWidth,
    height: host.clientHeight,
    backgroundColor: '#c8c6a4',
    scene: [scene],
    scale: { mode: Phaser.Scale.RESIZE },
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
    const width = mount.clientWidth
    const height = mount.clientHeight
    if (width && height && (width !== game.scale.width || height !== game.scale.height)) {
      game.scale.resize(width, height)
    }
    game.scale.updateBounds()
  }
  return {
    update(next: ShanheMapModel) {
      if (model === next) return
      const redraw = !sameDrawing(model, next)
      model = next
      if (!redraw) return
      dirty = true
      if (ready && active) scene.paint()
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
      complete(false)
      ready = false
      mount.remove()
      // Phaser 延至下一帧执行 destroy；休眠实例需唤醒才能真正释放 WebGL。
      game.destroy(true)
      if (game.isBooted && !game.loop.running) game.loop.wake()
    },
  }
}
