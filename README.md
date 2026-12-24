# TraceRoom · 描间 v0.1.1

> 3D 白描淡彩风格室内户型与布局设计平台（2D 正交建筑平面 ↔ 3D 透视自由视角），基于纯 TypeScript 无头空间内核，原生支持内置 AI 与外部 MCP 实时共创。

## 项目特性（v0.1 MVP）

- **2D 平面 ↔ 3D 白描双相机切换**：2D 态采用正交相机呈现标准建筑 CAD 平面符号（门框、90° 门扇与开启弧线、三线窗）；3D 态采用透视相机支持 360° 自由环绕与俯仰观察、`LineSegments2` 四级线宽、三面明度平涂、按外墙法线自动剖切与伪日光投射色块。
- **参数化白描家具库（`@traceroom/catalog`）**：28 种内置建筑门窗与家具原型，零外部 `.glb` 依赖，支持按厘米自由伸缩并保持真实结构比例。
- **无头空间内核（`@traceroom/core`）**：纯 TS 半边拓扑引擎（自动闭合识房 + T 型墙打断）、8 类附着层级（含台面承托 `surface` 与地面铺装 `floor_mat`）、Command Bus 原子事务撤销栈、确定性空间校验引擎、低 Token 语义摘要与 BOM 算量、无头 SVG 矢量出图。
- **内置 AI 与外部 MCP 共用语义工具集（`@traceroom/mcp`）**：支持免 Key 本地语义规划与 OpenAI 兼容 API 多轮 Tool Calling；外部 MCP Server 支持 `stdio` 接入并附带安全加固（`127.0.0.1` + Origin 校验 + 随机配对 Token）的本地 WebSocket 实时画布桥接。
- **本地优先存储**：基于浏览器 IndexedDB（Dexie.js）离线管理多方案与缩略图，支持 `.traceroom.json`、PNG 与 2D 矢量 SVG 导出。

## v0.2 第二阶段 · 2D 墙体编辑

按 `2` 进入平面视图，使用「选择 / 拖拽」点击墙体的实心部分。高亮墙体两端会显示 A、B，标注为墙体中心线长度。

- **调整位置**。拖墙身沿垂直于墙的方向移动，拖 A 或 B 改变墙长和角度。相邻墙共享同一角点。松手提交一次，Esc 放弃，Ctrl+Z 撤销。
- **精确编辑**。右侧输入长度时固定 A，沿当前方向移动 B。厚度、高度和长度以厘米计。可切换承重标记，选择正背面颜色后点击「应用墙色」，在素纸原木主题的 3D 视图查看。承重标记仅用于方案表达。
- **添加和删除**。属性面板中的门窗按钮只吸附到当前高亮墙。Delete 或「删除墙体」会同时移除这段墙上的门窗并重新识别房间。附着家具保留在原位置，解除与被删墙体的绑定。
- **分割墙体**。例如一扇门中心距 A 点 380 cm，在距 A 点 200 cm 处接入隔墙后，门位于后段，新的中心距为 180 cm。若分割穿过洞口或墙角退让空间不足，请先移动门窗。移动墙体后可在「体检」查看家具冲突。

## v0.2 第一阶段 · 2D 门窗编辑

1. 在「家具库 → 门窗」选择单开平开门、双扇推拉门、标准平开窗或全景落地窗。工作台自动切到 2D。将预览移到目标墙边，吸附后单击放置一次，按 Esc 取消。
2. 点击已有门窗选中，沿原墙拖动。画布上方显示洞口两边到对应墙角的距离。松手提交，Esc 放弃拖动。红框表示当前位置无效，松手后保留原位置。
3. 在「属性参数」修改中心距、宽高或窗台高度，按 Enter 或移出输入框提交，按 Esc 放弃本次数值修改。中心距从面板标出的墙端量到洞口中心，与两侧边距不同。输入步长为 0.5 cm。
4. 单开门可切换内外开和铰链位置。共用墙以面板标出的房间为准，独立墙按墙体正背面区分。2D 开启弧线和空间体检随方向更新。
5. 选中后按 Delete 或 Backspace 删除。Ctrl+Z 撤销，Ctrl+Shift+Z 重做。一次拖动只需撤销一次。

放置使用素材默认尺寸，靠近墙角时自动限制在可用墙段内。调整尺寸时保持中心不动。超出墙体边界、超过墙高、超出素材尺寸范围或与同墙其他洞口重叠的修改不会提交。

## 目录结构

```text
TraceRoom/
├── AGENTS.md              # AI Coding Agent 接手与开发规范（中文）
├── docs/
│   ├── design.md          # 产品与系统设计文档
│   └── architecture.md    # 工程架构文档
├── packages/
│   ├── schema/            # Zod 唯一契约源（Scene DSL / Tool Inputs）
│   ├── catalog/           # 参数化白描家具与纸张主题库
│   ├── core/              # 无头空间内核（拓扑 / 校验 / 摘要 / SVG）
│   ├── renderer/          # Three.js 双相机 2D/3D 白描渲染引擎
│   └── mcp/               # 外部 MCP Server 与本地实时画布桥接
└── apps/
    └── web/               # Vite + React 19 + Tailwind CSS v4 工作台
```

## 快速开始

```bash
# 安装依赖
pnpm install

# 启动 Web 工作台（默认 http://127.0.0.1:5173）
pnpm dev

# 启动外部 MCP 服务并开启本地 WebSocket 实时桥接
pnpm dev:mcp
```

## 工程化门禁命令

提交前运行 `pnpm check:ci`，先执行 `pnpm check` 的以下五项检查，再运行 Playwright。单独排查时可以按需运行。

```bash
pnpm test         # 检查测试目录，运行各包全量测试
pnpm typecheck    # 源码、测试和工程脚本的严格类型检查
pnpm check:arch   # 检查依赖分层和生产代码与测试的隔离
pnpm lint         # Biome 静态检查与格式校验
pnpm build        # 全量编译与 Web 生产构建
```

各包的测试放在与 `src/` 同级的 `tests/` 下。用 `pnpm --filter @traceroom/renderer test` 运行单包，或用以下命令跨包调试。

```bash
pnpm test:unit          # 单元测试
pnpm test:integration   # 集成测试
pnpm test:property      # 属性测试
pnpm test:security      # 安全测试
pnpm test:watch         # 监听变更并重跑相关用例
pnpm test:coverage      # 全量运行并生成 coverage/index.html
pnpm check:tests        # 检查目录、文件命名和包测试脚本
```

### Playwright 浏览器测试

安装项目依赖后在仓库根目录运行。测试自动构建 Web 并在 `127.0.0.1:4173` 启动生产预览，请保持该端口空闲。

```bash
pnpm test:browser:install  # 首次使用或升级 Playwright 后安装配套 Chromium
pnpm check:ci              # 全仓检查和浏览器测试
pnpm test:browser          # 只运行两组浏览器测试
pnpm test:e2e              # 只运行端到端操作
pnpm test:visual           # 只比对画布基线
pnpm test:report           # 打开最近的 HTML 报告
```

视觉基线以 Windows 上的 Chromium 软件渲染结果为准。基线复核与更新流程见[工程架构第 4.2 节](docs/architecture.md#42-playwright-浏览器回归)，新增测试请遵循 [AGENTS.md](AGENTS.md)。

## 推送与自动部署

[GitHub 私有仓库](https://github.com/esver-sys/TraceRoom) 已接入 [Vercel 项目](https://vercel.com/lcoo-ya/traceroom)。仅推送或合并到 `main` 时触发自动检查和[正式站点](https://traceroom-one.vercel.app)部署。其他分支和拉取请求均不运行云端 CI，也不创建预览部署。

[Browser tests 工作流](.github/workflows/browser-tests.yml) 在 `main` 更新后运行 `pnpm check:ci`，在 GitHub Actions 保留测试报告 7 天。它与 Vercel 并行运行，浏览器测试失败不会自动阻止发布。

Vercel 在仓库根目录按 [vercel.json](vercel.json) 安装锁定依赖并执行 `pnpm check`。测试、类型检查、架构检查、Biome 或构建任一步失败，线上版本保持不变。可从 GitHub 提交状态进入对应的 Vercel 构建日志。升级 pnpm 时同步更新 `package.json` 和 `vercel.json` 中的版本。

只发布 `apps/web/dist`。本地 MCP 桥接服务仍需单独运行，默认仅接受本地开发站点的来源。

若提交状态为 `Deployment was blocked`，先查看 Vercel 的拦截原因。如果无法识别提交作者，用 `git config user.email` 检查当前仓库的提交邮箱。在本仓库通过 `git config --local user.email "你的 GitHub 邮箱"` 设置已关联邮箱或 GitHub 提供的隐私邮箱，再推送新提交。
