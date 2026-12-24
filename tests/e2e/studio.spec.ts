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

test('家具属性编辑与复制按次入栈，MCP 示例不含本机盘符路径', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(472, 52)
  const itemName = page.getByLabel('家具名称')
  const angle = page.getByLabel('旋转 (°)')
  const originalName = await itemName.inputValue()
  const originalAngle = await angle.inputValue()

  await itemName.fill('测试矮柜')
  await itemName.press('Enter')
  await expect(itemName).toHaveValue('测试矮柜')
  await page.keyboard.press('Control+z')
  await expect(itemName).toHaveValue(originalName)

  await angle.fill('45')
  await angle.press('Enter')
  await expect(angle).toHaveValue('45')
  await page.keyboard.press('Control+z')
  await expect(angle).toHaveValue(originalAngle)

  await page.getByRole('button', { name: '复制家具' }).click()
  await expect(page.getByText(`已复制「${originalName}」`)).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(page.getByText('未选中对象')).toBeVisible()

  await page.getByRole('button', { name: 'MCP 桥接' }).click()
  await expect(page.locator('pre')).toContainText('/path/to/TraceRoom/packages/mcp/dist/cli.js')
  await expect(page.locator('pre')).not.toContainText('D:/')
})

test('内置 AI 规划期间禁止快捷键编辑，取消和失败后恢复操作', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(472, 52)
  await page.getByRole('button', { name: '内置 AI' }).click()
  await page.getByRole('button', { name: '配置 API' }).click()
  await page.getByPlaceholder('OpenAI 兼容 Base URL').fill(new URL('/mock', page.url()).href)
  await page.getByPlaceholder(/API Key/).fill('test-key')
  await page.getByPlaceholder(/帮我在客厅/).fill('移动家具')
  const endpoint = '**/mock/chat/completions'
  await page.route(endpoint, () => {}, { times: 1 })
  const pending = page.waitForRequest(endpoint)
  const send = page.getByRole('button', { name: '发送语义指令' })
  await send.click()
  await pending
  const dialog = page.getByRole('dialog', { name: 'AI 正在规划' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByText('已取消，未应用 AI 草稿')).toBeVisible()
  await page.route(endpoint, (route) => route.fulfill({ json: {} }))
  await send.click()
  await expect(page.getByText(/执行遇到错误/)).toBeVisible()
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: '属性参数' }).click()
  await expect(page.getByLabel('家具名称')).toBeVisible()
  await page.keyboard.press('Delete')
  await expect(page.getByText('未选中对象')).toBeVisible()
})
