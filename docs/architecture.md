# TraceRoom（描间）工程架构文档

> **文档状态**：v0.1（MVP 工程基线）  
> **配套文档**：[产品与系统设计文档](./design.md)

---

## 1. 工程架构目标

1. **严格单向分层（DAG）**：空间逻辑、参数化家具、2.5D 白描渲染、外部 MCP 与 Web UI 彻底解耦，并通过 `dependency-cruiser` 在 CI 层面硬拦截越界依赖。
2. **契约先行（Schema-First）**：`packages/schema` 以 `Zod` 定义全局唯一事实源，同步生成静态 TypeScript 类型、导入文件校验器、内置 AI Tool 参数约束以及 MCP Input Schema。
3. **无头内核同构运行**：`packages/core` 与 `packages/catalog` 零 Three.js、零 DOM、零 Node 专属 API 依赖，可在浏览器主线程、Web Worker、Node.js MCP Server 与 Vitest 测试环境中完全一致地运行。
4. **高性能白描渲染与显存安全**：`packages/renderer` 以原生 Three.js 封装独立受控视口，采用双相机架构（2D 正交建筑平面 + 3D 透视自由环绕轨道），使用 `LineSegments2` 克服 Windows/ANGLE 原生 `1px` 线宽限制，并严格管理 GPU 资源释放。

---

## 2. Monorepo 包拓扑与依赖约束

```mermaid
flowchart TD
    S["@traceroom/schema (Zod Contracts)"]
    CAT["@traceroom/catalog (Parametric Furniture)"]
    CORE["@traceroom/core (Headless Spatial Kernel)"]
    REN["@traceroom/renderer (Three.js 2.5D Line-Art)"]
    MCP["@traceroom/mcp (MCP Server + Local Bridge)"]
    WEB["@traceroom/web (Vite + React 19 Workbench)"]

    CAT --> S
    CORE --> S
    CORE --> CAT
    REN --> S
    REN --> CAT
    REN --> CORE
    MCP --> S
    MCP --> CAT
    MCP --> CORE
    WEB --> S
    WEB --> CAT
    WEB --> CORE
    WEB --> REN
```

### 强制依赖规则（由 `.dependency-cruiser.cjs` 守护）
- `packages/schema`：仅允许依赖 `zod`，严禁引用任何同仓包或渲染/UI 库。
- `packages/core`：仅依赖 `schema`、`catalog` 与纯数学计算库，**禁止引用 `three` / `react` / `ws` / DOM**。
- `packages/catalog`：仅依赖 `schema`，输出声明式尺寸约束、参数化零件配方与净空区定义。
- `packages/renderer`：纯 Three.js 渲染与交互封装，**禁止依赖 `react` / `react-dom` / `mcp`**。
- `packages/mcp`：基于 `@modelcontextprotocol/sdk` 与本地 WebSocket Bridge，直接驱动 `@traceroom/core`。
- `apps/web`：Vite + React 19 + Tailwind CSS v4 + Zustand + Dexie.js 工作台。

---

## 3. 核心模块架构说明

### 3.1 无头空间内核（`@traceroom/core`）
- **数学与容差基元（`math.ts`）**：统一使用 `cm` 作为内部物理单位，引入 `EPSILON = 1e-4` 容差与坐标量化函数 `quantize()`，杜绝浮点误差导致的半边不闭合。
- **半边拓扑引擎（`topology.ts`）**：
  - 维护 `Corner → Wall → HalfEdge` 平面图。
  - 采用最小内角右转（Minimal Cycle）平面图找环算法，自动识别所有闭合房间多边形并剔除最外围负面积外边界。
  - 计算每面内墙的朝向、净长，并结合门窗洞口与靠墙家具自动派生**可用空白墙段（Free Wall Segments）**。
- **命令总线与事务栈（`commands.ts` / `engine.ts`）**：
  - 一切修改经由 `TraceRoomEngine` 暴露的语义命令执行，支持原子快照 Undo / Redo 以及 `runBatch()` 复合事务（AI 一轮多步操作折叠为单个撤回点）。
  - 所有文档变更发出版本递增值 `revision` 与事件通知，供渲染层和 MCP Bridge 订阅。
- **确定性空间校验器（`validator.ts`）**：
  - `ERR_OVERLAP`：3D 包围盒冲突检查（自动豁免 `floor_mat` 地面层，及 `zMin/zMax` 垂直不交叠的 `wall_mounted` / `surface`）。
  - `ERR_OUT_OF_BOUNDS`：物品外廓 4 个角点必须在对应房间闭合多边形内。
  - `ERR_DOOR_BLOCKED`：平开门 `90°` 扫掠扇形近似包络与室内家具的干涉检查。
  - `WARN_WINDOW_BLOCKED`：高度超过窗台的家具遮挡窗户沿墙投影区间检查。
  - `WARN_PASSAGE_NARROW`：基于房间 `10cm` 2D 占据栅格与距离变换/连通性检查，识别狭小阻塞通道（默认 `< 60cm`）。
- **语义摘要与 BOM（`digest.ts`）**：
  - 编译低 Token、信息完备的 `SceneDigest`（房间尺寸、可用墙段、物品真实长宽高、当前体检问题）。
  - 精确核算房间地面净面积、扣除门窗洞口后的墙面净面积及家具采购清单（BOM）。
- **无头矢量投影（`svg.ts`）**：无浏览器环境下也能输出干净的 2D 白描蓝图 SVG，供无头 MCP 预览与导出。

### 3.2 参数化白描家具库（`@traceroom/catalog`）
- 每个原型以声明式 `CatalogItemDef` 描述：基础尺寸、合法伸缩区间 `[min, max]`、8 类附着类型、净空区（`clearance`）、配色槽位以及纯函数 `buildParts(dimensions)`。
- `buildParts` 输出标准化图元列表（`box` / `cylinder` + 槽位色 + 描边层级），从而实现按厘米弹性拉伸时板材厚度、扶手宽度与柜门分格保持真实比例。

### 3.3 2D/3D 白描渲染引擎（`@traceroom/renderer`）
- **双相机视口（`TraceRoomViewport`）**：
  - `2D` 态：`THREE.OrthographicCamera` 正俯视无畸变蓝图，配合独立 `plan2dGroup` 绘制门框、90° 门扇开启弧线与双玻璃窗符号。
  - `3D` 态：`THREE.PerspectiveCamera` 支持左键空白处 360° 自由环绕与 `12°..84°` 俯仰倾角控制、右键平移、滚轮缩放以及 90° 快捷旋转，与 2D 态自动对齐视口焦距比例。
- **三面明度平涂着色器**：自定义轻量 `ShaderMaterial` 根据世界与视图法线赋予平滑三阶明度阶梯，彻底关闭实时阴影贴图与复杂光照。
- **四级宽线白描体系**：使用 `three/addons/lines/LineSegments2.js` 与 `LineMaterial` 在 Windows / macOS / Linux WebGL 上稳定绘制精确像素宽度的结构粗线、轮廓中线、结构细线与辅助淡线。
- **无缝墙角与 3D 自动剖切**：通过 `computeWallJoints` 生成无重叠的退让墙段与角柱核心；3D 环绕时实时计算每面外墙朝外法线与相机方向点积，挡住视线的近侧外墙自动降矮为保留门窗示意的 `18cm` 剖切墙，并联动隐藏该侧墙面挂件。
- **伪日光色块（Sun Patch）**：根据窗户几何与时间参数，在地板平面投射半透明淡暖黄色平行四边形光斑。

### 3.4 外部 MCP 与本地桥接（`@traceroom/mcp`）
- 基于 `@modelcontextprotocol/sdk` 实现标准 `stdio` MCP Server，将内核语义能力封装为 11+ 个 Zod 强类型 Tool。
- 可选启用本地 WebSocket Bridge（`--bridge-port 4789`）：
  - 仅绑定 `127.0.0.1`。
  - 启动时生成随机一次性会话 Token，强制校验连接 Token 与 `Origin`（仅允许本机开发环境与显式白名单来源），防范本地跨站劫持（CSWSH）。
  - 以带 `revision` 版本号的 JSON 协议帧实现 MCP 与浏览器画布的实时双向状态同步。

### 3.5 Web 工作台与内置 AI（`@traceroom/web`）
- **构建与状态**：`Vite 6 + React 19 + Tailwind CSS v4 + Zustand + Dexie.js`。
- **内置 AI 双模式**：
  - **标准 API 模式**：支持配置任意 OpenAI 兼容接口与模型，在浏览器内执行真实的多轮 Tool Calling + 校验自纠循环。
  - **零 Key 本地规划模式**：无需外部 API Key，即可通过语义指令编排体验一键布局、风格切换与事务撤销闭环。

---

## 4. 工程化质量与测试门禁

1. **静态检查**：`pnpm typecheck`（全仓严格 TS）+ `pnpm lint`（Biome）+ `pnpm check:arch`（dependency-cruiser）。
2. **核心单测与属性测试（Vitest + fast-check）**：
   - 半边拓扑自动识房、非正交墙体、T 型打断与重复角点合并。
   - 随机命令序列执行 + 全量 Undo 后文档状态字节等价性验证。
   - 8 类附着求解、碰撞豁免规则、门扇开启干涉与通道过窄检测。
   - MCP 工具契约与无头端到端调用回归测试。
3. **构建校验**：`pnpm build` 验证全部包与 Web 生产包零警告通过。
