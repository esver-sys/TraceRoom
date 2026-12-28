import { readFile } from 'node:fs/promises'
import { expect, openPlan, renderFrame, test } from '../helpers/studio.js'

test('浏览器标签页和工作台共用可加载的房间图标', async ({ page }) => {
  const logo = page.locator('header img')
  await expect(logo).toBeVisible()
  await expect(logo).toHaveJSProperty('naturalWidth', 32)
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
    'href',
    String(await logo.getAttribute('src')),
  )
})

test('工作台的构建版本与根项目一致', async ({ page }) => {
  const manifest = JSON.parse(
    await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
  )
  await expect(page.locator('meta[name="application-version"]')).toHaveAttribute(
    'content',
    manifest.version,
  )
})

test('生产页面加载的入口和预加载脚本均不超过 500 kB', async ({ page }) => {
  const scripts = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter(
        (entry): entry is PerformanceResourceTiming =>
          entry instanceof PerformanceResourceTiming &&
          new URL(entry.name).pathname.endsWith('.js'),
      )
      .map((entry) => ({ name: new URL(entry.name).pathname, bytes: entry.decodedBodySize })),
  )
  expect(scripts.length).toBeGreaterThan(0)
  for (const script of scripts) {
    expect(script.bytes, script.name).toBeGreaterThan(0)
    expect(script.bytes, script.name).toBeLessThanOrEqual(500_000)
  }
})

test('常用桌面宽度下顶部工具栏保持一行，轴测和方案分支不会挤出按钮', async ({ page }) => {
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await page.getByRole('button', { name: '新建分支' }).click()
  await page.getByLabel('新分支名称').fill('极简客厅与餐厅组合方案')
  await page.getByRole('button', { name: '创建并切换' }).click()
  await expect(page.getByTitle('管理方案分支')).toBeVisible()
  await page.getByRole('button', { name: '轴测', exact: true }).click()
  await expect(page.getByRole('button', { name: '正交轴测', exact: true })).toBeVisible()
  const toolbar = page.locator('header')
  for (const width of [1280, 1366, 1440, 1580]) {
    await page.setViewportSize({ width, height: 950 })
    await renderFrame(page)
    const layout = await toolbar.evaluate((header) => {
      const bounds = header.getBoundingClientRect()
      const controls = [...header.querySelectorAll('button, input, select')].map((el) =>
        el.getBoundingClientRect(),
      )
      return {
        height: bounds.height,
        fits:
          header.scrollWidth <= header.clientWidth &&
          controls.every(
            (r, i) =>
              r.width > 0 &&
              r.top >= bounds.top &&
              r.bottom <= bounds.bottom &&
              r.height <= 36 &&
              (i === 0 || r.left >= (controls[i - 1]?.right ?? 0)),
          ),
      }
    })
    expect(layout, `toolbar at ${width}px`).toEqual({ height: 48, fits: true })
  }
})

test('2D 框选和 Shift 混选，批量删除后一次撤销恢复', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.drag(-30, -30, 550, 120)
  const summary = page.getByText('已选中 4 个对象')
  await expect(summary).toBeVisible()
  await expect(page.getByText('墙体 1 段 · 门窗 1 个 · 家具 2 件')).toBeVisible()
  await page.keyboard.down('Shift')
  await plan.click(95, 0)
  await expect(page.getByText('已选中 3 个对象')).toBeVisible()
  await plan.click(472, 52)
  await expect(page.getByText('已选中 2 个对象')).toBeVisible()
  await plan.click(230, 0)
  await expect(page.getByLabel('X (cm)')).toHaveValue('345')
  await plan.drag(-30, -30, 550, 120)
  await page.keyboard.up('Shift')
  await expect(summary).toBeVisible()
  await plan.hover(-30, -30)
  await page.mouse.down()
  await plan.hover(200, 200)
  await expect(page.getByLabel('框选范围')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.getByLabel('框选范围')).toHaveCount(0)
  await expect(summary).toBeVisible()
  await page.keyboard.press('Delete')
  await expect(page.getByText('未选中对象')).toBeVisible()
  await plan.drag(-30, -30, 550, 120)
  await expect(summary).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await renderFrame(page)
  await plan.drag(-30, -30, 550, 120)
  await expect(summary).toBeVisible()
})

test('拖动家具后锁定位置，后续拖动不改变坐标', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.drag(472, 52, 422, 102)
  const x = page.getByLabel('X (cm)')
  const y = page.getByLabel('Y (cm)')
  await expect(x).toHaveValue('420')
  await expect(y).toHaveValue('103.5')
  await page.getByTitle('锁定位置').click()
  await expect(x).toBeDisabled()
  await plan.drag(420, 103.5, 370, 150)
  await expect(x).toHaveValue('420')
  await expect(y).toHaveValue('103.5')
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
  await page.getByText('本地桥接（开发者）').click()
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

test('选中书桌后预览并放置台灯，改名不重置灯的偏移，空房间提示先选择台面', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(878, 387)
  const name = page.getByLabel('家具名称')
  await expect(name).toHaveValue('极简书桌')
  const lamp = page.getByRole('button', { name: /圆罩台灯/ })
  await lamp.click()
  await expect(page.getByRole('heading', { name: '放置「圆罩台灯」' })).toBeVisible()
  await plan.hover(620, 380)
  await expect(page.getByText(/请移动到书桌、床头柜、茶几或餐桌台面上/)).toBeVisible()
  await plan.click(620, 380)
  await expect(page.getByTitle('撤销 (Ctrl+Z)')).toBeDisabled()
  await plan.hover(860.5, 287)
  await expect(page.getByText('台面吸附')).toBeVisible()
  await plan.click(860.5, 287)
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

test('家具放置预览支持贴墙吸附、R 旋转、实时净距、吸附开关与 3D 预览落位', async ({ page }) => {
  const plan = await openPlan(page)
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await page.getByRole('button', { name: /空白标准房/ }).click()
  await page.getByRole('button', { name: '家具库' }).click()
  await renderFrame(page)

  // 1. Click wardrobe to enter placement preview, hover near west wall (x=48, y=200), verify snap badge & live clearances
  await page.getByRole('button', { name: /定制衣柜/ }).click()
  await expect(page.getByRole('heading', { name: '放置「定制衣柜」' })).toBeVisible()
  await plan.hover(48, 200)
  await expect(page.getByText('贴墙吸附')).toBeVisible()
  await expect(page.getByText(/放置「定制衣柜」 · 270°/)).toBeVisible()
  await expect(page.getByLabel('实时净距标尺')).toBeVisible()

  // Press R to rotate preview, then Esc to cancel without touching undo history
  await page.keyboard.press('r')
  await expect(page.getByText(/放置「定制衣柜」 · 0°/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: '放置「定制衣柜」' })).toBeHidden()
  await expect(page.getByText('未选中对象')).toBeVisible()

  // 2. Re-enter wardrobe placement, click near west wall to place flush, verify coordinates and undo
  await page.getByRole('button', { name: /定制衣柜/ }).click()
  await plan.hover(48, 200)
  await expect(page.getByText('贴墙吸附')).toBeVisible()
  await plan.click(48, 200)
  await expect(page.getByLabel('家具名称')).toHaveValue('定制衣柜')
  await expect(page.getByLabel('X (cm)')).toHaveValue('39.5')
  await expect(page.getByLabel('旋转 (°)')).toHaveValue('270')

  // Toggle snap off and verify button state
  const snapToggle = page.getByRole('button', { name: '吸附', exact: true })
  await expect(snapToggle).toHaveAttribute('aria-pressed', 'true')
  await snapToggle.click()
  await expect(snapToggle).toHaveAttribute('aria-pressed', 'false')
  await snapToggle.click()
  await expect(snapToggle).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press('Control+z')
  await expect(page.getByText('未选中对象')).toBeVisible()

  // 3. Switch to 3D and verify furniture placement preview works without forcing 2D
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await renderFrame(page)
  const rect = await page.locator('canvas').boundingBox()
  if (!rect) throw new Error('Missing canvas')
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  await page.getByRole('button', { name: /落地龟背竹/ }).click()
  await expect(page.getByRole('heading', { name: '放置「落地龟背竹」' })).toBeVisible()
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await page.mouse.move(cx, cy)
  await expect(page.getByText(/放置「落地龟背竹」 · \d+°/)).toBeVisible()
  await page.mouse.click(cx, cy)
  await expect(page.getByLabel('家具名称')).toHaveValue('落地龟背竹')
})

test('标尺测量工具支持 M 快捷键、自动吸附内墙并可清除和退出', async ({ page }) => {
  const plan = await openPlan(page)
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await page.getByRole('button', { name: /空白标准房/ }).click()
  await renderFrame(page)

  await page.keyboard.press('m')
  await expect(page.getByRole('heading', { name: '标尺测量工具' })).toBeVisible()

  // Measure blank room inner horizontal span: north-west inner corner (9, 9) -> north-east inner corner (491, 9) = 482 cm
  await plan.click(12, 12)
  await plan.hover(488, 12)
  await expect(page.getByLabel('测量距离读数')).toBeVisible()
  await plan.click(488, 12)
  await expect(page.getByText('已定格（再次点击开始新测距）')).toBeVisible()
  await expect(page.getByLabel('测量距离读数')).toHaveText('482 cm')
  await expect(page.getByText('482 cm (4.82 m)')).toBeVisible()

  await page.getByRole('button', { name: '清除', exact: true }).first().click()
  await expect(page.getByLabel('测量距离读数')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: '标尺测量工具' })).toBeHidden()
})

test('左右侧栏支持按钮与快捷键折叠展开并自适应画布宽度', async ({ page }) => {
  const canvas = page.locator('canvas')
  const leftAside = page.getByLabel('左侧工具与素材栏')
  const rightAside = page.getByLabel('右侧属性与 AI 面板')

  const initialBox = await canvas.boundingBox()
  if (!initialBox) throw new Error('Missing initial canvas')
  await expect(leftAside).toBeVisible()
  await expect(rightAside).toBeVisible()

  // Collapse left sidebar via button
  await page.getByRole('button', { name: '折叠左侧栏' }).click()
  await expect(leftAside).toBeHidden()
  await expect(page.getByRole('button', { name: '展开左侧栏' })).toBeVisible()
  const afterLeftBox = await canvas.boundingBox()
  expect(afterLeftBox?.width ?? 0).toBeGreaterThan(initialBox.width + 200)

  // Collapse right sidebar via ']' shortcut
  await page.keyboard.press(']')
  await expect(rightAside).toBeHidden()
  await expect(page.getByRole('button', { name: '展开右侧栏' })).toBeVisible()
  const afterBothBox = await canvas.boundingBox()
  expect(afterBothBox?.width ?? 0).toBeGreaterThan((afterLeftBox?.width ?? 0) + 250)

  // Clicking top audit pill expands left sidebar automatically
  await page.getByTitle('查看空间体检报告').click()
  await expect(leftAside).toBeVisible()
  await expect(page.getByText('空间确定性体检')).toBeVisible()

  // Expand right sidebar via button and verify canvas returns to original width
  await page.getByRole('button', { name: '展开右侧栏' }).click()
  await expect(rightAside).toBeVisible()
  const restoredBox = await canvas.boundingBox()
  expect(Math.abs((restoredBox?.width ?? 0) - initialBox.width)).toBeLessThan(4)
})

test('多方案分支支持新建、切换、并排对比与按房间局部合并并可一次撤销', async ({ page }) => {
  const plan = await openPlan(page)
  await page.getByRole('button', { name: '项目', exact: true }).click()

  // Create an empty branch "极简客厅版"
  await page.getByRole('button', { name: '新建分支' }).click()
  await page.getByLabel('新分支名称').fill('极简客厅版')
  await page.getByLabel('从毛坯开始').check()
  await page.getByRole('button', { name: '创建并切换' }).click()
  await expect(page.getByText(/已新建并切换至分支「极简客厅版」/)).toBeVisible()
  await expect(page.getByTitle('管理方案分支')).toContainText('极简客厅版')

  // Place a single bookshelf in the living room of the new branch
  await page.getByRole('button', { name: '家具库' }).click()
  await page.getByRole('button', { name: /开放书架/ }).click()
  await plan.click(240, 220)
  await expect(page.getByLabel('家具名称')).toHaveValue('开放书架')

  // Switch back to primary branch and open side-by-side compare modal
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await page.getByRole('button', { name: /^主方案/ }).click()
  await expect(page.getByText(/已切换至方案分支「主方案」/)).toBeVisible()
  await page.getByRole('button', { name: '对比合并' }).click()

  const modal = page.getByRole('dialog', { name: '方案分支对比与局部合并' })
  await expect(modal).toBeVisible()
  await expect(modal.getByAltText('主方案 平面预览')).toBeVisible()
  await expect(modal.getByAltText('极简客厅版 平面预览')).toBeVisible()
  await expect(modal).toContainText('开放书架')

  // Merge ONLY the living room layout from 极简客厅版 into 主方案
  await modal.getByRole('button', { name: '合并「起居客厅」布局' }).click()
  await expect(modal).toContainText('两套方案此房间布局一致')
  await modal.getByRole('button', { name: '关闭分支对比' }).click()
  await expect(modal).toBeHidden()

  // Verify BOM: living room's 实木餐桌 was replaced by 开放书架, while bedroom's 双人床 stayed intact
  await page.getByRole('button', { name: '体检', exact: true }).click()
  const leftAside = page.getByLabel('左侧工具与素材栏')
  await expect(leftAside.getByText('开放书架', { exact: true })).toBeVisible()
  await expect(leftAside.getByText('双人床', { exact: true })).toBeVisible()
  await expect(leftAside.getByText('实木餐桌', { exact: true })).toBeHidden()

  // One Ctrl+Z reverts the entire partial room merge atomically
  await page.keyboard.press('Control+z')
  await expect(leftAside.getByText('实木餐桌', { exact: true })).toBeVisible()
  await expect(leftAside.getByText('开放书架', { exact: true })).toBeHidden()
})

test('方案库支持 Ctrl+S、另存为、复制、重命名、搜索与二次确认删除，以及操作历史跳转', async ({
  page,
}) => {
  const title = page.getByLabel('项目名称')
  await title.fill('一号原始方案')
  await title.press('Enter')
  await page.keyboard.press('Control+s')
  await expect(page.getByText(/已保存「一号原始方案」/)).toBeVisible()

  await page.getByRole('button', { name: '项目', exact: true }).click()
  await page.getByRole('button', { name: '另存为副本' }).click()
  await page.getByLabel('另存为方案名称').fill('二号备用方案')
  await page.getByRole('button', { name: '确认另存为' }).click()
  await expect(page.getByText(/已另存为新方案「二号备用方案」/)).toBeVisible()
  await expect(page.getByText('本地已保存方案 (2)')).toBeVisible()

  // Duplicate & search & rename & confirmed delete
  await page.getByRole('button', { name: '复制方案 二号备用方案' }).click()
  await expect(page.getByText('本地已保存方案 (3)')).toBeVisible()

  const search = page.getByPlaceholder('搜索已保存方案...')
  await search.fill('二号备用方案 副本')
  await expect(page.getByText('二号备用方案 副本', { exact: true })).toBeVisible()
  await expect(page.getByText('一号原始方案', { exact: true })).toBeHidden()
  await search.fill('')

  await page.getByRole('button', { name: '重命名方案 二号备用方案 副本' }).click()
  await page.getByLabel('重命名本地方案').fill('终稿方案')
  await page.getByRole('button', { name: '确认重命名方案' }).click()
  await expect(page.getByText('终稿方案', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '删除方案 终稿方案' }).click()
  await expect(page.getByText('确认永久删除此方案？')).toBeVisible()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.getByText('本地已保存方案 (3)')).toBeVisible()

  await page.getByRole('button', { name: '删除方案 终稿方案' }).click()
  await page.getByRole('button', { name: '确认删除', exact: true }).click()
  await expect(page.getByText('本地已保存方案 (2)')).toBeVisible()

  // History timeline jump back 2 steps in one click
  const theme = page.getByLabel('纸张白描主题')
  await theme.selectOption('blueprint')
  await theme.selectOption('pure_ink')
  await page.getByRole('button', { name: '操作历史' }).click()
  const historyList = page.getByRole('region', { name: '操作历史列表' })
  await expect(historyList).toBeVisible()
  await historyList.getByRole('button', { name: /切换主题为 blueprint/ }).click()
  await expect(theme).toHaveValue('paper_oak')
})

test('未保存修改自动暂存到 IndexedDB，刷新后可通过恢复横幅还原', async ({ page }) => {
  const title = page.getByLabel('项目名称')
  await title.fill('未保存自动暂存户型')
  await title.press('Enter')
  await page.getByLabel('纸张白描主题').selectOption('pure_ink')

  await page.getByRole('button', { name: '项目', exact: true }).click()
  await expect(page.getByText(/已自动暂存/)).toBeVisible()

  page.on('dialog', (dialog) => dialog.accept())
  await page.reload()

  const banner = page.getByRole('region', { name: '自动保存草稿恢复' })
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('未保存自动暂存户型')
  await banner.getByRole('button', { name: '恢复草稿' }).click()
  await expect(banner).toBeHidden()
  await expect(title).toHaveValue('未保存自动暂存户型')
  await expect(page.getByLabel('纸张白描主题')).toHaveValue('pure_ink')
})

test('扩展家具库支持按分类与关键词搜索，并可将意式咖啡机吸附到餐边柜台面', async ({ page }) => {
  const plan = await openPlan(page)
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await page.getByRole('button', { name: /空白标准房/ }).click()
  await page.getByRole('button', { name: '家具库' }).click()
  await renderFrame(page)

  // Search and place the new sideboard against the north wall
  const search = page.getByPlaceholder(/搜索 .* 种白描家具或门窗/)
  await search.fill('餐边柜')
  await page.getByRole('button', { name: /餐边柜/ }).click()
  await plan.hover(250, 34)
  await expect(page.getByText('贴墙吸附')).toBeVisible()
  await plan.click(250, 34)
  await expect(page.getByLabel('家具名称')).toHaveValue('餐边柜')

  // Search and snap the new coffee machine onto the sideboard surface
  await search.fill('咖啡机')
  await page.getByRole('button', { name: /意式咖啡机/ }).click()
  await plan.hover(250, 30)
  await expect(page.getByText('台面吸附')).toBeVisible()
  await plan.click(250, 30)
  await expect(page.getByText(/已将「意式咖啡机」放置在「餐边柜」/)).toBeVisible()
  await expect(page.getByLabel('离地 Z')).toHaveValue('85')
})
