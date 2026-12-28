import { deflateSync } from 'node:zlib'
import { expect, openPlan, test } from '../helpers/studio.js'

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const byte of bytes) {
    c ^= byte
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function createSampleFloorplanPng(width = 160, height = 120): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB
  const stride = 1 + width * 3
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0
    for (let x = 0; x < width; x++) {
      const border = x < 4 || x >= width - 4 || y < 4 || y >= height - 4
      const val = border ? 40 : 244
      const off = y * stride + 1 + x * 3
      raw[off] = val
      raw[off + 1] = val
      raw[off + 2] = val
    }
  }
  const idat = deflateSync(raw)
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

test('支持上传 2D 户型底图、两点标定比例尺、锁定描图及本地 IndexedDB 持久化', async ({ page }) => {
  const plan = await openPlan(page)

  // 打开底图面板并上传一张合法 PNG 户型底图
  await page.getByRole('button', { name: '底图', exact: true }).click()
  const panel = page.getByRole('region', { name: '户型底图描图控制' })
  await expect(panel).toBeVisible()

  await panel.getByLabel('上传户型底图文件').setInputFiles({
    name: 'sample-floorplan.png',
    mimeType: 'image/png',
    buffer: createSampleFloorplanPng(160, 120),
  })
  await expect(panel.getByText('160×120px')).toBeVisible()
  await expect(page.getByRole('button', { name: '底图 · 已载入' })).toBeVisible()

  // 两点标定比例尺：点击两点并输入 400 cm
  await panel.getByRole('button', { name: '两点标定比例' }).click()
  await expect(page.getByText(/标定底图比例尺/)).toBeVisible()
  await plan.click(100, 100)
  await plan.click(300, 100)

  const realLen = page.getByLabel('底图标定实测长度')
  await expect(realLen).toBeVisible()
  await realLen.fill('400')
  const unit = page.getByLabel('长度单位')
  await unit.selectOption('mm')
  await expect(realLen).toHaveValue('4000')
  await unit.selectOption('m')
  await expect(realLen).toHaveValue('4')
  await realLen.fill('4.125')
  await unit.selectOption('cm')
  await expect(realLen).toHaveValue('412.5')
  await unit.selectOption('mm')
  await expect(realLen).toHaveValue('4125')
  await page.getByRole('button', { name: '应用比例' }).click()
  await expect(page.getByText(/已完成底图比例尺标定（实测 4125 mm）/)).toBeVisible()

  // 标定后自动锁定，且透明度与旋转控件正常响应
  await expect(panel.getByRole('button', { name: '已锁定底图' })).toBeVisible()
  await expect(panel.getByRole('button', { name: '拖动定位' })).toBeDisabled()

  const opacitySlider = panel.getByLabel('底图透明度')
  await opacitySlider.fill('60')
  await expect(panel.getByText('60%')).toBeVisible()

  // 锁定状态下直接在底图上画墙不受干扰
  await page.getByRole('button', { name: '绘制墙体' }).click()
  await plan.click(150, 200)
  await plan.click(350, 200)
  await expect(page.getByText('已绘制新墙体并自动更新闭合空间')).toBeVisible()
  await page.keyboard.press('Escape')

  // 保存方案并刷新页面重新打开，确认底图从本地 IndexedDB 自动恢复
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText(/已保存.*IndexedDB/)).toBeVisible()

  await page.reload()
  await expect(page.locator('canvas')).toBeVisible()
  await page.getByRole('button', { name: '项目' }).click()
  await page.getByRole('button', { name: '45㎡ 素纸一居室示范', exact: true }).click()
  await expect(page.getByRole('button', { name: '底图 · 已载入' })).toBeVisible()

  // 清除底图
  await page.getByRole('button', { name: '底图 · 已载入' }).click()
  await page.getByRole('button', { name: '清除' }).click()
  await expect(page.getByText('已清除当前项目的本地户型底图')).toBeVisible()
  await expect(page.getByRole('button', { name: '底图', exact: true })).toBeVisible()
})
