import Phaser from 'phaser'
import type { CityId, GameState } from '../../store/selectors'
import type { MenuPoint } from './city-menu-layout'
import { SHANHE_ART } from '../assets/registry'
import {
  WORLD_WIDTH as WIDTH,
  WORLD_HEIGHT as HEIGHT,
  worldCityPosition as position,
  roadsForMap,
} from './shanhe-map-view'

export interface ShanheMapModel {
  readonly game: GameState
  readonly selectedCityId: CityId | null
  readonly targetCityIds: readonly CityId[] | null
}

interface MapCallbacks {
  select(cityId: CityId, anchor: MenuPoint): void
  dismiss(): void
  ready(): void
  error(): void
}

const polygon = (points: readonly MenuPoint[]) =>
  points.map(({ x, y }) => new Phaser.Math.Vector2(x, y))

/** 三种配色共用原图裁切框，保证轮廓、屋顶中心和世界尺寸一致。 */
function prepareCityTextures(scene: Phaser.Scene) {
  const source = scene.textures.get('castle-enemy').getSourceImage() as HTMLImageElement
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const context = canvas.getContext('2d')!
  context.drawImage(source, 0, 0)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  let left = canvas.width,
    top = canvas.height,
    right = 0,
    bottom = 0
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if ((pixels[(y * canvas.width + x) * 4 + 3] ?? 0) < 80) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  const width = right - left + 1
  const height = bottom - top + 1
  for (const kind of ['player', 'enemy', 'empty']) {
    const image = scene.textures.get(`castle-${kind}`).getSourceImage() as HTMLImageElement
    const texture = scene.textures.createCanvas(`city-${kind}`, 320, 240)!
    texture.context.imageSmoothingEnabled = true
    texture.context.imageSmoothingQuality = 'high'
    // 只截取城池本体，也排除生成素材透明留白边缘的孤立像素。
    texture.context.drawImage(image, left, top, width, height, 0, 0, 320, 240)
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
  Object.assign(mount.style, { position: 'absolute', inset: '0' })
  host.appendChild(mount)
  let model = initial
  let ready = false
  let destroyed = false

  class ShanheScene extends Phaser.Scene {
    private roads!: Phaser.GameObjects.Graphics
    private cities!: Phaser.GameObjects.Container
    private down: MenuPoint | null = null
    private dragging = false
    private pinching = false
    private lastPinch = 0
    private selectionPulse: Phaser.Tweens.Tween | null = null

    preload() {
      this.load.image('shanhe-map', SHANHE_ART.landscape)
      this.load.image('castle-player', SHANHE_ART.cityPlayer)
      this.load.image('castle-enemy', SHANHE_ART.cityEnemy)
      this.load.image('castle-empty', SHANHE_ART.cityEmpty)
      this.load.on('loaderror', () => callbacks.error())
    }

    create() {
      if (destroyed) return
      prepareCityTextures(this)
      this.add.image(0, 0, 'shanhe-map').setOrigin(0).setDisplaySize(WIDTH, HEIGHT)
      this.roads = this.add.graphics()
      this.cities = this.add.container(0, 0)
      this.input.addPointer(1)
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
      callbacks.ready()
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
      this.down = null
      if (!this.input.pointer1.isDown && !this.input.pointer2.isDown) this.pinching = false
      if (!click) return
      const camera = this.cameras.main
      camera.preRender()
      const world = camera.getWorldPoint(pointer.x, pointer.y)
      const scale = camera.zoom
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
            dx <= 20 * scale &&
            dy >= -66 * scale &&
            dy <= -42 * scale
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
        const color = mine ? 0x344f68 : 0x9b5d43
        // 固定世界尺寸：城池、旗帜和城名同组，全部只随相机缩放，无逆缩放补偿。
        const node = this.add.container(p.x, p.y).setName(`city-${city.id}`)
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
        node.add(
          this.add
            .image(0, 2, `city-${empty ? 'empty' : mine ? 'player' : 'enemy'}`)
            .setDisplaySize(80, 60)
        )
        if (!empty) {
          const flag = this.add.graphics()
          flag.lineStyle(1.5, 0x413b2d).lineBetween(0, -27, 0, -65)
          flag.fillStyle(color).fillPoints(
            polygon([
              { x: 1, y: -63 },
              { x: 20, y: -62 },
              { x: 15, y: -56 },
              { x: 20, y: -51 },
              { x: 1, y: -50 },
            ]),
            true
          )
          flag.lineStyle(0.8, 0x413b2d, 0.9).strokePoints(
            polygon([
              { x: 1, y: -63 },
              { x: 20, y: -62 },
              { x: 15, y: -56 },
              { x: 20, y: -51 },
              { x: 1, y: -50 },
            ]),
            true
          )
          node.add(flag)
        }
        const showName =
          !compact || city.id === model.selectedCityId || model.targetCityIds?.includes(city.id)
        if (showName) {
          const labelWidth = city.name.length * 15 + 20
          const plaque = this.add.graphics()
          const selectedName = city.id === model.selectedCityId
          plaque.fillStyle(selectedName ? 0x963f30 : 0xeee0b6, selectedName ? 0.4 : 0.2).fillPoints(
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
          node.add(
            this.add
              .text(0, 45, city.name, {
                fontFamily: '"Noto Serif SC", "Songti SC", serif',
                fontSize: '18px',
                color: selectedName ? '#542e22' : '#342e22',
                stroke: '#f3e5c1',
                strokeThickness: 1,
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
      },
    },
  })
  return {
    update(next: ShanheMapModel) {
      model = next
      if (ready) scene.paint()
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
      ready = false
      mount.remove()
      game.destroy(true)
    },
  }
}
