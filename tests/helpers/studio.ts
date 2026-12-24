import { type Page, test as base, expect } from '@playwright/test'

export { expect }

export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.goto('/')
    await expect(page.locator('canvas')).toBeVisible()
    await expect(page.getByText(/左键拖家具/)).toBeVisible()
    await use(page)
    expect(errors, 'Unexpected browser errors').toEqual([])
  },
})

// Wait for React effects and the viewport's next render before reading pixels or casting rays.
export async function renderFrame(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
}

export async function openPlan(page: Page) {
  await page.getByRole('button', { name: '2D 平面' }).click()
  await expect(page.getByText(/拖动墙体、门窗或家具/)).toBeVisible()
  await renderFrame(page)
  const rect = await page.locator('canvas').boundingBox()
  if (!rect) throw new Error('Missing studio canvas')
  // Starter plan is 900 × 440 cm. Switching from its fitted 3D view keeps the 42° vertical FOV span.
  const scale = rect.height / (2 * 900 * 1.48 * Math.tan((21 * Math.PI) / 180))
  const point = (x: number, y: number): [number, number] => [
    rect.x + rect.width / 2 + (x - 450) * scale,
    rect.y + rect.height / 2 + (y - 220) * scale,
  ]
  return {
    click: (x: number, y: number) => page.mouse.click(...point(x, y)),
    dblclick: (x: number, y: number) => page.mouse.dblclick(...point(x, y)),
    hover: (x: number, y: number) => page.mouse.move(...point(x, y)),
    async drag(x: number, y: number, toX: number, toY: number) {
      await page.mouse.move(...point(x, y))
      await page.mouse.down()
      await page.mouse.move(...point(toX, toY), { steps: 3 })
      await page.mouse.up()
    },
  }
}

export async function startWindow(page: Page) {
  await page.getByRole('button', { name: '标准平开窗', exact: true }).click()
  await expect(page.getByText(/靠近高亮墙体/)).toBeVisible()
}

export async function drawPartition(page: Page, plan: Awaited<ReturnType<typeof openPlan>>) {
  await page.getByRole('button', { name: '绘制墙体' }).click()
  await plan.click(220, 0)
  await plan.click(220, 150)
  await expect(page.getByText(/已绘制新墙体/)).toBeVisible()
  await page.keyboard.press('Escape')
}
