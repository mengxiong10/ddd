import type { Container } from 'pixi.js'
export function clear(node: Container) {
  for (const child of node.removeChildren()) child.destroy({ children: true })
}
