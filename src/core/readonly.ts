/** Public snapshots/results never expose mutable nested arrays or records. */
export type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T

/** Visit only new branches; immutable snapshots share already frozen descendants. */
const frozen = new WeakSet<object>()
export function freeze<T>(value: T): DeepReadonly<T> {
  if (value !== null && typeof value === 'object' && !frozen.has(value)) {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
    frozen.add(value)
  }
  return value as DeepReadonly<T>
}
