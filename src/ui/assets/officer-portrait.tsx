import { PORTRAIT_ATLAS_SIZE, PORTRAIT_TILE, type OfficerPortrait } from './registry'

/** 内层 SVG 裁切单格，外层控制 contain/cover；透明留白不会露出相邻头像。 */
export function Portrait({
  portrait,
  alt = '',
  className = '',
  fit = 'contain',
  align = 'center',
}: {
  readonly portrait: OfficerPortrait
  readonly alt?: string
  readonly className?: string
  readonly fit?: 'contain' | 'cover'
  readonly align?: 'center' | 'bottom'
}) {
  return (
    <svg
      className={`officer-portrait ${className}`}
      viewBox={`0 0 ${PORTRAIT_TILE} ${PORTRAIT_TILE}`}
      preserveAspectRatio={`xMidY${align === 'bottom' ? 'Max' : 'Mid'} ${fit === 'cover' ? 'slice' : 'meet'}`}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
    >
      <svg
        width={PORTRAIT_TILE}
        height={PORTRAIT_TILE}
        viewBox={`${portrait.x} ${portrait.y} ${PORTRAIT_TILE} ${PORTRAIT_TILE}`}
        overflow="hidden"
      >
        <image href={portrait.image} width={PORTRAIT_ATLAS_SIZE} height={PORTRAIT_ATLAS_SIZE} />
      </svg>
    </svg>
  )
}
