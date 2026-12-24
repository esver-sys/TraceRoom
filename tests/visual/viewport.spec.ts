import type { Page } from '@playwright/test'
import {
  drawPartition,
  expect,
  openPlan,
  renderFrame,
  startWindow,
  test,
} from '../helpers/studio.js'

async function snapshot(page: Page, name: string) {
  await renderFrame(page)
  // Compare the actual WebGL buffer. Floating labels and toasts belong to the DOM.
  const url = await page
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL('image/png'))
  const prefix = 'data:image/png;base64,'
  expect(url.startsWith(prefix)).toBe(true)
  const pixels = Buffer.from(url.slice(prefix.length), 'base64')
  expect(pixels).toMatchSnapshot(`${name}.png`)
}

test('示范户型的默认剖切、全高墙与平面图', async ({ page }) => {
  await snapshot(page, 'studio-3d')
  await page.getByLabel('墙体剖切模式').selectOption('full')
  await snapshot(page, 'full-walls-3d')
  await openPlan(page)
  await snapshot(page, 'studio-2d')
})

test('选墙、端点拖动预览与确认', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(310, 0)
  await expect(page.getByText('墙体尺寸（cm）')).toBeVisible()
  await snapshot(page, 'wall-selected')
  await plan.hover(0, 0)
  await page.mouse.down()
  await plan.hover(-40, 0)
  await snapshot(page, 'corner-preview')
  await page.mouse.up()
  await snapshot(page, 'corner-committed')
})

test('窗户预览、放置、移动和 T 型分墙后的 2D 与 3D', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(310, 0)
  await startWindow(page)
  await plan.hover(330, 0)
  await expect(page.getByText(/点击放置/)).toBeVisible()
  await snapshot(page, 'window-preview')
  await plan.click(330, 0)
  await expect(page.getByText('洞口尺寸（cm）')).toBeVisible()
  await snapshot(page, 'window-added')
  await plan.drag(330, 0, 375, 0)
  await snapshot(page, 'window-moved')
  await drawPartition(page, plan)
  await snapshot(page, 'split-2d')
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await snapshot(page, 'split-3d')
})
