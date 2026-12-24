# AGENTS.md — TraceRoom（描间）AI Agent 接手与开发规范

> 任何 AI Coding Agent 或工程师接手本仓库前，请先阅读本文件；产品与工程细节另见 `docs/design.md` 与 `docs/architecture.md`。

---

## 1. 项目定位与源码地图

- **项目定位**：面向 Web 的 3D 白描淡彩风格室内户型与布局设计平台（支持 2D 正交建筑平面 ↔ 3D 透视自由轨道切换），以纯 TS 无头空间内核为底座，支持内置 AI 与外部 MCP 实时共创。
- **文档入口**：
  - 产品与系统设计：`docs/design.md`
  - 工程架构基线：`docs/architecture.md`
- **关键源码入口**：
  - 唯一契约源：`packages/schema/src/index.ts`（Zod Schema + 类型推导）
  - 参数化素材库公共入口 `packages/catalog/src/index.ts`，素材定义与注册见 `src/items/`，主题见 `src/themes/`，查询与尺寸限制见 `src/registry.ts` 和 `src/constraints.ts`（以上均在 catalog 包内）
  - 无头空间内核入口为 `packages/core/src/engine.ts`，内部命令与历史见 `packages/core/src/engine/`。拓扑、墙体和门窗计算分别见同级的 `topology.ts`、`walls.ts`、`openings.ts`。
  - 校验、摘要、导出、数学与场景模板见 `packages/core/src/{validator,digest,svg,math,templates}.ts`。
  - 2D/3D 白描视口入口为 `packages/renderer/src/viewport.ts`，相机、交互与场景图层见 `src/viewport/`。平面拾取、墙体、门窗符号与材质见渲染器包的 `src/{plan-interaction,wall-layer,opening-symbols,materials}.ts`。
  - 外部 MCP 与本地桥接：`packages/mcp/src/{server,bridge,cli}.ts`
  - Web 工作台：`apps/web/src/store/use-studio-store.ts`、`apps/web/src/lib/ai-client.ts`、`apps/web/src/components/`

---

## 2. 强制架构红线（Hard Invariants）

单向依赖 DAG：`schema` ← `catalog` ← `core` ← (`renderer` / `mcp` / `web`)，由 `.dependency-cruiser.cjs` 自动门禁校验：

1. **严禁破坏无头边界**：
   - `packages/schema`：仅依赖 `zod`，禁止引用仓内其他包或渲染/UI 库。
   - `packages/core` 与 `packages/catalog`：100% 平台无关纯 TS，严禁引入 `three`、`react`、`ws`、DOM 或 `node:*` API。
   - `packages/renderer`：纯 Three.js 双相机（2D 正交 + 3D 透视）白描视口引擎，严禁引入 `react` / `react-dom` / `mcp`。
2. **严禁绕过 `TraceRoomEngine` 修改状态**：
   - Web、MCP 和模板通过 `TraceRoomEngine` 提交场景变更。多步操作使用同步 `runBatch()`。禁止直接修改命令返回的家具对象，后续编辑使用 `modifyItem()`。
   - `packages/core/src/engine/` 是包内实现。禁止跨包直接引用或从 `core/src/index.ts` 重新导出内部命令、`CommandResult` 和 `EngineHistory`。
3. **严禁破坏 Schema-First 契约**：
   - 新增字段或工具参数必须先改 `packages/schema/src/index.ts` 的 Zod Schema，工具入参类型使用 `z.input`，严禁在多处手写漂移类型。
4. **MCP 协议与安全红线**：
   - `packages/mcp/src/cli.ts` 的 `stdout` 专供 MCP `stdio` JSON-RPC 帧传输，严禁 `console.log()`，诊断日志一律走 `console.error()`。
   - `LocalCanvasBridge` 必须仅绑定 `127.0.0.1` 并强制校验随机 `token` 与 `Origin` 白名单，不得放宽至 `0.0.0.0` 或移除鉴权。
5. **严禁引入写实重资产**：
   - 坚持“白描 + 简单淡彩”原则，禁止引入 `.glb` / `.obj` 模型、写实贴图或开启 `ShadowMap`。

---

## 3. 核心数学与渲染不变量（禁止破坏）

- **统一单位与容差**：内部统一使用厘米（`cm`），坐标经 `quantize()` 量化，浮点比较使用 `EPSILON = 1e-4`。
- **2D ↔ 3D 映射**：平面 `(x, y)` 对应 Three.js 世界 `(X = x, Y = z, Z = y)`；局部 `+y` 为物品**正面（面向室内）**，`-y` 为背面（靠墙面）。
- **旋转一致公式**：
  - 2D 平面：`localToWorld2D` 按 `x' = x*cos - y*sin, y' = x*sin + y*cos`；
  - Three.js：必须设置 `group.rotation.y = -degToRad(rotationDeg)`，保持 1:1 严格对齐。
- **8 类附着与垂直豁免**：`floor_mat` 永不报碰撞；`wall_mounted` 按 `[z, z+height]` 垂向判交；`surface` 绑定宿主物品并随宿主平移、旋转与级联删除。
- **跨平台白描线宽与显存释放**：
  - 严禁依赖原生 `THREE.Line` 的 `linewidth > 1`（Windows/ANGLE 下被锁死为 1px），所有白描线条必须走 `LineSegments2` + `LineMaterial` 并在 Resize 时同步 `resolution`。
  - 重建场景或销毁视口必须调用 `disposeObject3D()` 显式释放几何体与材质。

---

## 4. 高频扩展标准流程（SOP）

- **新增参数化素材**（以下路径相对 `packages/catalog/`）
  1. 在 `src/items/<分类>/<素材 ID>.ts` 新建一个 `CatalogItemDef`。路径将下划线换成短横线，例如 `kitchen_bath` 下的 `kitchen_base` 对应 `src/items/kitchen-bath/kitchen-base.ts`。已发布的 ID 用于保存和加载场景，保持稳定。
  2. 填写默认尺寸、约束、配色、附着方式、净空与 AI 提示。用纯函数 `buildParts` 生成部件，每个部件的尺寸须为有限正数，颜色槽须有默认值。跨素材复用的几何逻辑放在 `src/geometry/`。
  3. 在 `src/items/index.ts` 显式导入并按展示顺序加入 `CATALOG_ITEMS`，同步更新 `tests/unit/registry.test.ts` 的顺序预期。保留包入口 `src/index.ts` 仅作公共导出，其他包通过 `@traceroom/catalog` 访问。
  4. 运行 `pnpm --filter @traceroom/catalog test`。现有用例自动检查文件注册、默认值、边界与随机尺寸。涉及特有的几何规则时补充相应断言。
- **新增主题**。先更新 `packages/schema` 的 `ThemeIdSchema`，再向 `packages/catalog/src/themes/` 添加主题文件，并在该目录的 `index.ts` 按契约顺序登记。
- **新增内核命令**（以下路径相对 `packages/core/`）
  1. 在 schema 包定义输入契约。按职责在 `src/engine/` 的 `floorplan.ts`、`openings.ts`、`items.ts` 或 `document.ts` 实现命令。复用 `src/walls.ts`、`src/openings.ts` 等模块的预览与约束逻辑。
  2. 只修改草稿。需要提交时返回 `{ next, label, value }`，无需提交时仅返回 `{ value }`。通过 `src/engine.ts` 公开方法调用 `this.apply(...)`。命令模块不操作历史栈、版本号或订阅者。
  3. 在 `tests/integration/` 通过公开 API 验证命令结果、拒绝路径、撤销重做与通知。修改事务规则时还要检查嵌套批次、失败回滚及日光设置的特殊行为，详见 `docs/architecture.md` 第 3.1 节。运行 `pnpm --filter @traceroom/core test`。
- **修改视口**（以下路径相对 `packages/renderer/`）
  1. Web 通过 `@traceroom/renderer` 使用 `TraceRoomViewport` 和公开类型。`src/viewport.ts` 负责公开方法、渲染循环与生命周期。内部类放在 `src/viewport/`，不从包入口导出。
  2. 调整相机与标注投影时检查 `camera.ts`、`labels.ts`。指针分发在 `pointer.ts`，画墙和墙体、门窗编辑在 `plan-editor.ts`。预览只修改渲染状态，确认后通过回调交由工作台调用内核。
  3. `scene.ts` 组合图层并联动剖切。临时高亮和预览放在 `overlay.ts`。新增图层要接入宽线分辨率更新和资源释放，详见 `docs/architecture.md` 第 3.3 节。
  4. 运行 `pnpm --filter @traceroom/renderer test`。交互回归通过 `tests/integration/viewport.test.ts` 调用公开接口并派发指针事件。涉及工作台交互或显示效果时，在仓库根目录补充 Playwright 用例并运行 `pnpm test:browser`。
- **新增 AI / MCP 语义工具**。先按上述流程实现 schema 契约与内核命令，再到 `packages/mcp/src/server.ts` 注册工具并补协议测试，最后同步 `apps/web/src/lib/ai-client.ts` 中的工具声明与执行器。
- **新增空间校验规则**：先在 `packages/schema` 扩展 `ValidationCodeSchema`，再在 `packages/core/src/validator.ts` 实现并附带可读 `message` 与可执行 `suggestion`，最后在 `packages/core/tests/integration/validator.test.ts` 补齐正反例测试。

---

## 5. 测试目录与编写规范

新增功能或修复缺陷时，在所属包的 `tests/` 下补充回归用例。测试与 `src/` 同级，按测试类型分组，再按模块命名，使用 `*.test.ts` 或 `*.test.tsx`。例如工作台状态测试放在 `apps/web/tests/integration/store/use-studio-store.test.ts`。

| 包内目录 | 适用场景 | 全仓分类命令 |
| --- | --- | --- |
| `tests/unit/` | 单个函数或模块，如墙角几何、拾取投影 | `pnpm test:unit` |
| `tests/integration/` | 多模块协作，如引擎编辑、工作台联动、MCP 工具调用 | `pnpm test:integration` |
| `tests/property/` | fast-check 随机输入验证不变量，如撤销与重做 | `pnpm test:property` |
| `tests/security/` | 鉴权、来源校验等安全边界 | `pnpm test:security` |

- **依赖方向**。包内测试通过相对路径引用本包源码，跨包只使用公开入口。生产代码禁止引用测试、测试数据、模拟实现和测试框架。复用数据、辅助函数和模拟实现按需放入本包 `tests/fixtures/`、`tests/helpers/`、`tests/mocks/`。
- **新包接入**。首次添加测试时，参考 `packages/core` 声明 Vitest 开发依赖与 `test` 脚本，复用根 `vitest.config.ts`。将 `tests/` 纳入严格类型检查与 Biome，库的 `tsconfig.build.json` 只编译 `src/`。禁止用空测试或 `--passWithNoTests` 掩盖漏跑。
- **本地调试**。用 `pnpm --filter @traceroom/core test` 运行单包，`pnpm test:watch` 监听变更，`pnpm test:coverage` 生成全仓源码覆盖率报告 `coverage/index.html`。分类运行不能替代交付前的全量检查。

### 浏览器测试（仓库根目录）

- 端到端用例放在 `tests/e2e/**/*.spec.ts`，画布视觉用例放在 `tests/visual/**/*.spec.ts`。共享操作和浏览器错误检查见 `tests/helpers/studio.ts`。包内 Vitest 继续使用 `*.test.ts(x)`。
- 通过页面操作、可访问名称和导出文件验证结果。禁止直接调用 Store 或内核改变场景。示范户型的厘米坐标统一通过 `openPlan()` 映射，只适用于初始取景。等待可见状态或渲染帧，避免固定延时。
- 首次使用或升级 Playwright 后执行 `pnpm test:browser:install`。用 `pnpm test:e2e` 和 `pnpm test:visual` 分别排查，`pnpm test:report` 查看最近的 HTML 报告。
- 视觉差异先检查期望图、实际图和差异图。仅在确认预期画面变化后，在 Windows 上执行 `pnpm test:visual:update`，逐张复核 `tests/visual/baselines/` 的 PNG，随对应改动纳入版本控制。禁止在 CI 中更新基线或通过放宽阈值掩盖回归。详细流程见 `docs/architecture.md` 第 4.2 节。

---

## 6. 代码约定与交付前必跑门禁

- **编译与导入规范**：全仓启用 `strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`verbatimModuleSyntax`；ESM 相对导入统一带 `.js` 后缀，纯类型导入统一用 `import type`。
- **交付前执行 `pnpm check:ci`**。它先运行 `pnpm check` 的以下五步，再运行 `pnpm test:browser`。全部必须以退出码 `0` 通过。可用 `pnpm check:tests` 单独检查测试位置、命名和包脚本。
- **仅主分支自动运行**。GitHub Actions 和 Vercel 只在 `main` 收到推送时自动运行。功能分支与 PR 不触发云端 CI 或预览部署。

```bash
pnpm test         # 测试目录检查和各包全量测试
pnpm typecheck    # 源码、测试、工程脚本与 Vitest、Playwright 配置的严格类型检查
pnpm check:arch   # 测试目录、生产代码与测试隔离、架构分层检查
pnpm lint         # Biome 静态分析与代码格式校验
pnpm build        # 全仓编译与 Web 生产构建
```

---

## 7. 后续迭代衔接优先级（v0.1 之后）

1. **2D 画布精编**：拖拽角点变形墙体、点击墙面滑动门窗与切换开门方向。
2. **多方案分支（Variants）**：共享户型底座派生多套装修分支，支持按 `roomId` 局部合并。
3. **AI 协作增强**：画布套索圈选局部发给 AI、逐件落笔动效与手绘抖动笔触（Sketchy Mode）。
4. **扩展视觉回归**。新增户型、主题或剖切模式时，按需扩展 Playwright 画布基线。
