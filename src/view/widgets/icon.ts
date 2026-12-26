import { Container, Graphics, GraphicsContext, GraphicsPath } from 'pixi.js'
// Lucide icon paths for the city dossier.
const icons = {
  Coins:
    '<path d="M13.744 17.736a6 6 0 1 1-7.48-7.48" /><path d="M15 6h1v4" /><path d="m6.134 14.768.866-.5 2 3.464" /><circle cx="16" cy="8" r="6" />',
  Wheat:
    '<path d="M2 22 16 8" /><path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" /><path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" /><path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" /><path d="M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4Z" /><path d="M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z" /><path d="M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z" /><path d="M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z" />',
  Swords:
    '<polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5" /><line x1="13" x2="19" y1="19" y2="13" /><line x1="16" x2="20" y1="16" y2="20" /><line x1="19" x2="21" y1="21" y2="19" /><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5" /><line x1="5" x2="9" y1="14" y2="18" /><line x1="7" x2="4" y1="17" y2="20" /><line x1="3" x2="5" y1="19" y2="21" />',
  Store:
    '<path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5" /><path d="M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244" /><path d="M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05" />',
  Heart:
    '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" />',
  ShieldCheck:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" />',
  UserRound: '<circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" />',
} as const

const attackPath = 'M3 21l6-6m-4-2 6 6M8 14L17 4l4-1-1 5-10 9'
const battlePaths = {
  home: 'M12 2v5m0 10v5M2 12h5m10 0h5M12 4a8 8 0 1 0 .01 0M9 12l3-3 3 3-3 3z',
  roster: attackPath + 'M4 3l4 1 3 4-3 3-4-4zM16 13l5 5-3 3-5-5M14 20l6-6',
  orders: 'M5 22V2m0 2c6-4 8 5 16 1l-4 5 3 4c-6 4-10-5-15-1',
  attack: attackPath,
  skill: 'M11 21L2 9Q12-3 22 9L11 21zM7 6l4 15 6-15M12 4l-1 17',
  rest: 'M3 12h18v3H3zM5 15v5m14-5v5M6 12V7h5q4 0 4 5M5 6a2 2 0 1 0 .01 0',
  back: 'M10 5l-7 7 7 7M4 12h11q6 0 6 7',
}
type Icon = keyof typeof icons | keyof typeof battlePaths
const iconCache = new Map<Icon, GraphicsContext>()

export function icon(parent: Container, name: Icon, x: number, y: number, size: number) {
  let context = iconCache.get(name)
  if (!context) {
    context = new GraphicsContext()
    if (name in icons) {
      context.svg(
        `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#c6e4d8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[name as keyof typeof icons]}</svg>`
      )
    } else {
      context
        .path(new GraphicsPath(battlePaths[name as keyof typeof battlePaths]))
        .stroke({ color: 0xebcb88, width: 1.65, cap: 'round', join: 'round' })
    }
    iconCache.set(name, context)
  }
  const graphic = parent.addChild(new Graphics(context))
  graphic.position.set(x, y)
  graphic.scale.set(size / 24)
  return graphic
}

const tower = new GraphicsPath(
  'M-9 -2L-5 -4 -5 -7 -8 -7 -4 -9 0 -12 4 -9 8 -7 5 -7 5 -4 9 -2 7 -1 7 6 10 8 -10 8 -7 6 -7 -1Z'
)
const gate = new GraphicsPath('M-2 7V4Q0 0 2 4V7Z')
function cityMarker(color: number) {
  return new GraphicsContext()
    .path(tower)
    .stroke({ color: 0xfff1cf, width: 3, join: 'round' })
    .path(tower)
    .fill(color)
    .path(gate)
    .fill(0xffe3a6)
    .moveTo(-4, -2)
    .lineTo(4, -2)
    .stroke({ color: 0xffe3a6, width: 1.5, cap: 'round' })
}
const cityIcons = {
  selected: cityMarker(0x9c2e1d),
  other: cityMarker(0x594a39),
  highlight: new GraphicsContext().path(tower).fill(0xffcd74),
}

export function cityIcon(
  parent: Container,
  style: keyof typeof cityIcons,
  x: number,
  y: number,
  size: number
) {
  const graphic = parent.addChild(new Graphics(cityIcons[style]))
  graphic.position.set(x, y)
  graphic.scale.set(size / 20)
  return graphic
}
