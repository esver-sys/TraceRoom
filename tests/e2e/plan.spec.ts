import {
  drawPartition,
  expect,
  openPlan,
  renderFrame,
  startWindow,
  test,
} from '../helpers/studio.js'

test('墙角拖动可取消，确认后可撤销、重做并精调厚度', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(310, 0)
  const length = page.getByLabel('长度 A → B')
  await expect(length).toHaveValue('520')
  await plan.hover(0, 0)
  await page.mouse.down()
  await plan.hover(-40, 0)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await plan.click(310, 0)
  await expect(length).toHaveValue('520')
  await expect(page.getByTitle('撤销 (Ctrl+Z)')).toBeDisabled()

  await plan.drag(0, 0, -40, 0)
  await expect.poll(async () => Number(await length.inputValue())).toBeCloseTo(560, 0)
  await page.keyboard.press('Control+z')
  await expect(length).toHaveValue('520')
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(async () => Number(await length.inputValue())).toBeCloseTo(560, 0)
  const thickness = page.getByLabel('厚度', { exact: true })
  await thickness.fill('21.5')
  await thickness.press('Enter')
  await plan.click(310, 0)
  await expect(thickness).toHaveValue('21.5')
})

test('拒绝覆盖已有门洞，添加窗户后可沿墙移动、精调和删除', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(310, 0)
  await startWindow(page)
  await plan.click(95, 0)
  await expect(page.getByText(/与同墙门窗重叠/)).toBeVisible()
  await expect(page.getByTitle('撤销 (Ctrl+Z)')).toBeDisabled()

  await plan.click(330, 0)
  const offset = page.getByLabel('中心距左端墙角')
  await expect(page.getByRole('heading', { name: '标准平开窗' })).toBeVisible()
  const original = Number(await offset.inputValue())
  expect(Math.abs(original - 330)).toBeLessThan(2)
  await plan.drag(330, 0, 375, 0)
  await expect.poll(async () => Math.abs(Number(await offset.inputValue()) - 375)).toBeLessThan(2)
  await offset.fill('360')
  await offset.press('Enter')
  await expect(page.getByText('左距 280 · 右距 80 cm')).toBeVisible()
  await page.keyboard.press('Delete')
  await expect(offset).not.toBeVisible()
  await page.keyboard.press('Control+z')
  await plan.click(360, 0)
  await expect(offset).toHaveValue('360')
})

test('T 型墙分割后门窗仍在原位置，中心距改为相对各自的新墙段', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(310, 0)
  await startWindow(page)
  await plan.click(330, 0)
  const offset = page.getByLabel('中心距左端墙角')
  await offset.fill('350')
  await offset.press('Enter')
  await expect(page.getByText('左距 270 · 右距 90 cm')).toBeVisible()

  await drawPartition(page, plan)
  await plan.click(350, 0)
  await expect(page.getByRole('heading', { name: '标准平开窗' })).toBeVisible()
  await expect(offset).toHaveValue('130')
  await expect(page.getByText('左距 50 · 右距 90 cm')).toBeVisible()
  await plan.click(95, 0)
  await expect(page.getByRole('heading', { name: '单开平开门' })).toBeVisible()
  await expect(offset).toHaveValue('95')
  await expect(page.getByText('左距 50 · 右距 80 cm')).toBeVisible()
  await page.keyboard.press('Control+z')
  await plan.click(350, 0)
  await expect(offset).toHaveValue('350')
})

test('切换到 3D 会取消放置，返回平面后可以从素材库自由放窗', async ({ page }) => {
  const plan = await openPlan(page)
  await page.getByRole('button', { name: /标准平开窗/ }).click()
  await plan.hover(330, 0)
  await expect(page.getByText(/点击放置/)).toBeVisible()
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await expect(page.getByText(/点击放置/)).not.toBeVisible()
  await page.keyboard.press('2')
  await plan.click(330, 0)
  await expect(page.getByText('墙体尺寸（cm）')).toBeVisible()
  await expect(page.getByTitle('撤销 (Ctrl+Z)')).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /标准平开窗/ }).click()
  await plan.click(900, 220)
  await expect(page.getByRole('heading', { name: '标准平开窗' })).toBeVisible()
  await expect(page.getByLabel('中心距上端墙角')).toBeVisible()
})

test('门扇优先于墙身，修改铰链与开门方向后禁止穿过门洞画墙', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(95, 0)
  await expect(page.getByRole('heading', { name: '单开平开门' })).toBeVisible()
  const hinge = page.getByRole('button', { name: '右侧铰链' })
  const swing = page.getByRole('button', { name: '外开', exact: true })
  await hinge.click()
  await swing.click()
  await expect(hinge).toHaveAttribute('aria-pressed', 'true')
  await expect(swing).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: '绘制墙体' }).click()
  await plan.click(95, 0)
  await plan.click(95, 160)
  await expect(page.getByText(/穿过门窗/)).toBeVisible()
  await page.keyboard.press('Escape')
  await plan.click(95, 0)
  await expect(hinge).toHaveAttribute('aria-pressed', 'true')
  await expect(swing).toHaveAttribute('aria-pressed', 'true')
})

test('2D 拖墙角默认 0°/45°/90° 正交吸附，按住 Shift 可自由角度调整', async ({ page }) => {
  const plan = await openPlan(page)
  await plan.click(310, 0)
  const length = page.getByLabel('长度 A → B')
  await expect(length).toHaveValue('520')

  // 带轻微纵向偏移拖动左端点，应自动吸附为 0° 水平（长度精确 560 cm，不产生微斜墙）
  await plan.drag(0, 0, -40, 5)
  await expect.poll(async () => Number(await length.inputValue())).toBeCloseTo(560, 0)

  // 撤销后按住 Shift 拖动同一轨迹，解除吸附应允许产生倾斜墙体（长度 > 560 cm）
  await page.keyboard.press('Control+z')
  await expect(length).toHaveValue('520')
  await page.keyboard.down('Shift')
  await plan.drag(0, 0, -40, 8)
  await page.keyboard.up('Shift')
  await expect.poll(async () => Number(await length.inputValue())).toBeGreaterThan(560)
})

test('2D 连续折线画墙可自动闭合识别新房间，开放折线可按 Enter 结束', async ({ page }) => {
  const plan = await openPlan(page)
  await page.getByRole('button', { name: '绘制墙体' }).click()

  // 在南侧空地连续点击四段画出一个闭合新房间，回到起点自动结束折线
  await plan.click(540, 490)
  await plan.click(780, 490)
  await expect(page.getByText(/连续画墙/)).toBeVisible()
  await plan.click(780, 620)
  await plan.click(540, 620)
  await plan.hover(540, 490)
  await expect(page.getByText(/点击闭合空间/)).toBeVisible()
  await plan.click(540, 490)

  await expect(page.getByText(/连续画墙/)).not.toBeVisible()
  await page.getByRole('button', { name: '房间', exact: true }).click()
  await expect(page.getByText('已识别闭合空间 (3)')).toBeVisible()

  // 开放折线按 Enter 结束当前折线
  await plan.click(100, 520)
  await plan.click(260, 520)
  await expect(page.getByText(/连续画墙/)).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByText(/连续画墙/)).not.toBeVisible()
})

test('3D 视图支持点选并编辑墙体和门窗，且切换 2D/3D 保留选中状态', async ({ page }) => {
  await page.getByLabel('墙体剖切模式').selectOption('full')
  const plan = await openPlan(page)
  await plan.click(310, 0)
  await expect(page.getByText('墙体尺寸（cm）')).toBeVisible()

  // 切回 3D 后等待视图与投影刷新，保留墙体选中并显示 3D 端点 A/B
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await expect(page.getByText('墙体尺寸（cm）')).toBeVisible()
  await renderFrame(page)
  const handleA = page.getByText('A', { exact: true })
  const handleB = page.getByText('B', { exact: true })
  await expect(handleA).toBeVisible()
  await expect(handleB).toBeVisible()
  const boxA = await handleA.boundingBox()
  const boxB = await handleB.boundingBox()
  if (!boxA || !boxB) throw new Error('Missing 3D wall handles')
  const ax = boxA.x + boxA.width / 2
  const ay = boxA.y + boxA.height / 2
  const bx = boxB.x + boxB.width / 2
  const by = boxB.y + boxB.height / 2
  expect(Math.abs(by - ay)).toBeGreaterThan(20)

  // 取消选中后，直接在 3D 画布上点击该墙体应重新选中，并支持编辑厚度与拖动 3D 端点 A
  await page.keyboard.press('Escape')
  await expect(page.getByText('未选中对象')).toBeVisible()
  const wallClickX = ax + (bx - ax) * 0.65
  const wallClickY = ay + (by - ay) * 0.65 + 75
  await page.mouse.click(wallClickX, wallClickY)
  await expect(page.getByText('墙体尺寸（cm）')).toBeVisible()
  const thickness = page.getByLabel('厚度', { exact: true })
  await thickness.fill('22')
  await thickness.press('Enter')
  await expect(thickness).toHaveValue('22')
  await renderFrame(page)

  const length = page.getByLabel('长度 A → B')
  await page.mouse.move(ax, ay)
  await page.mouse.down()
  await page.mouse.move(ax - 32, ay - 9, { steps: 3 })
  await page.mouse.up()
  await expect.poll(async () => Number(await length.inputValue())).toBeGreaterThan(525)
  await page.keyboard.press('Control+z')
  await expect(length).toHaveValue('520')

  // 撤销重建场景后直接点击北墙单开门门扇中部，应稳定命中门窗并支持修改宽度与撤销
  const doorClickX = ax + (bx - ax) * 0.165
  const doorClickY = ay + (by - ay) * 0.165 + 125
  await page.mouse.click(doorClickX, doorClickY)
  await expect(page.getByRole('heading', { name: '单开平开门' })).toBeVisible()
  const width = page.getByLabel('宽度', { exact: true })
  await width.fill('100')
  await width.press('Enter')
  await expect(width).toHaveValue('100')
  await page.keyboard.press('Control+z')
  await expect(width).toHaveValue('90')
})
