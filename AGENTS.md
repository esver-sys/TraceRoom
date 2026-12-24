# TraceRoom AI 开发规范

适用于整个仓库。按任务查阅[工程架构](docs/architecture.md)中的模块说明和测试入口。涉及用户操作时，对照[产品设计](docs/design.md)和当前界面确认行为。

## 开始与交付

- 先看 `git status`、相关实现和测试，明确预期行为与验收条件。保留用户的改动，只修改当前任务需要的文件。
- 默认用中文沟通。能从代码判断的细节直接处理，只有影响结果且无法推断的歧义才提问。
- 优先复用现有实现。修复缺陷和新增功能要补回归测试，行为变化要同步对应文档。范围外的问题单独报告。
- 验证失败时先定位并修复。对同一问题尝试两三种思路仍受阻时，说明尝试、原因和下一步。交付时说明改动、验证结果、假设及未验证项。

## 修改代码

- 使用严格 TypeScript。ESM 相对导入写 `.js` 后缀，类型使用 `import type`。在外部输入和文件边界校验数据，保留错误信息。
- 跨包只用 `@traceroom/*` 公共入口。先在 `packages/schema` 定义 Zod 契约，工具入参用 `z.input`。新增语义工具时同步内核、MCP 注册与 Web AI 执行器。
- `schema` 只依赖 Zod。`catalog` 和 `core` 保持平台无关，禁止引入 DOM、Node、Three.js、React 或 WebSocket。`renderer` 不依赖 React 或 MCP。完整依赖图见[架构第 2 节](docs/architecture.md#2-monorepo-包拓扑与依赖约束)。
- 场景变更通过 `TraceRoomEngine` 提交。多个命令用同步 `runBatch()`，不要直接修改返回对象。拖动期间只预览，确认后提交一次。内核命令和视口内部类留在包内。
- 保持已保存场景的素材 ID 稳定。新增素材要登记到 `items/index.ts` 并更新顺序测试，新增主题先扩展 `ThemeIdSchema`。
- 空间计算使用厘米、`quantize()` 和 `EPSILON = 1e-4`。平面与高度 `(x, y, z)` 映射到 Three.js 的 `(x, z, y)`，局部 `+y` 为正面，旋转用 `-degToRad(rotationDeg)`。保留地垫碰撞豁免、壁挂垂向判交和台面物品的宿主联动。
- 白描线使用 `LineSegments2` 和 `LineMaterial`。尺寸变化同步 `resolution`，重建和销毁时调用 `disposeObject3D()`。禁止写实模型、贴图和阴影贴图。
- MCP 的标准输出只传 JSON-RPC，诊断写入标准错误。本地桥接只绑定 `127.0.0.1`，必须校验随机令牌和来源白名单。

## 测试与验收

- 包内 Vitest 放在与 `src/` 同级的 `tests/{unit,integration,property,security}/`，命名为 `*.test.ts(x)`。生产代码不得导入测试、模拟实现或测试框架。工程脚本测试放在根目录 `tests/tools/*.test.ts`。
- 浏览器用例放在根目录 `tests/{e2e,visual}/`，使用 `*.spec.ts`。通过界面操作和可见结果断言，复用 `tests/helpers/studio.ts`。禁止直接改 Store、固定延时或放宽视觉阈值。按[基线复核流程](docs/architecture.md#42-playwright-浏览器回归)在 Windows 上逐张审核变更。
- 先跑相关测试，例如 `pnpm --filter @traceroom/core test` 或 `pnpm test:tools`。首次使用或升级 Playwright 后运行 `pnpm test:browser:install`。
- 交付前执行 `pnpm check:ci`，确认测试、类型、依赖边界、Biome、构建和浏览器回归全部通过。无法完成时明确列出缺项，禁止跳过失败用例或自动改写基线。

## Git 与发布

- 仅在用户要求时提交、推送或合并。每次提交只做一件事，使用中文，例如 `fix: 修复分墙后的门窗归属`。类型使用 `feat`、`fix`、`refactor`、`docs`、`test` 或 `chore`。
- 保持云端检查和生产部署仅面向 `main`，禁止开启分支预览。
- 根 `package.json` 的 `version` 是[唯一产品版本来源](docs/architecture.md#5-产品版本)。只有仓库所有者本人在 `main` 手动运行 [CI and Release](docs/architecture.md#6-手动发布) 并选择升级幅度后，发布任务才可写回版本并部署。普通推送、合并、标签和定时任务均不得触发升版。
- AI 不得代替负责人修改正式版本、触发或重跑发布、创建或推送正式 Git Tag。测试升版和推送时使用隔离的临时仓库。
- 新增私有工作区包时不声明 `version`。修改产品版本的读取方式时运行 `pnpm test:tools`，并检查 Web 页面元数据与 MCP 握手。
