import type { SceneDocument } from '@traceroom/schema'

// A result without a draft must not advance the revision or create history.
export type CommandResult<T> =
  | { value: T; next?: never; label?: never }
  | { value: T; next: SceneDocument; label: string }

export function nextShortId(prefix: string, existingIds: readonly string[]): string {
  const used = new Set(existingIds)
  let n = 1
  while (used.has(`${prefix}${n}`)) n++
  return `${prefix}${n}`
}
