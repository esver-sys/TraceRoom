# TraceRoom（描间）工程架构文档

[项目简介](../README.md) · [产品与系统设计](./design.md) · [AI 开发规范](../AGENTS.md)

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
    MCP["@traceroom/mcp (stdio + Streamable HTTP)"]
    API["Vercel Functions + scripts/remote-mcp.ts"] --> REMOTE["@traceroom/mcp/remote"]
    REMOTE --> MCP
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
- `packages/mcp` 基于 `@modelcontextprotocol/sdk` 直接驱动 `@traceroom/core`。本地 stdio 和远程 Streamable HTTP 共用工具注册。
- `apps/web`：Vite + React 19 + Tailwind CSS v4 + Zustand + Dexie.js 工作台。

---

## 3. 核心模块架构说明

### 3.1 无头空间内核（`@traceroom/core`）
- **数学、容差与单位制（`geometry/math.ts`、`geometry/units.ts`）**：内部物理几何与持久化统一使用 `cm`、`EPSILON = 1e-4` 与 `quantize()`；`geometry/units.ts` 提供无损展示/输入换算（`cmToUnit`、`unitToCm`、`formatLength`、`getUnitStep`），配合 `TraceRoomEngine.setUnit()` 支持 `mm / cm / m` 全局切换。
- **半边拓扑引擎（`floorplan/topology/`）**：
  - 维护 `Corner → Wall → HalfEdge` 平面图。
  - 采用最小内角右转（Minimal Cycle）平面图找环算法，自动识别所有闭合房间多边形并剔除最外围负面积外边界。
  - 计算每面内墙的朝向、净长，并结合门窗洞口与靠墙家具自动派生**可用空白墙段（Free Wall Segments）**。
- **门窗编辑（`floorplan/openings.ts`）**：视口预览与 `TraceRoomEngine.addOpening`、`modifyOpening` 复用 `resolveOpening`。根据墙角退让、墙厚、洞口尺寸、墙高和同墙占用区间判定是否可放置。拖动仅更新渲染层预览，松手时提交一次，保留原门窗 ID 和所属墙。精确输入超界时拒绝修改。
- **墙体编辑（`floorplan/walls.ts`）**。视口预览和 `TraceRoomEngine.modifyWall` / `modifyWalls` 共用 `previewWallEditResult` 与 `previewWallGroupEditResult`。通过 `getCollinearWallIds` 与 `getCollinearChainGeometry` 识别连续共线墙链，支持单段与整条共线墙的平移、外侧总长调整以及跨多段墙体的高度、厚度、承重与按统一朝向对齐的正背面墙色批量修改。拖动角点时保留洞口到固定端的距离，整墙平移时保持沿墙偏移。靠墙家具按墙体局部坐标移动，台面物品跟随宿主。`reconcileFloorplan()` 与 `reconcileWallChange()` 支持 T 型、X 型交叉与共线重合自动分段去重，并拦截切出不足 10 cm 的短墙段、极近角点的未切交叉以及穿过门窗的分割；预览与提交同步映射分段后的有序墙段 ID，确保画布标注、手柄和选中状态一致。`detachWallEnd()` 支持原位断开指定墙端，`snapWallEnd()` 与 `joinMovedEnds()` 支持自由端靠近墙身吸附成 T 或重连既有角点。
- **吸附、实时净距与测距（`placement/`、`measurement/measure-snap.ts`）**。提供无头纯几何算法：`snapItemPlacement()` 计算靠墙贴合、墙角双面吸附、邻近家具边缘/中心对齐与台面吸附夹紧；`checkPlacementIssues()` 提供单件预览时的即时重叠、挡门与越界校验；`measureItemClearances()` 沿家具四向局部轴计算到墙体内缘、相邻实体或宿主桌沿的真实净距；`snapMeasurePoint()` 基于墙角、墙内缘、门窗边界、家具角点与正交射线提供标尺测距吸附。
- **选择测量（`measurement/selection.ts`）**。`measureRoomClearances()` 按预览中心查找房间，计算旋转家具轮廓到有限墙面线段的最短距离。`measureWalls()` 根据每间房的内法线判断墙体方位，计算相对平行墙内面之间的净距和共用角点的两条出射边夹角。两者都使用平面投影，忽略门窗洞口和其他家具。
- **场景命令（`engine/engine.ts`）**。Web、MCP 和模板通过 `TraceRoomEngine` 修改场景。引擎持有当前文档、版本号和订阅者，负责提交命令和协调同步批次。
- **确定性空间校验器（`audit/validator.ts`）**：
  - `ERR_OVERLAP`：3D 包围盒冲突检查（自动豁免 `floor_mat` 地面层，及 `zMin/zMax` 垂直不交叠的 `wall_mounted` / `surface`）。
  - `ERR_OUT_OF_BOUNDS`：检查落地物品的四角是否位于对应闭合房间内。存在闭合房间时，全局检查也报告缺失房间归属的落地物品。
  - `ERR_DOOR_BLOCKED`：平开门 `90°` 扫掠扇形近似包络与室内家具的干涉检查。
  - `WARN_WINDOW_BLOCKED`：高度超过窗台的家具遮挡窗户沿墙投影区间检查。
  - `WARN_PASSAGE_NARROW`（`audit/passage.ts`）。以半径 30 cm 的圆检查距墙内缘和旋转家具轮廓的净距。常规采样间距约 10 cm，每轴最多 120 点，另补最多 120 个边界相切位置，以覆盖正好 60 cm 的水平或垂直通道。按四邻域判断连通性，检查平开门和推拉门内侧是否存在可通行落点。忽略不连通任何门口且常规采样点不足 6 个的小块，保留拥挤度提示。四墙矩形房间与家具均沿坐标轴时，若某个截面上最宽的缝隙也不足 60 cm，按实际轮廓报告该处净距。大场景、斜向与极窄路径仅作近似判断。
  - `WARN_CLEARANCE_CONFLICT`。根据素材的 `clearance` 和局部朝向生成使用区域，检查其他家具是否侵入。排除垂向分离和素材建议的配套摆放，实体重叠独立检测。
  - `ValidationIssue` 通过可选的 `clearance` 和 `passage` 提供使用区四角、实测截面端点和目标净距。Web 的 `AuditOverlay` 结合门扇扫掠区和家具轮廓绘制 2D 标注。视口仅在体检定位时发送平面投影和拖动预览，标注不写入场景。
  - `audit/repair.ts` 的 `suggestRepair()` 根据分离轴、墙内缘和使用区边缘生成平移候选，复用家具命令在副本中计算宿主联动，按位移从小到大最多复查 32 个候选。用问题类型、房间、洞口、关联物品和使用区方向比对修复前后的体检记录。采纳时复核版本并提交一次 `modifyItem()`。
- **语义摘要与 BOM 导出（`output/scene-digest.ts`、`output/bom-summary.ts`、`output/bom-export.ts`）**：
  - 编译低 Token、信息完备的 `SceneDigest`（房间尺寸、可用墙段、物品真实长宽高、当前体检问题）。
  - 精确核算房间地面净面积、扣除门窗洞口后的墙面净面积及家具采购清单（BOM），并通过 `exportBomToCsv()`（含 UTF-8 BOM 头）与 `exportBomToMarkdown()` 输出工程量与采购明细表。
- **建筑级无头矢量投影（`output/svg.ts`）**：无浏览器环境下基于 `@traceroom/catalog` `buildParts()` 俯视投影生成参数化家具线稿与门窗建筑符号；支持 `blueprint`（含外墙尺寸标注链、指北针、比例尺与工程图签，跟随 `doc.meta.unit`）与 `compact`（精简平面，用于 AI 草稿预览）两种预设。

墙体编辑复用 `floorplan/wall-chains.ts` 的墙链方向和 `floorplan/topology/` 的查询、分段与房间识别。家具命令和户型编辑共同使用 `placement/surface.ts` 同步台面物品。该模块只依赖几何与数据契约。模板与自动布局分别位于 `templates/` 和 `layout/smart-layout.ts`。

#### 命令执行与历史记录

以移动书桌为例，`TraceRoomEngine.modifyItem()` 调用 `engine/commands/items.ts`，校验参数、锁定状态和尺寸，在草稿上调整书桌并同步台面物品。引擎收到草稿后一次提交，撤销时书桌和台灯一起还原。命令返回的家具对象可能指向当前文档内的物品，调用方应通过命令继续编辑。需要独立快照时调用 `getDocument()`。

| 内部模块（相对 `packages/core/src/`） | 职责 |
| --- | --- |
| `engine/command.ts` | 定义 `CommandResult<T>` 和短 ID 分配规则。返回 `{ next, label, value }` 表示有草稿要提交，只有 `{ value }` 时直接返回结果 |
| `engine/document.ts` | 创建文档、导入校验、房间识别、房间样式、标题、主题、单位制和日光设置 |
| `engine/commands/floorplan.ts` | 创建矩形房间、绘制和编辑墙体、删除墙体及处理附着关系，复用 `floorplan/walls.ts` 和 `floorplan/topology/` |
| `engine/commands/openings.ts` | 增删改门窗，复用 `floorplan/openings.ts` 的洞口约束和吸附规则 |
| `engine/commands/items.ts` | 靠墙、相对与定点摆放，合并颜色和尺寸，处理锁定、房间归属及台面联动。台面物品通过 `on_top_of` 或 `surfaceHostId` 绑定，修改时校验完整轮廓并同步局部偏移。宿主移动时按旋转增量联动子物品 |
| `engine/commands/selection.ts` | 为混合选区计算平移预览，保留墙体、洞口与家具的附着关系 |
| `engine/history.ts` | 维护撤销与重做栈、历史标签、时间线摘要（`getTimeline()` / `jumpHistory()`）和家具差异。最多保留 100 条撤销记录 |

**事务行为**

- 普通命令每次提交将 `revision` 加一，记录前后快照，清空重做栈并通知订阅者。无需提交的结果保留版本、历史和重做栈。成功撤销或重做同样递增版本并通知。
- `runBatch(label, fn)` 同步执行。批内普通提交逐次递增版本，各层按各自起止快照返回家具新增、修改、删除 ID。仅最外层成功结束时记录一条历史并发出批次通知。空批次也会记录历史和通知，版本不变。
- 异常传出最外层批次时恢复批前文档，保留已分配的版本号，不写批次历史或发送成功通知。内部批次没有独立的回滚点。
- `setSunSettings()` 保持即时预览行为。即使在批次内也立即更新版本并通知，不单独写入历史。批次快照仍包含日光设置。

### 3.2 参数化白描家具库（`@traceroom/catalog`）

其他包统一从 `@traceroom/catalog` 导入。`src/index.ts` 只负责公共导出。库内模块直接引用所需文件，避免通过入口反向引入整个素材库。

| 模块（相对 `packages/catalog/src/`） | 职责 |
| --- | --- |
| `types.ts` | 定义 `CatalogItemDef`、`GeometryPart`、`ThemePalette` 等类型，复用 schema 的尺寸、附着方式与主题 ID |
| `items/<分类>/<素材>.ts` | 每个文件定义一种素材，包含持久化 ID、默认尺寸、约束、配色、净空、AI 提示和 `buildParts` |
| `items/index.ts` | 按侧栏展示顺序显式汇总 `CATALOG_ITEMS`，分类与文件名中的下划线换成短横线 |
| `registry.ts` | `getCatalogItem` 按 ID 查询，`listCatalogItems` 按分类和可用空间筛选并保留原顺序 |
| `constraints.ts` | `clampDimensions` 为省略的轴使用默认值，逐轴将尺寸限制在合法范围内 |
| `geometry/` | 复用生成部件的纯函数，例如 `legs.ts`（四角支脚与桌底围框）和 `cabinet.ts`（柜门分格、抽屉堆叠与书架陈列） |
| `themes/` | 每个主题独立定义，`index.ts` 汇总 `THEME_PALETTES` 并提供 `getThemePalette` |

当前内置 56 种参数化白描素材，覆盖门窗（含单/双开平开门、推拉门、哑口门洞、标准窗、落地窗、外挑飘窗）、建筑结构（承重柱、管道井/包管）、客厅、餐厅、卧室、书房、厨卫与软装。例如，餐椅的默认宽度为 46 cm，最小宽度为 40 cm。查询 `listCatalogItems({ category: 'dining', maxWidth: 40 })` 时仍可找到餐椅与吧台椅，因为筛选依据是可缩放到的最小尺寸。调用方确定实际尺寸后，`buildParts(dimensions)` 生成以厘米为单位的长方体、圆柱体或圆台体（支持可选顶径 `topWidth`、径向分段 `radialSegments` 及局部三轴旋转 `rotXDeg`/`rotYDeg`/`rotZDeg`），附带颜色槽和描边层级。Three.js 网格由 renderer 创建。

### 3.3 2D/3D 白描渲染引擎（`@traceroom/renderer`）

工作台在 `features/canvas/CanvasStage.tsx` 通过 `useViewport.ts` 挂载一个 `TraceRoomViewport`，通过公开方法同步场景文档、视图、工具和选中状态。包入口保持原有导出，内部实现按下表分工。路径相对 `packages/renderer/src/`。

| 模块 | 职责 |
| --- | --- |
| `viewport/viewport.ts`、`viewport/types.ts` | 公开方法与回调类型、WebGL 画布、帧循环、尺寸监听和销毁 |
| `viewport/camera.ts`、`viewport/labels.ts`、`interaction/items/handles.ts`、`interaction/openings/handles.ts` | 双相机取景、平移、缩放、环绕和插值，将房间名称、面积、墙端点、门窗与家具缩放手柄投影到屏幕 |
| `interaction/pointer.ts`、`interaction/raycast.ts`、`interaction/measure-controller.ts`、`interaction/underlay-controller.ts` | 绑定与解绑事件，封装拾取射线与投影平面，分发家具、标尺测距、底图两点标定/平移、房间点选与视角手势 |
| `interaction/plan-editor.ts`、`shared/plan-geometry.ts` | 画墙（实体墙与虚拟分区线）吸附、角点与墙身拖动、门窗放置和移动。拾取与拖动投影保留为独立几何函数 |
| `viewport/scene.ts` | 组合图层，按相机方向联动墙身、角柱、壁挂物品、底图和日光可见性，更新宽线分辨率 |
| `layers/floor-layer.ts`、`layers/underlay-layer.ts`、`layers/item-layer.ts` | 构建网格、地板、2D/3D 户型底图纹理层、日光和家具，维护房间拾取映射与家具渲染副本 |
| `layers/wall-layer.ts`、`layers/opening-symbols.ts`、`shared/materials.ts` | 构建墙体与洞口、绘制门窗符号、创建材质和宽线、释放几何体与材质 |
| `layers/overlay.ts` | 绘制选中轮廓、增量高亮、编辑预览、家具放置幽灵预览、对齐辅助线、实时净距标尺与测量标尺。同墙移动门窗且错误状态不变时复用符号，只更新位置 |

**交互与提交**

`interaction/pointer.ts` 统一管理指针捕获、分发顺序和取消。家具、墙体和门窗的手势分别在 `interaction/items/`、`interaction/walls/` 和 `interaction/openings/` 保存起点、预览和提交条件。图层只负责显示与拾取，剖切后的墙高、手柄和拖动平面共用 `shared/wall-display.ts` 的换算。

工作台用 `setObjectSelection()` 同步墙体、门窗和家具 ID 列表。Shift 点击增减单个对象。2D 从地面或空白处拖动时，`interaction/pointer.ts` 发送屏幕矩形供界面预览，松手由 `interaction/box-selection.ts` 按墙厚、门窗洞口和旋转后的家具轮廓判断是否完全框入。按住 Shift 起拖时合并去重。混选时仅绘制轮廓，隐藏单对象手柄。工作台通过一次同步 `runBatch()` 删除所选对象，跳过已随墙或宿主删除的对象。

在 2D 选择模式下，依次检查已选家具缩放手柄、已选门窗宽度手柄、已选墙端点、门窗、家具、墙身和房间；在 3D 选择模式下，优先检查已选墙体、门窗与家具的投影高度手柄（`↕`）、已选门窗的左右宽/窗底手柄、已选家具的边/角/挂件缩放手柄以及墙体端点 `A/B` 和已选门窗，未拖动的点击按深度依次拾取家具、门窗、墙体和房间，拖动未选墙体或地面仍触发 3D 环绕视角。点击家具库进入家具放置预览模式（2D/3D 均可使用），实时渲染半透明参数化白描幽灵模型与正面朝向箭头，支持 `R` 旋转 90°、右键或 `Esc` 取消；放置预览、拖动家具与拖动缩放手柄期间复用内核 `snapItemPlacement()` 与 `measureItemClearances()` 提供靠墙/墙角/邻近家具自动吸附、辅助线与四向实时净距标尺（可通过左下角「吸附」按钮或按住 `Shift` 关闭，松手一次提交、`Esc` 还原）。测量模式（`M`）在 2D 平面基于 `snapMeasurePoint()` 吸附内墙角、墙面与家具边角，绘制带正交分量的标尺并输出实时读数。墙体支持单击选中单段、双击选中整条共线墙链及 `Shift+点击` 增减多选，工作台属性栏也提供单段与共线整选切换。门窗缩放复用 `interaction/openings/handles.ts` 与 `resolveOpening()` 实时校验，在 2D/3D 拖动左右手柄固定对侧边调宽，在 3D 全高墙拖动顶/底手柄调高与固定窗顶调窗台，冲突或超界时以红框提示不提交。家具缩放统一复用 `interaction/items/handles.ts` 投影控制点与 `ItemLayer.previewResize()` 实时预览（落地与靠墙家具固定对边/对角，台面物品居中并限制在宿主台面内，挂件支持左右拉宽与 3D 底边固定顶边调高），松手通过 `onModifyItemCommit` 一次提交并重建精确参数化几何体。3D 垂直调高基于过手柄的竖直平面（窗户本体支持在墙体竖直平面内同时平移与调窗台高度），拖动期间仅更新预览，松手提交一次，Esc 恢复原状。画墙支持连续折线绘制与回到起点/接入已有墙体时自动闭合，画墙与角点拖动均提供 0°/45°/90° 角度吸附（按住 Shift 解除吸附）。以拖动墙身为例，`interaction/pointer.ts` 将屏幕坐标投到对应编辑高度平面，`interaction/walls/drag.ts` 调用内核的 `previewWallEditResult()` 或 `previewWallGroupEditResult()`。预览期间保留原场景，只在叠加层绘制受影响的墙段与门窗，并同步尺寸和面积。松开时按最终位置校验，通过后触发 `onWallEditCommit` 或 `onWallGroupEditCommit`。工作台调用 `TraceRoomEngine.modifyWall()` / `modifyWalls()`，再用 `setDocument()` 同步结果。取消或校验失败时清除预览，不写入历史。

**渲染与资源管理**

各图层重建前调用 `disposeObject3D()` 并清空旧对象和拾取索引。视口尺寸变化时，同步相机投影和所有宽线材质的分辨率。销毁时停止帧循环、断开尺寸监听、解绑事件，释放场景和 WebGL 渲染器并移除画布。

- **多相机视口（`TraceRoomViewport`）**：
  - `2D` 态：`THREE.OrthographicCamera` 正俯视无畸变蓝图，配合独立 `plan2dGroup` 绘制门框、90° 门扇开启弧线与双玻璃窗符号。
  - `3D` 态：支持 `perspective`（透视相机）与 `isometric`（2.5D 正交轴测相机）一键切换，共用 360° 球面环绕、`12°..84°` 俯仰倾角控制、右键平移、滚轮缩放与 90° 四向快切，自动对齐视口焦距比例。
- **三面明度平涂着色器**：自定义轻量 `ShaderMaterial` 根据世界与视图法线赋予平滑三阶明度阶梯，彻底关闭实时阴影贴图与复杂光照。
- **四级宽线白描与手绘笔触体系**：使用 `three/addons/lines/LineSegments2.js` 与 `LineMaterial` 在 Windows / macOS / Linux WebGL 上稳定绘制精确像素宽度的结构粗线、轮廓中线、结构细线与辅助淡线；开启 `sketchyMode` 时通过端点对称哈希对线段进行确定性微扰细分，保证零帧间闪烁且角点紧闭。
- **无缝墙角与 3D 自动剖切**：通过 `computeWallJoints` 生成无重叠的退让墙段与角柱核心；3D 环绕时实时计算每面外墙朝外法线与相机方向点积，挡住视线的近侧外墙自动降矮为保留门窗示意的 `18cm` 剖切墙，并联动隐藏该侧墙面挂件。
- **凹多边形日光色块（Sun Patch）**：根据窗户几何与时间参数投影淡暖黄色平行四边形光斑，通过 `THREE.ShapeUtils.triangulateShape()` 剖分任意凸/凹房间多边形（如 L 型、U 型空间）并逐片裁剪合并输出单一缓冲几何体，避免凹角越界泄漏与半透明接缝重叠。

### 3.4 外部 MCP 与本地桥接

`packages/schema/src/tool-inputs.ts` 定义 Zod 输入，`tools.ts` 将名称、描述、适用端和输入规则关联起来。MCP 注册 22 个工具，Web 使用其中 20 个。`export_svg` 和 `undo_last_action` 仅供 MCP 调用。两端在执行 `modify_wall` 前都校验互斥字段。

`api/mcp.ts`、`api/pairing.ts` 和 `scripts/remote-mcp.ts` 通过 `@traceroom/mcp/remote` 加载远程服务，避免引入 `local/bridge.ts` 和 `ws`。包根入口保留原有导出。

#### 远程配对与部署

第三方用户按[网页配对步骤](../README.md#让外部-ai-编辑画布)操作。站点管理员在正式发布前完成以下配置。

1. 在 Vercel 项目中连接支持 [Redis REST API](https://upstash.com/docs/redis/features/restapi) 的 Upstash Redis，或为 Production 手动设置以下一组服务端环境变量。数据库需支持 `EVAL`、哈希表、读写和过期命令，令牌须具备读写权限。

   | 来源 | HTTPS 地址 | 服务端令牌 |
   | --- | --- | --- |
   | Upstash | `UPSTASH_REDIS_REST_URL` | `UPSTASH_REDIS_REST_TOKEN` |
   | Vercel KV 集成 | `KV_REST_API_URL` | `KV_REST_API_TOKEN` |

   优先使用 Upstash 整组配置。变量不要加 `VITE_` 前缀。缺少配置时远程接口返回 503，本地绘图和本地桥接仍可用。
2. 保留仓库根目录作为 Vercel 项目根目录。按[手动发布流程](#6-手动发布)发布 Web 和根目录 `api/` 下的两个 [Node.js 函数](https://vercel.com/docs/functions/runtimes/node-js)。无需开启分支预览。
3. 发布后用示范户型创建配对，通过客户端调用 `get_scene_digest` 和 `apply_theme`，核对网页更新。结束配对后，使用旧配置访问应返回 401。

**数据流与限制**

- 网页同源请求 `/api/pairing`。POST 创建会话，GET 按 `since` 检查版本，无更新返回 204，PUT 携带原版本提交快照，DELETE 撤销。网页管理令牌只存在当前页面内存中。离开页面时使用 `keepalive` 尝试撤销，浏览器异常退出时依靠 Redis 到期清理。
- 外部客户端向 `/api/mcp` 发送 Streamable HTTP POST，每次一条 JSON-RPC 消息。配置使用独立的 Bearer 令牌，不支持仅能填写 URL 或只支持 OAuth 的客户端。GET 返回 405，不建立长期 SSE 连接。每次请求按会话恢复引擎，工具成功后才写回有变化的画布。
- Redis 用令牌摘要隔离会话，仅保存当前和上一个快照，远程 `undo_last_action` 可撤销最近一次同步写入。自创建起固定 30 分钟过期，更新不会续期。写入用 Lua 原子比对版本，冲突返回 409。网页暂停并提示用户选择版本，外部客户端需重新读取后再操作。
- 画布限 512 KiB，墙体数与端点数的乘积不超过 250,000。单次 MCP 消息限 64 KiB。每个来源 IP 每分钟最多发起 10 次创建请求，每个配对的网页同步和 MCP 请求分别限每分钟 120 次。限流返回 429。
- 开发时同时运行 `pnpm dev` 和 `pnpm dev:remote`。Vite 将这两个 API 转发到 `127.0.0.1:4788`，服务使用单进程内存，重启即清空。生产必须使用共享 Redis。

#### 本地 stdio 与 WebSocket

`@traceroom/mcp` 提供独立的命令行入口。在仓库根目录执行 `pnpm build` 后，可让 MCP 客户端以 `node` 启动 `packages/mcp/dist/cli.js`（使用绝对路径）。需要实时画布时追加 `--bridge-port 4789`。开发时也可以运行 `pnpm dev:mcp`，从标准错误输出读取本次启动的桥接地址。配对令牌只供本机会话使用。

- 基于 `@modelcontextprotocol/sdk` 实现标准 `stdio` MCP Server，将内核语义能力封装为 22 个 Zod 强类型 Tool（覆盖房间、墙体精编、门窗增删改、家具语义摆放、单位与手绘开关、空间体检、BOM 与无头 SVG 导出）。
- 可选启用本地 WebSocket Bridge（`--bridge-port 4789`）：
  - 仅绑定 `127.0.0.1`。
  - 启动时生成随机一次性会话 Token，强制校验连接 Token 与 `Origin`（仅允许本机开发环境与显式白名单来源），防范本地跨站劫持（CSWSH）。
  - 以带 `revision` 版本号的 JSON 协议帧实现 MCP 与浏览器画布的实时双向状态同步。

### 3.5 Web 工作台与内置 AI（`@traceroom/web`）

**代码组织**。在 `apps/web/src/` 下，`app/` 组合顶栏、侧栏和画布。`features/` 按画布、素材、房间、属性、测量、体检、导出、项目、底图、AI 和桥接划分。三个文本下载入口复用 `shared/download-text.ts`。项目偏好和 ID 在 `features/projects/project-metadata.ts` 管理，数据库模块 `storage.ts` 按需加载。

**状态与同步**。`store/use-studio-store.ts` 创建主引擎，向各功能的动作传入 `store/studio-state.ts` 定义的上下文。面板读取 Store，Store 不导入组件。`store/engine-sync.ts` 订阅主引擎，按修订更新选区、体检、算量与历史，再协调自动保存、桥接和远程通知。相机移动只更新测量投影，不产生场景修订。

**界面语言**。工作台通过 `apps/web/src/i18n/index.ts` 初始化 `i18next` 和 `react-i18next`。组件用 `useTranslation()` 响应切换，Store、视口回调和内置 AI 在执行时调用同一实例的 `i18n.t()`。手动选择保存在浏览器的 `traceroom:language`，优先于浏览器语言列表，未匹配时回退到中文。语言偏好独立于场景、撤销记录和 MCP 同步。

新增文案时，在 `zh.ts` 和 `en.ts` 中使用相同的键和插值参数。素材和模板按稳定 ID 查找。增加语言时，按 `typeof zh` 定义资源，并在入口的 `resources` 和 `languages` 中登记资源与语言自称。运行 `pnpm --filter @traceroom/web test` 和 `pnpm test:e2e i18n.spec.ts` 验证翻译和切换行为。

选中家具或墙体时，`OverlayLayer` 用当前预览几何生成标尺，`ViewportLabels` 通过 `onMeasurementsChange` 同步属性读数和屏幕标注。相机移动只重新投影。标注携带编辑对象 ID 和数值，点击后由 `resolveItemGapEdit()`、`resolveWallGapEdit()` 或 `resolveWallAngleEdit()` 根据当前文档计算编辑参数，经过内核校验后提交。多选时，按下已选对象后延迟到松手时判断单击。整组拖动通过 `previewSelectionMove()` 同步预览家具、门窗和所选墙，松手调用 `TraceRoomEngine.moveSelection()` 一次提交。独立墙和纯墙体多选沿用 `previewWallGroupEdit()`，按角点 ID 去重后应用平移向量。单墙两端都不与其他墙共用时可以自由平移，否则单墙拖动只取法向位移。画布的墙长标注传递对应墙段 ID 列表，单段和共线总长均调用 `modifyWalls({ wallIds, lengthCm })`，固定起点调整末端。多选相连墙时，`wallCornerHandles()` 按角点 ID 去重，拖动共用端点复用单个 `modifyWall` 命令。3D 拖动已选墙身时，按拾取高度确定平移平面。画墙时 `setDrawLength()` 设置定长或传入 `null` 解除，定长预览和提交使用同一终点，`addWall` 的 `precise` 选项保留 0.1 cm 坐标精度并禁用普通的近角吸附。
- **构建与状态**：`Vite 6 + React 19 + Tailwind CSS v4 + Zustand + Dexie.js`。
- **内置 AI 工具**。`features/ai/ai-tools.ts` 从共享契约生成请求参数并校验调用。`create_rect_room` 支持 `role`、`floorColor` 和 `floorPattern`，`place_against_wall` 支持 `colors`，`place_relative_to` 支持 `colors` 和 `name`。无效的素材分类或非正的尺寸上限会返回工具错误。
- **内置 AI 双模式**：
  - **标准 API 模式**。兼容 OpenAI 的模型在独立引擎上调用工具，最多六轮。请求期间用模态对话框阻止手动编辑和全局快捷键。只有在后续轮次用同一工具成功重试同一对象的失败属性，才能消除对应的编辑错误。取消、请求失败、返回中断、仍有工具错误、未取得最终回复或主场景版本变化时，不生成可采纳的草稿。
  - Web 与 MCP 的 `get_scene_digest` 在每面墙中返回 `start` 和 `end`，包含端点 `id` 和厘米坐标 `x`、`y`。移动端点时将对应 ID 和目标坐标传给 `modify_wall.corner`。
  - **本地预设**。在独立引擎上调用 `runLocalSmartLayout` 完成房间重排或配色，无需外部 API Key。
  - **草稿确认**。`apps/web/src/features/ai/ai-draft.ts` 对两种模式统一执行体检，生成 SVG 平面图、家具差异和户型变更摘要。家具短 ID 复用且素材改变时，按移除旧物品和新增物品展示。仅修改房间、墙体、门窗或主题也可预览。采纳时复核 `revision` 并通过 `loadDocument()` 提交一次，丢弃时不触碰主引擎历史。

---

## 4. 工程化质量与测试门禁

`pnpm check:ci` 先运行 `pnpm check`，依次执行包内 Vitest 测试、严格类型检查、架构检查、Biome 和生产构建。全部通过后执行 `pnpm test:browser`，用 Chromium 验证 Web 工作台。

- `pnpm test` 先执行 `pnpm check:tests` 和 `pnpm test:tools`，再由 Turbo 调用各包的 Vitest。目录检查会拦截放错位置或命名不符的测试，以及包含测试却未声明 `test` 脚本的包。
- 工程脚本的 Vitest 用例位于根目录 `tests/tools/**/*.test.ts`。包内用例按职责放在 `tests/{unit,integration,property,security}/`，对应 `pnpm test:unit`、`pnpm test:integration`、`pnpm test:property` 和 `pnpm test:security`。调试时可用 `pnpm test:watch`。
- 单包与全仓分类测试复用根 `vitest.config.ts`，直接解析工作区源码。Turbo 将根 `tsconfig.base.json` 和 `package.json` 纳入全局缓存依赖，测试任务还跟踪 Vitest 配置。
- 各包 `tsconfig.json` 和 Biome 同时检查源码与测试。含测试的库使用 `tsconfig.build.json` 仅编译 `src/`，Web 由 Vite 从应用入口构建。
- `pnpm test:coverage` 使用 V8 统计各包和应用的生产源码，包含未被测试加载的文件。报告位于 `coverage/index.html`，目前仅用于定位覆盖空白。

### 4.1 模块职责和回归入口

| 改动区域 | 实现位置 | 验证位置 |
| --- | --- | --- |
| 素材登记、查询和尺寸约束 | catalog 的 `items/`、`registry.ts`、`constraints.ts` | `tests/unit/{registry,constraints}.test.ts` |
| 主题契约、素材文件与几何生成 | catalog 的 `themes/`、`items/`、`geometry/` | `tests/integration/catalog.test.ts`、`tests/property/geometry.test.ts` |
| 墙体几何、分段和房间识别 | core 的 `floorplan/walls.ts`、`floorplan/topology/` | `tests/unit/wall-joints.test.ts`、`tests/integration/{walls,engine}.test.ts` |
| 洞口约束与开门干涉 | core 的 `floorplan/openings.ts`、`audit/validator.ts` | `tests/integration/{openings,validator}.test.ts` |
| 体检定位与修复 | core 的 `audit/repair.ts`、`audit/passage.ts`、Web 的 `features/audit/AuditOverlay.tsx` 和 `store/use-studio-store.ts` | core 的 `tests/integration/{audit,validator}.test.ts`、根目录 `tests/e2e/audit.spec.ts` |
| 提交、嵌套批次、历史时间线与通知 | core 的 `engine/engine.ts`、`engine/history.ts` | `tests/integration/history.test.ts`、`tests/property/undo-redo.test.ts` |
| 导入、样式与日光设置 | core 的 `engine/document.ts` | `tests/integration/document.test.ts` |
| 家具摆放、锁定、吸附净距与台面联动 | core 的 `engine/commands/items.ts`、`floorplan/walls.ts`、`placement/`、`measurement/measure-snap.ts` | `tests/unit/snapping.test.ts`、`tests/integration/{items,engine}.test.ts` |
| 2D 拾取和拖动投影 | renderer 的 `shared/plan-geometry.ts` | `tests/unit/plan-interaction.test.ts` |
| 取景、缩放、俯仰和插值 | renderer 的 `viewport/camera.ts` | `tests/unit/camera.test.ts` |
| 视口交互、回调、尺寸与销毁 | renderer 的 `viewport/viewport.ts`、`interaction/{pointer,plan-editor}.ts`、`viewport/labels.ts` | `tests/integration/viewport.test.ts` |
| 剖切联动与预览资源复用 | renderer 的 `viewport/scene.ts`、`layers/overlay.ts` | `tests/integration/viewport-scene.test.ts` |
| 墙体材质与资源释放 | renderer 的 `layers/wall-layer.ts` | `tests/integration/wall-layer.test.ts` |
| 2D 户型底图渲染、纹理释放与标定交互 | renderer 的 `layers/underlay-layer.ts`、`interaction/underlay-controller.ts`、Web 的 `features/underlay/underlay-image.ts`、`features/projects/storage.ts`、`features/underlay/UnderlayPanel.tsx` | renderer 的 `tests/integration/underlay.test.ts`、Web 的 `use-studio-store.test.ts`、根目录 `tests/e2e/underlay.spec.ts` |
| 工具状态、复制、自动保存、导入新方案与跨类型选择 | Web 的 `store/use-studio-store.ts`、`features/projects/storage.ts`、`features/projects/ProjectsPanel.tsx` | `tests/integration/store/use-studio-store.test.ts`、根目录 `tests/e2e/studio.spec.ts` |
| 内置 AI 工具执行与原子事务 | Web 的 `features/ai/{ai-client,ai-tools,ai-draft}.ts` | `tests/integration/lib/ai-client.test.ts` |
| 外部协议与本地桥接 | mcp 的 `server.ts`、`local/bridge.ts` | `tests/integration/server.test.ts`、`tests/security/bridge.test.ts` |
| 远程配对与双向同步 | mcp 的 `remote/`、Web 的 `features/bridge/remote-canvas.ts` | mcp 的 `tests/integration/remote.test.ts`、Web 的 `tests/integration/lib/remote-canvas.test.ts`、根目录 `tests/e2e/remote-mcp.spec.ts` |

渲染器包内测试使用真实的 Three.js 相机、射线和场景对象，模拟画布事件、帧调度、尺寸监听和 WebGL 渲染器。根目录 Playwright 用例验证浏览器事件、工作台与内核联动，以及最终 WebGL 画面。

`pnpm test:tools` 通过 `tests/tools/import-boundaries.test.ts` 检查跨包导入是否走公共入口。`pnpm check:arch` 覆盖 `packages/`、`apps/`、`api/` 和 `scripts/`，检查测试目录，并使用 `tsconfig.arch.json` 将仓内导入直接指向源码。生产代码不得依赖测试、测试数据、模拟实现或测试框架。排除构建产物时只匹配工作区输出目录，保留第三方依赖的 `dist/` 入口供依赖分析。

### 4.2 Playwright 浏览器回归

首次使用或更新 Playwright 后执行 `pnpm test:browser:install`，再运行 `pnpm test:browser`。根配置 `playwright.config.ts` 通过 Turbo 构建 Web 及依赖，允许复用同一版本的构建缓存。测试启动独立的 Vite 生产预览（`127.0.0.1:4173`）和配对服务（`127.0.0.1:4788`），端口占用时直接失败，防止误测已有服务。

| 命令 | 仓库根目录 | 验证内容 |
| --- | --- | --- |
| `pnpm test:e2e` | `tests/e2e/plan.spec.ts` | 选墙、取消拖动、撤销重做、门窗编辑、无效操作、T 型分段后的归属 |
| `pnpm test:e2e` | `tests/e2e/measurements.spec.ts` | 家具跨房净距、点击墙长、净距与夹角编辑、独立墙自由平移、整组拖动、相连墙段尺寸与夹角、定长画墙、交叉自动分段与端点断开重连 |
| `pnpm test:e2e` | `tests/e2e/studio.spec.ts` | Web 构建版本、家具锁定、IndexedDB 持久化、JSON 导出和重新导入 |
| `pnpm test:visual` | `tests/visual/viewport.spec.ts` | 示范户型平面、3D 剖切和全高墙、墙角预览、窗户放置与移动、分墙前后画面 |

**测试隔离与定位**

每个用例使用独立的浏览器上下文。`tests/helpers/studio.ts` 监听页面异常和控制台错误，集中处理相机初始取景下的坐标转换。测试通过鼠标、键盘和页面控件编辑，按可见状态和渲染帧同步。例子是在北墙距左端 350 cm 处放窗，在 220 cm 处画隔墙。再次点击原位置，应选中右段上的窗，中心距变为 130 cm，门仍在左段的 95 cm 处。撤销后窗的中心距恢复为 350 cm。

浏览器用例使用 `*.spec.ts`，包内 Vitest 使用 `*.test.ts(x)`。`pnpm check:tests` 检查命名、目录和两组用例是否齐全。`tsconfig.tools.json` 与 Biome 覆盖 Playwright 配置及测试。生产代码禁止导入测试或 Playwright。

**视觉基线**

使用锁文件对应的 Chromium Headless Shell 和 SwiftShader，单进程调度测试，视口为 1580 × 950，像素比为 1。读取 WebGL 画布的 PNG，与 `tests/visual/baselines/` 中的期望图比较。单像素色差阈值为 0.1，最多允许 40 个差异像素。浮动标签、侧栏和提示属于 DOM，不参与画布比对。

1. 默认运行时禁止写入基线，缺失或不匹配都会失败。运行 `pnpm test:report` 查看 HTML 报告。`test-results/` 存放失败页面截图、追踪文件和视觉差异图。
2. 确认产品有意改变画面后，在 Windows 上用 `pnpm test:visual:update` 更新基线。可追加 `--grep "选墙"` 缩小范围。逐张复核变更，再用 `pnpm test:visual` 验证。
3. 将期望 PNG 与对应测试一同纳入版本控制。`playwright-report/` 和 `test-results/` 仅用于诊断，已加入 Git 忽略列表。

**自动化与发布边界**

[`CI and Release`](../.github/workflows/browser-tests.yml) 在 `main` 推送和[手动发布](#6-手动发布)时运行相同的检查。Ubuntu 24.04 运行器使用 Node.js 24 和根 `packageManager` 指定的 pnpm，按锁文件安装依赖、Chromium 和系统库后执行 `pnpm check:ci`。报告和失败诊断文件保留 7 天。

普通推送和合并只运行检查。新的主分支检查会取消旧检查，手动发布单独排队。功能分支和 PR 不运行云端检查，也不创建预览部署。

### 4.3 加载和维护

Vite 将 React、Three.js 基础模块、WebGL 渲染模块和场景内核（`scene-core`，含 schema、catalog 和 core）分开打包，随工作台启动加载并独立缓存。浏览器回归检查首屏加载的每个 JS 文件解压后均不超过 500 kB。首次访问本地项目或保存时加载存储模块，使用远程 AI 时加载客户端。评估体积时应合计入口和 HTML 中预加载的 JS，并单独记录按需加载文件。

后续拆分工作台状态与左侧栏的项目、体检和素材目录时，先补充对应行为测试，再比较构建体积和交互结果。

## 5. 产品版本

产品版本只在[根目录 package.json](../package.json) 的 `version` 字段声明。所有私有工作区包省略 `version`，内部依赖继续使用 `workspace:*`。版本由仓库所有者手动选择升级幅度，发布任务负责计算和提交。

| 使用位置 | 读取方式 | 如何核对 |
| --- | --- | --- |
| Web 工作台 | [Vite 配置](../apps/web/vite.config.ts)把根版本写入 HTML 的 `application-version` 元数据 | 检查 `apps/web/dist/index.html`，或运行 `pnpm test:e2e` |
| MCP 服务 | [服务入口](../packages/mcp/src/server.ts)启动时读取仓库根清单，在初始化握手中返回版本 | 运行 `pnpm --filter @traceroom/mcp test` |

本地拉取升版提交后，重新构建 Web 并重启正在运行的服务。Turbo 将根清单计入缓存，避免复用旧版本的页面。当前 MCP 在工作区内运行，单独复制 `packages/mcp/dist` 会缺少根清单和工作区依赖。

`pnpm test:tools` 校验根版本的 `主版本.次版本.修订号` 格式，并检查私有子包是否重复声明版本。检查只报告问题。场景文件的 `SCHEMA_VERSION`、编辑历史的 `revision` 和 IndexedDB 数据库版本各自独立。

## 6. 手动发布

仓库所有者在 [GitHub Actions](https://github.com/esver-sys/TraceRoom/actions/workflows/browser-tests.yml) 打开 **CI and Release**，点击 **Run workflow**，选中 `main` 和一个升级幅度。确认运行即授权本次升版和生产部署。以下名称是工作流输入，给 PR 添加同名标签没有发布效果。

| 选择 | 计算方式 | 从 `0.1.1` 发布的结果 |
| --- | --- | --- |
| `release:patch` | 修订号加一 | `0.1.2` |
| `release:minor` | 次版本加一，修订号清零 | `0.2.0` |
| `release:major` | 主版本加一，其余清零 | `1.0.0` |

1. 只读检查任务固定手动触发时的提交。[版本脚本](../scripts/release.ts)根据该提交的根清单生成候选版本，在临时工作区运行全量检查。检查失败时远端版本保持不变。
2. 只有发布任务拥有 `contents: write`。它重新检出同一提交，核对候选清单的 Git 对象哈希和远端主分支位置，仅提交根 `package.json`。若 `main` 已前进，任务停止，禁止强推。工作流不创建 Git Tag 或 GitHub Release。
3. [Vercel Git 集成](../vercel.json)仅允许 `main`，通过提交者邮箱和 `TraceRoom-Release: <运行 ID>` 标记筛选发布提交。Vercel 执行 `pnpm check`，成功后发布 `apps/web/dist` 和 `api/` 下的远程 MCP 函数。部署检查根据提交 SHA 查询 Vercel 状态，并核对[正式站点](https://traceroom-one.vercel.app)的版本。修改生产域名时同步更新工作流。

仓库须允许发布任务向 `main` 推送，且发起人的 GitHub 账号须关联对应的 Vercel 项目。提交标记用于过滤构建，仓库写权限仍需单独管理。

**失败与重试**。检查失败时先查看 Actions 日志和 Playwright 报告。若升版提交已推送但上线失败，先按提交 SHA 排查 Vercel，必要时重新部署该提交，再重跑原工作流失败的检查。重跑沿用原运行 ID，不重复升版。再次点击 **Run workflow** 会发起一次新的升版。
