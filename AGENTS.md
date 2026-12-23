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
  - 参数化白描家具与主题：`packages/catalog/src/index.ts`
  - 无头空间内核：`packages/core/src/{engine,topology,validator,digest,svg,math,templates}.ts`
  - 2D/3D 白描渲染器：`packages/renderer/src/{viewport,materials}.ts`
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
   - 一切画布与场景变更必须经由 `TraceRoomEngine` 命令方法（多步操作用 `runBatch()`）提交，确保 `revision` 递增、Undo/Redo 撤销栈、台面宿主联动与 MCP WebSocket 同步一致。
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

- **新增参数化家具**：仅在 `packages/catalog/src/index.ts` 的 `CATALOG_ITEMS` 新增 `CatalogItemDef`（含弹性 `constraints`、`clearance`、`aiHint` 与相对尺寸纯函数 `buildParts`），渲染器、Web 面板与 MCP 会自动生效。
- **新增 AI / MCP 语义工具**：按顺序同步 ① `packages/schema`（Zod Input Schema）→ ② `packages/core/src/engine.ts`（原子方法）→ ③ `packages/mcp/src/server.ts`（注册工具并补单测）→ ④ `apps/web/src/lib/ai-client.ts`（内置 AI 声明与执行器）。
- **新增空间校验规则**：先在 `packages/schema` 扩展 `ValidationCodeSchema`，再在 `packages/core/src/validator.ts` 实现并附带可读 `message` 与可执行 `suggestion`，最后在 `packages/core/src/core.test.ts` 补齐正反例测试。

---

## 5. 代码约定与交付前必跑门禁

- **编译与导入规范**：全仓启用 `strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`verbatimModuleSyntax`；ESM 相对导入统一带 `.js` 后缀，纯类型导入统一用 `import type`。
- **交付前必须全部以退出码 `0` 通过**：

```bash
pnpm typecheck    # 全仓严格 TypeScript 类型检查
pnpm test         # 核心单测 + fast-check 属性测试 + MCP 协议与桥接安全测试
pnpm check:arch   # dependency-cruiser 架构分层边界检查
pnpm lint         # Biome 静态分析与代码格式校验
pnpm build        # 全仓编译与 Web 生产构建
```

---

## 6. 后续迭代衔接优先级（v0.1 之后）

1. **2D 画布精编**：拖拽角点变形墙体、点击墙面滑动门窗与切换开门方向。
2. **多方案分支（Variants）**：共享户型底座派生多套装修分支，支持按 `roomId` 局部合并。
3. **AI 协作增强**：画布套索圈选局部发给 AI、逐件落笔动效与手绘抖动笔触（Sketchy Mode）。
4. **视觉回归测试**：引入 Playwright 校验标准户型 2D/2.5D 截图不退化。
