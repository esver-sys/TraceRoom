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

test('3D 视图可直接拖动墙高、窗户高度/窗台与壁挂件离地高度', async ({ page }) => {
  await page.getByLabel('墙体剖切模式').selectOption('full')
  const plan = await openPlan(page)

  // 1. 3D 拖动北墙顶部「墙高」手柄调高墙体并撤销恢复
  await plan.click(310, 0)
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await renderFrame(page)
  const wallHeightHandle = page.getByLabel('调整墙体高度')
  await expect(wallHeightHandle).toBeVisible()
  const whBox = await wallHeightHandle.boundingBox()
  if (!whBox) throw new Error('Missing 3D wall height handle')
  const whX = whBox.x + whBox.width / 2
  const whY = whBox.y + whBox.height / 2
  await page.mouse.move(whX, whY)
  await page.mouse.down()
  await page.mouse.move(whX, whY - 36, { steps: 4 })
  await page.mouse.up()
  const wallHeightInput = page.getByLabel('高度', { exact: true })
  await expect.poll(async () => Number(await wallHeightInput.inputValue())).toBeGreaterThan(290)
  await page.keyboard.press('Control+z')
  await expect(wallHeightInput).toHaveValue('280')

  // 2. 3D 拖动卧室南窗顶部手柄调高度，以及上下拖窗体调窗台高度
  await page.keyboard.press('2')
  await expect(page.getByText(/拖动墙体、门窗或家具/)).toBeVisible()
  await renderFrame(page)
  await plan.click(710, 440)
  await expect(page.getByRole('heading', { name: '标准平开窗' })).toBeVisible()
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await renderFrame(page)
  const openHeightHandle = page.getByLabel('调整门窗高度')
  await expect(openHeightHandle).toBeVisible()
  const ohBox = await openHeightHandle.boundingBox()
  if (!ohBox) throw new Error('Missing 3D opening height handle')
  const ohX = ohBox.x + ohBox.width / 2
  const ohY = ohBox.y + ohBox.height / 2
  await page.mouse.move(ohX, ohY)
  await page.mouse.down()
  await page.mouse.move(ohX, ohY - 26, { steps: 4 })
  await page.mouse.up()
  const openHeightInput = page.getByLabel('高度', { exact: true })
  await expect.poll(async () => Number(await openHeightInput.inputValue())).toBeGreaterThan(150)
  await page.keyboard.press('Control+z')
  await expect(openHeightInput).toHaveValue('145')
  await renderFrame(page)

  // 向下拖动窗户本体降低窗台高度（ohY + 60 落在窗体玻璃中部）
  await page.mouse.move(ohX, ohY + 60)
  await page.mouse.down()
  await page.mouse.move(ohX, ohY + 95, { steps: 4 })
  await page.mouse.up()
  const sillInput = page.getByLabel('窗台高度', { exact: true })
  await expect.poll(async () => Number(await sillInput.inputValue())).toBeLessThan(85)
  await page.keyboard.press('Control+z')
  await expect(sillInput).toHaveValue('90')

  // 3. 3D 拖动装饰挂画顶部「离地」手柄调整安装高度 Z
  await page.keyboard.press('2')
  await expect(page.getByText(/拖动墙体、门窗或家具/)).toBeVisible()
  await renderFrame(page)
  await plan.click(12, 265)
  await expect(page.getByLabel('家具名称')).toHaveValue('装饰挂画')
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await renderFrame(page)
  const itemElevHandle = page.getByLabel('调整离地高度')
  await expect(itemElevHandle).toBeVisible()
  const ieBox = await itemElevHandle.boundingBox()
  if (!ieBox) throw new Error('Missing 3D item elevation handle')
  const ieX = ieBox.x + ieBox.width / 2
  const ieY = ieBox.y + ieBox.height / 2
  await page.mouse.move(ieX, ieY)
  await page.mouse.down()
  await page.mouse.move(ieX, ieY - 28, { steps: 4 })
  await page.mouse.up()
  const zInput = page.getByLabel('离地 Z', { exact: true })
  await expect.poll(async () => Number(await zInput.inputValue())).toBeGreaterThan(150)
  await page.keyboard.press('Control+z')
  await expect(zInput).toHaveValue('135')
})

test('共线墙体支持分开与整条切换选择，并可整体平移与 3D 统一调高', async ({ page }) => {
  await page.getByLabel('墙体剖切模式').selectOption('full')
  const plan = await openPlan(page)

  // 1. 单击北墙左段默认仅选单段，属性面板显示单段与整条共线墙切换按钮
  await plan.click(310, 0)
  const singleBtn = page.getByRole('button', { name: '仅当前段' })
  const chainBtn = page.getByRole('button', { name: '整条共线墙 (2 段)' })
  const length = page.getByLabel('长度 A → B')
  await expect(singleBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(chainBtn).toHaveAttribute('aria-pressed', 'false')
  await expect(length).toHaveValue('520')

  // 2. 切换为整条共线墙，长度合并为 900 cm，2D 拖动任一段整条同步平移并可一次撤销
  await chainBtn.click()
  await expect(chainBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(length).toHaveValue('900')
  await expect(page.getByText(/2 段 ·\s*900 cm/)).toBeVisible()

  await plan.drag(310, 0, 310, -30)
  await expect(length).toHaveValue('900')
  await expect(page.getByText(/起居客厅 · 24\.\d㎡/)).toBeVisible()
  await expect(page.getByText(/静谧主卧 · 17\.\d㎡/)).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(page.getByText(/起居客厅 · 22\.9㎡/)).toBeVisible()
  await expect(page.getByText(/静谧主卧 · 16\.7㎡/)).toBeVisible()

  // 3. 切到 3D 视图保留整条共线墙选中，向上拖动共享「墙高」手柄统一调高两段并一次撤销
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await renderFrame(page)
  const wallHeightHandle = page.getByLabel('调整墙体高度')
  await expect(wallHeightHandle).toBeVisible()
  const whBox = await wallHeightHandle.boundingBox()
  if (!whBox) throw new Error('Missing shared 3D wall height handle')
  const whX = whBox.x + whBox.width / 2
  const whY = whBox.y + whBox.height / 2
  await page.mouse.move(whX, whY)
  await page.mouse.down()
  await page.mouse.move(whX, whY - 36, { steps: 4 })
  await page.mouse.up()
  const heightInput = page.getByLabel('高度', { exact: true })
  await expect.poll(async () => Number(await heightInput.inputValue())).toBeGreaterThan(290)
  const raisedHeight = await heightInput.inputValue()

  // 回到 2D 单独检查北墙右段，确认两段共线墙均被一起调高，撤销一次全部复原
  await page.keyboard.press('2')
  await expect(page.getByText(/拖动墙体、门窗或家具/)).toBeVisible()
  await renderFrame(page)
  await plan.click(710, 0)
  await expect(length).toHaveValue('380')
  await expect(heightInput).toHaveValue(raisedHeight)
  await page.keyboard.press('Control+z')
  await expect(heightInput).toHaveValue('280')

  // 4. 在 2D 双击选中整条共线墙，再用 Shift+点击取消右段回到单段
  await plan.dblclick(310, 0)
  await expect(chainBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(length).toHaveValue('900')
  await page.keyboard.down('Shift')
  await plan.click(710, 0)
  await page.keyboard.up('Shift')
  await expect(singleBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(length).toHaveValue('520')
})

test('门窗支持 2D 与 3D 可视化拉宽及 3D 窗户底边调高，支持取消与撤销', async ({ page }) => {
  await page.getByLabel('墙体剖切模式').selectOption('full')
  const plan = await openPlan(page)

  // 1. 2D 选中北墙单开平开门，拖动终点侧手柄可按 Esc 取消，确认后拉宽并一次撤销
  await plan.click(95, 0)
  await expect(page.getByRole('heading', { name: '单开平开门' })).toBeVisible()
  const widthInput = page.getByLabel('宽度', { exact: true })
  await expect(widthInput).toHaveValue('90')

  const endHandle = page.getByLabel('调整门窗宽度（终点侧）')
  await expect(endHandle).toBeVisible()
  const endBox = await endHandle.boundingBox()
  if (!endBox) throw new Error('Missing 2D door width handle')
  const ex = endBox.x + endBox.width / 2
  const ey = endBox.y + endBox.height / 2

  await page.mouse.move(ex, ey)
  await page.mouse.down()
  await page.mouse.move(ex + 22, ey, { steps: 3 })
  await expect(page.getByText(/宽 \d+ cm/)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(widthInput).toHaveValue('90')
  await expect(page.getByTitle('撤销 (Ctrl+Z)')).toBeDisabled()

  await page.mouse.move(ex, ey)
  await page.mouse.down()
  await page.mouse.move(ex + 22, ey, { steps: 3 })
  await page.mouse.up()
  await expect.poll(async () => Number(await widthInput.inputValue())).toBeGreaterThan(100)
  await page.keyboard.press('Control+z')
  await expect(widthInput).toHaveValue('90')

  // 2. 选中卧室南窗切到 3D，拖动左侧/起点侧手柄调宽并撤销，再向下拖窗底手柄保持窗顶平齐拉高
  await plan.click(710, 440)
  await expect(page.getByRole('heading', { name: '标准平开窗' })).toBeVisible()
  await expect(widthInput).toHaveValue('170')
  await page.keyboard.press('3')
  await expect(page.getByText(/左键拖家具/)).toBeVisible()
  await renderFrame(page)

  const winWidthHandle = page.getByLabel('调整门窗宽度（终点侧）')
  await expect(winWidthHandle).toBeVisible()
  const wBox = await winWidthHandle.boundingBox()
  if (!wBox) throw new Error('Missing 3D window width handle')
  const wx = wBox.x + wBox.width / 2
  const wy = wBox.y + wBox.height / 2
  await page.mouse.move(wx, wy)
  await page.mouse.down()
  await page.mouse.move(wx - 28, wy - 12, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Number(await widthInput.inputValue())).not.toBe(170)
  await page.keyboard.press('Control+z')
  await expect(widthInput).toHaveValue('170')
  await renderFrame(page)

  const bottomHandle = page.getByLabel('调整窗户底边高度')
  await expect(bottomHandle).toBeVisible()
  const bBox = await bottomHandle.boundingBox()
  if (!bBox) throw new Error('Missing 3D window bottom handle')
  const bx = bBox.x + bBox.width / 2
  const by = bBox.y + bBox.height / 2
  await page.mouse.move(bx, by)
  await page.mouse.down()
  await page.mouse.move(bx, by + 28, { steps: 4 })
  await page.mouse.up()

  const heightInput = page.getByLabel('高度', { exact: true })
  const sillInput = page.getByLabel('窗台高度', { exact: true })
  await expect.poll(async () => Number(await heightInput.inputValue())).toBeGreaterThan(155)
  await expect.poll(async () => Number(await sillInput.inputValue())).toBeLessThan(80)
  expect(Number(await heightInput.inputValue()) + Number(await sillInput.inputValue())).toBe(235)
  await page.keyboard.press('Control+z')
  await expect(heightInput).toHaveValue('145')
  await expect(sillInput).toHaveValue('90')
})

test('支持绘制虚拟分区线、放置外挑飘窗调深与切换新增起稿模板', async ({ page }) => {
  const plan = await openPlan(page)

  // 1. 绘制虚拟分区线将起居客厅拆成两个开放功能区，并可在属性栏切回实体墙
  await page.getByRole('button', { name: '绘制墙体' }).click()
  await page.getByRole('button', { name: '虚拟分区线' }).click()
  await plan.click(0, 180)
  await plan.click(520, 180)
  await expect(page.getByText('已绘制虚拟分区线并自动更新开放功能区')).toBeVisible()

  await page.keyboard.press('Escape')
  await plan.click(260, 180)
  await expect(page.getByRole('heading', { name: /虚拟分区线/ })).toBeVisible()
  const solidBtn = page.getByRole('button', { name: '实体墙', exact: true })
  await solidBtn.click()
  await expect(page.getByRole('heading', { name: /墙体 w/ })).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('heading', { name: /虚拟分区线/ })).toBeVisible()

  // 2. 在北墙空段放置外挑飘窗并修改外挑深度
  await page.getByRole('button', { name: /外挑飘窗/ }).click()
  await plan.click(340, 0)
  await expect(page.getByRole('heading', { name: '外挑飘窗' })).toBeVisible()
  const bayDepth = page.getByLabel('外挑深度')
  await expect(bayDepth).toHaveValue('55')
  await bayDepth.fill('70')
  await bayDepth.press('Enter')
  await expect(bayDepth).toHaveValue('70')

  // 3. 在家具库筛选结构分类并在项目面板载入 L 型开放客餐厅模板
  await page.getByRole('button', { name: '结构', exact: true }).click()
  await expect(page.getByRole('button', { name: /承重柱/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /管道井/ })).toBeVisible()

  await page.getByRole('button', { name: '项目' }).click()
  await page.getByRole('button', { name: /62㎡ L 型客餐厅/ }).click()
  await expect(page.getByText(/L 型客餐厅 · \d+\.\d+㎡/)).toBeVisible()
  await expect(page.getByText(/开放书房角 · \d+\.\d+㎡/)).toBeVisible()
})
