import { readFile } from 'node:fs/promises'
import { expect, openPlan, test } from '../helpers/studio.js'

test('工作台的构建版本与根项目一致', async ({ page }) => {
  const manifest = JSON.parse(
    await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
  )
  await expect(page.locator('meta[name="application-version"]')).toHaveAttribute(
    'content',
    manifest.version,
  )
})

test('拖动家具后锁定位置，后续拖动不改变坐标', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.drag(472, 52, 422, 102)
  const x = page.getByLabel('X (cm)')
  const y = page.getByLabel('Y (cm)')
  await expect(x).toHaveValue('420')
  await expect(y).toHaveValue('100')
  await page.getByTitle('锁定位置').click()
  await expect(x).toBeDisabled()
  await plan.drag(420, 100, 370, 150)
  await expect(x).toHaveValue('420')
  await expect(y).toHaveValue('100')
  await page.getByTitle('解锁').click()
  await expect(x).toBeEnabled()
})

test('本地方案刷新后可重新打开，JSON 文件可导出和导入', async ({ page }) => {
  const title = page.getByLabel('项目名称')
  const name = '回归测试户型'
  await title.fill(name)
  await page.getByLabel('纸张白描主题').selectOption('blueprint')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText(/已保存.*IndexedDB/)).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await page.getByText(name, { exact: true }).click()
  await expect(title).toHaveValue(name)
  await expect(page.getByLabel('纸张白描主题')).toHaveValue('blueprint')

  const downloading = page.waitForEvent('download')
  await page.getByTitle('导出 Scene DSL JSON').click()
  const file = await downloading
  expect(file.suggestedFilename()).toBe(`${name}.traceroom.json`)
  const buffer = await readFile(await file.path())
  const data = JSON.parse(buffer.toString('utf8'))
  expect(data).toMatchObject({
    meta: { title: name, theme: 'blueprint' },
    openings: expect.arrayContaining([expect.objectContaining({ catalogId: 'door_single' })]),
  })
  await page.getByRole('button', { name: /空白标准房/ }).click()
  await expect(title).toHaveValue('空白白描房间')
  await page.locator('input[type=file]').setInputFiles({
    name: file.suggestedFilename(),
    mimeType: 'application/json',
    buffer,
  })
  await expect(title).toHaveValue(name)
  await expect(page.getByLabel('纸张白描主题')).toHaveValue('blueprint')
})
