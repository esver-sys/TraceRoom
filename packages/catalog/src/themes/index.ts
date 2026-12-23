import type { ThemeId } from '@traceroom/schema'
import type { ThemePalette } from '../types.js'
import { blueprint } from './blueprint.js'
import { paperOak } from './paper-oak.js'
import { pureInk } from './pure-ink.js'

export const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  paper_oak: paperOak,
  blueprint,
  pure_ink: pureInk,
}

export function getThemePalette(theme: ThemeId): ThemePalette {
  return THEME_PALETTES[theme]
}
