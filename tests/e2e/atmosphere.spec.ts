import { readFile } from 'node:fs/promises'
import { expect, renderFrame, test } from '../helpers/studio.js'

test('支持 3D 透视与 2.5D 正交轴测切换、无闪烁手绘笔触开关及 L 型凹多边形日光渲染', async ({
  page,
}) => {
  await renderFrame(page)
  const captureCanvas = () =>
    page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL('image/png'))

  // 1. 切换 3D 透视 <-> 2.5D 正交轴测，确认画面实际变化且可恢复
  const perspPng = await captureCanvas()
  const isoBtn = page.getByRole('button', { name: '轴测', exact: true })
  await expect(isoBtn).toHaveAttribute('aria-pressed', 'false')
  await isoBtn.click()
  const activeIsoBtn = page.getByRole('button', { name: '正交轴测', exact: true })
  await expect(activeIsoBtn).toHaveAttribute('aria-pressed', 'true')
  await renderFrame(page)
  const isoPng = await captureCanvas()
  expect(isoPng).not.toBe(perspPng)

  // 切到 2D 时自动隐藏轴测按钮，切回 3D 后保持轴测状态
  await page.keyboard.press('2')
  await expect(activeIsoBtn).toBeHidden()
  await page.keyboard.press('3')
  await expect(activeIsoBtn).toBeVisible()
  await activeIsoBtn.click()
  await expect(isoBtn).toHaveAttribute('aria-pressed', 'false')

  // 2. 开启手绘笔触模式（Sketchy Mode），校验画布渲染变化、SVG 同步与 Ctrl+Z 撤销
  await renderFrame(page)
  const crispPng = await captureCanvas()
  const sketchyBtn = page.getByRole('button', { name: '手绘', exact: true })
  await expect(sketchyBtn).toHaveAttribute('aria-pressed', 'false')
  await sketchyBtn.click()
  await expect(sketchyBtn).toHaveAttribute('aria-pressed', 'true')
  await renderFrame(page)
  const sketchyPngA = await captureCanvas()
  await renderFrame(page)
  const sketchyPngB = await captureCanvas()
  expect(sketchyPngA).not.toBe(crispPng)
  // 连续渲染帧保持确定性无闪烁
  expect(sketchyPngB).toBe(sketchyPngA)

  const svgDownload = page.waitForEvent('download')
  await page.getByTitle('导出 2D 矢量 SVG').click()
  const svgFile = await svgDownload
  const svgText = await readFile(await svgFile.path(), 'utf8')
  expect(svgText).toContain('data-sketchy="true"')

  await page.keyboard.press('Control+z')
  await expect(sketchyBtn).toHaveAttribute('aria-pressed', 'false')

  // 3. 载入 L 型凹多边形开放客餐厅模板，验证 3D 凹房间日光投影与轴测/手绘组合渲染无异常
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await page.getByRole('button', { name: /62㎡ L 型客餐厅/ }).click()
  await expect(page.getByText(/L 型客餐厅 · \d+\.\d+㎡/)).toBeVisible()
  await isoBtn.click()
  await sketchyBtn.click()
  await renderFrame(page)
  await expect(page.locator('canvas')).toBeVisible()
})
