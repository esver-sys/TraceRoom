import { readFile } from 'node:fs/promises'
import { expect, openPlan, test } from '../helpers/studio.js'

test('全局单位制切换同步更新墙体、家具与测距显示并保持内部厘米精度，支持建筑蓝图 SVG、BOM CSV 与打印预览', async ({
  page,
}) => {
  const plan = await openPlan(page)
  const unitSelect = page.getByLabel('长度单位')
  await expect(unitSelect).toHaveValue('cm')

  // 1. 选中北墙（520 cm），切换至 mm 并用 mm 修改墙长，再切回 m 与 cm 校验换算
  await plan.click(310, 0)
  const lengthInput = page.getByLabel('长度 A → B')
  await expect(lengthInput).toHaveValue('520')

  await unitSelect.selectOption('mm')
  await expect(page.getByText('墙体尺寸（mm）')).toBeVisible()
  await expect(lengthInput).toHaveValue('5200')
  await expect(page.getByRole('button', { name: '修改墙长 5200 mm' })).toBeVisible()

  await lengthInput.fill('5300')
  await lengthInput.press('Enter')
  await expect(lengthInput).toHaveValue('5300')

  await unitSelect.selectOption('m')
  await expect(page.getByText('墙体尺寸（m）')).toBeVisible()
  await expect(lengthInput).toHaveValue('5.3')
  await expect(page.getByRole('button', { name: '修改墙长 5.30 m' })).toBeVisible()

  await unitSelect.selectOption('cm')
  await expect(lengthInput).toHaveValue('530')

  // 撤销 4 步（切 cm / 切 m / 改墙长 / 切 mm）回到原始 520 cm
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect(unitSelect).toHaveValue('cm')
  await expect(lengthInput).toHaveValue('520')

  // 2. 切至 mm 验证家具属性面板与标尺测距
  await unitSelect.selectOption('mm')
  await plan.click(345, 80)
  await expect(page.getByText('参数化尺寸（mm）')).toBeVisible()
  await expect(page.getByLabel('X (mm)', { exact: true })).toHaveValue('3450')
  await expect(page.getByLabel('Y (mm)', { exact: true })).toHaveValue('800')

  await page.keyboard.press('m')
  await plan.click(12, 12)
  await plan.click(512, 12)
  await expect(page.getByLabel('测量距离读数')).toContainText('mm')
  await page.keyboard.press('Escape')

  // 3. 导出建筑级白描蓝图 SVG，校验参数化线稿与图纸标注（跟随当前 mm 单位）
  const svgDownloadPromise = page.waitForEvent('download')
  await page.getByTitle('导出 2D 矢量 SVG').click()
  const svgFile = await svgDownloadPromise
  expect(svgFile.suggestedFilename()).toMatch(/\.svg$/)
  const svgText = await readFile(await svgFile.path(), 'utf8')
  expect(svgText).toContain('data-layer="dimensions"')
  expect(svgText).toContain('data-layer="north-arrow"')
  expect(svgText).toContain('data-layer="scale-bar"')
  expect(svgText).toContain('data-layer="title-block"')
  expect(svgText).toContain('data-catalog-id="bed_double"')
  expect(svgText).toContain('单位：mm')

  // 4. 导出 BOM CSV（含 UTF-8 BOM 头与 mm 规格表）
  const csvDownloadPromise = page.waitForEvent('download')
  await page.getByTitle('导出 BOM 算量清单 (CSV)').click()
  const csvFile = await csvDownloadPromise
  expect(csvFile.suggestedFilename()).toMatch(/-BOM\.csv$/)
  const csvText = await readFile(await csvFile.path(), 'utf8')
  expect(csvText.startsWith('\uFEFF')).toBe(true)
  expect(csvText).toContain('[房间面积明细]')
  expect(csvText).toContain('[家具与构件采购清单 (BOM)]')
  expect(csvText).toContain('宽度 (mm)')

  // 5. 在左侧「体检」面板校验 BOM 导出按钮并打开建筑图纸打印 / PDF 预览弹窗
  await page.getByRole('button', { name: '体检', exact: true }).click()
  await expect(page.getByText('单位 mm')).toBeVisible()
  const sidebarDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 CSV', exact: true }).click()
  const sidebarCsv = await sidebarDownload
  expect(sidebarCsv.suggestedFilename()).toBe(csvFile.suggestedFilename())
  expect(await readFile(await sidebarCsv.path(), 'utf8')).toBe(csvText)
  await page.getByRole('button', { name: '打印 / PDF' }).click()

  const printDialog = page.getByRole('dialog', { name: '建筑图纸与 BOM 打印预览' })
  await expect(printDialog).toBeVisible()
  await expect(printDialog.getByAltText(/建筑白描平面图/)).toBeVisible()
  await expect(printDialog).toContainText('一、房间面积明细')
  await expect(printDialog).toContainText('二、门窗洞口明细')
  await expect(printDialog).toContainText('三、家具与构件采购清单')

  const printDownload = page.waitForEvent('download')
  await printDialog.getByRole('button', { name: '导出 CSV', exact: true }).click()
  const printCsv = await printDownload
  expect(printCsv.suggestedFilename()).toBe(csvFile.suggestedFilename())
  expect(await readFile(await printCsv.path(), 'utf8')).toBe(csvText)

  // 取消勾选 BOM 表可仅打印纯图纸，按 Esc 关闭预览
  await printDialog.getByLabel('附带 BOM 算量表').uncheck()
  await expect(printDialog).not.toContainText('一、房间面积明细')
  await page.keyboard.press('Escape')
  await expect(printDialog).toBeHidden()
})
