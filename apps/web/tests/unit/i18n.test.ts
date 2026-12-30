import { CATALOG_ITEMS, THEME_PALETTES } from '@traceroom/catalog'
import { STARTER_TEMPLATES } from '@traceroom/core'
import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../../src/i18n/en.js'
import { i18n, resolveLanguage } from '../../src/i18n/index.js'
import { domainMessage, itemName, roomName } from '../../src/i18n/scene.js'
import { zh } from '../../src/i18n/zh.js'

describe('studio translations', () => {
  afterEach(async () => {
    await i18n.changeLanguage('zh')
  })

  it('localizes engine defaults and preserves custom names and unknown diagnostics', async () => {
    await i18n.changeLanguage('en')
    expect(roomName('房间 12')).toBe('Room 12')
    expect(roomName('小明的卧室')).toBe('小明的卧室')
    expect(itemName({ catalogId: 'desk', name: '极简书桌' })).toBe('Minimal desk')
    expect(itemName({ catalogId: 'desk', name: '私人书桌' })).toBe('私人书桌')
    expect(domainMessage('调整「极简书桌」')).toBe('Edit “Minimal desk”')
    expect(domainMessage('高度应为 90–220 cm')).toBe('Height must be 90–220 cm.')
    expect(domainMessage('网络错误 (502)')).toBe('网络错误 (502)')
  })

  it('prefers explicit choices and resolves regional browser languages', () => {
    expect(resolveLanguage('zh', ['en-US'])).toBe('zh')
    expect(resolveLanguage('en', ['zh-CN'])).toBe('en')
    expect(resolveLanguage(null, ['de', 'en-GB'])).toBe('en')
    expect(resolveLanguage('invalid', ['zh-TW', 'en'])).toBe('zh')
    expect(resolveLanguage('constructor', ['fr'])).toBe('zh')
    expect(resolveLanguage(null, [])).toBe('zh')
  })

  it('keeps the same keys and interpolation arguments in both languages', () => {
    const placeholders = (translation: typeof zh) =>
      JSON.parse(
        JSON.stringify(translation, (_, value) => {
          if (typeof value !== 'string') return value
          expect(value.trim()).not.toBe('')
          return (value.match(/{{\w+}}/g) ?? []).sort().join(',')
        }),
      )
    expect(placeholders(en)).toEqual(placeholders(zh))
  })

  it('covers every item, placement tip, theme and starter template', () => {
    expect(zh.catalog).toEqual(
      Object.fromEntries(CATALOG_ITEMS.map(({ id, name, aiHint }) => [id, { name, hint: aiHint }])),
    )
    expect(zh.theme).toEqual(
      Object.fromEntries(Object.values(THEME_PALETTES).map(({ id, name }) => [id, name])),
    )
    expect(zh.template).toEqual(
      Object.fromEntries(
        STARTER_TEMPLATES.map(({ id, name, subtitle }) => [id, { name, subtitle }]),
      ),
    )
  })
})
