import { readFile } from 'node:fs/promises'
import { expect, openPlan, renderFrame, test } from '../helpers/studio.js'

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

test('重排示范户型先生成草稿，丢弃保留人工编辑，采纳只需一次撤销', async ({ page }) => {
  await page.getByRole('button', { name: '体检', exact: true }).click()
  const table = page.locator('aside').first().getByText('实木餐桌', { exact: true })
  await expect(table).toBeVisible()
  await page.getByRole('button', { name: '内置 AI' }).click()
  const preset = page.getByRole('button', { name: /重排起居客厅/ })
  const accept = page.getByRole('button', { name: '采纳方案' })
  const preview = page.getByRole('region', { name: 'AI 方案草稿' })
  const theme = page.getByLabel('纸张白描主题')
  await preset.click()
  await expect(preview).toContainText(/移除.*实木餐桌/)
  await preview.getByRole('button', { name: '放大草稿平面图' }).click()
  const enlarged = page.getByRole('dialog', { name: '草稿平面预览' })
  await expect(enlarged.getByRole('img')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(enlarged).toBeHidden()
  await expect(table).toBeVisible()
  await expect(page.getByTitle('撤销 (Ctrl+Z)')).toBeDisabled()
  await theme.selectOption('blueprint')
  await expect(accept).toBeDisabled()
  await page.getByRole('button', { name: '丢弃草稿' }).click()
  await expect(theme).toHaveValue('blueprint')
  await expect(table).toBeVisible()
  await preset.click()
  await accept.click()
  await expect(preview).toBeHidden()
  await expect(table).toBeHidden()
  await page.keyboard.press('Control+z')
  await expect(table).toBeVisible()
  await expect(theme).toHaveValue('blueprint')
})

test('选中书桌后添加台灯，改名不重置灯的偏移，空房间提示先选择台面', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(878, 387)
  const name = page.getByLabel('家具名称')
  await expect(name).toHaveValue('极简书桌')
  const lamp = page.getByRole('button', { name: /圆罩台灯/ })
  await lamp.click()
  await expect(page.getByText(/已将「圆罩台灯」放置在「极简书桌」/)).toBeVisible()
  const y = page.getByLabel('Y (cm)')
  await expect(y).toHaveValue('287')
  await y.fill('292')
  await y.press('Enter')
  await expect(y).toHaveValue('292')
  await plan.click(878, 387)
  await name.fill('靠窗书桌')
  await name.press('Enter')
  await plan.click(860.5, 292)
  await expect(name).toHaveValue('圆罩台灯')
  await expect(y).toHaveValue('292')
  await y.fill('190')
  await y.press('Enter')
  await expect(page.getByText('物品超出台面范围')).toBeVisible()
  await expect(y).toHaveValue('292')
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await page.getByRole('button', { name: /空白标准房/ }).click()
  await page.getByRole('button', { name: '家具库' }).click()
  await lamp.click()
  await expect(page.getByText(/请先放置并选中书桌/)).toBeVisible()
  await expect(page.getByText('未选中对象')).toBeVisible()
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

test('2D 与 3D 视图均可拖动家具边角手柄可视化缩放，支持取消、撤销与锁定保护', async ({ page }) => {
  const plan = await openPlan(page)

  // 1. 2D 选中餐桌，拖右侧手柄时可按 Esc 取消，确认拖动后拉宽并可一次撤销
  await plan.click(345, 80)
  const widthSlider = page.getByLabel('宽度 W')
  const depthSlider = page.getByLabel('进深 D')
  const xInput = page.getByLabel('X (cm)')
  await expect(widthSlider).toHaveValue('130')
  await expect(depthSlider).toHaveValue('74')

  const rightHandle = page.getByLabel('调整家具宽度（右）')
  await expect(rightHandle).toBeVisible()
  const rightBox = await rightHandle.boundingBox()
  if (!rightBox) throw new Error('Missing 2D right resize handle')
  const rx = rightBox.x + rightBox.width / 2
  const ry = rightBox.y + rightBox.height / 2

  await page.mouse.move(rx, ry)
  await page.mouse.down()
  await page.mouse.move(rx + 36, ry, { steps: 3 })
  await expect(page.getByText(/Shift 1 cm 微调 · Esc 取消/)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(widthSlider).toHaveValue('130')
  await expect(page.getByTitle('撤销 (Ctrl+Z)')).toBeDisabled()

  await page.mouse.move(rx, ry)
  await page.mouse.down()
  await page.mouse.move(rx + 36, ry, { steps: 3 })
  await page.mouse.up()
  await expect.poll(async () => Number(await widthSlider.inputValue())).toBeGreaterThan(150)
  await expect.poll(async () => Number(await xInput.inputValue())).toBeGreaterThan(355)
  await page.keyboard.press('Control+z')
  await expect(widthSlider).toHaveValue('130')
  await expect(xInput).toHaveValue('345')

  // 2. 切到 3D 视图拖动前右角手柄同时缩放宽与深，并可一次撤销
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await renderFrame(page)
  const cornerHandle = page.getByLabel('调整家具宽深（前右）')
  await expect(cornerHandle).toBeVisible()
  const cornerBox = await cornerHandle.boundingBox()
  if (!cornerBox) throw new Error('Missing 3D corner resize handle')
  const cx = cornerBox.x + cornerBox.width / 2
  const cy = cornerBox.y + cornerBox.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 32, cy + 22, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Number(await widthSlider.inputValue())).not.toBe(130)
  await expect.poll(async () => Number(await depthSlider.inputValue())).not.toBe(74)
  await page.keyboard.press('Control+z')
  await expect(widthSlider).toHaveValue('130')
  await expect(depthSlider).toHaveValue('74')

  // 3. 锁定家具后隐藏所有缩放与高度手柄
  await page.getByTitle('锁定位置').click()
  await expect(cornerHandle).not.toBeVisible()
  await expect(page.getByLabel('调整家具高度')).not.toBeVisible()
})
