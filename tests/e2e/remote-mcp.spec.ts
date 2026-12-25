import { expect, test } from '../helpers/studio.js'

test('第三方通过网页配置读写远程画布，断开后令牌失效', async ({ page, request, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const tab = page.getByRole('button', { name: 'MCP 桥接' })
  await tab.click()
  const panel = page.getByRole('region', { name: '远程 MCP' })
  await expect(panel).toContainText('临时上传至云端')
  await panel.getByRole('button', { name: '创建临时配对' }).click()
  await expect(panel.getByText('复制远程 MCP 配置')).toBeVisible()
  await panel.getByRole('button', { name: '复制远程 MCP 配置' }).click()
  await expect(panel.getByText('已复制配置')).toBeVisible()
  const config = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())).mcpServers
    .traceroom
  expect(config.url).toBe(new URL('/api/mcp', page.url()).href)
  expect(config.headers.Authorization).toMatch(/^Bearer [a-f0-9]{64}$/)
  await panel.getByLabel('客户端配置').selectOption('toml')
  await panel.getByRole('button', { name: '查看完整配置' }).click()
  await expect(panel.locator('pre')).toContainText('[mcp_servers.traceroom]')
  await expect(panel.locator('pre')).toContainText(config.headers.Authorization)

  const call = (name: string, args = {}) =>
    request.post(config.url, {
      headers: { ...config.headers, Accept: 'application/json, text/event-stream' },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    })
  await page.getByRole('button', { name: '属性参数' }).click()
  const theme = page.getByLabel('纸张白描主题')
  await theme.selectOption('blueprint')
  await expect
    .poll(async () => {
      const response = await call('get_scene_digest')
      const payload = await response.json()
      return JSON.parse(payload.result.content[0].text).theme
    })
    .toBe('blueprint')
  expect((await call('apply_theme', { theme: 'pure_ink' })).status()).toBe(200)
  await expect(theme).toHaveValue('pure_ink')
  await tab.click()
  await panel.getByRole('button', { name: '结束配对并删除云端副本' }).click()
  await expect(panel.getByText('创建临时配对')).toBeVisible()
  expect((await call('get_scene_digest')).status()).toBe(401)
  await expect(theme).toHaveValue('pure_ink')
})
