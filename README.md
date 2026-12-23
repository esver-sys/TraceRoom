# TraceRoom · 描间

> 3D 白描淡彩风格室内户型与布局设计平台（2D 正交建筑平面 ↔ 3D 透视自由视角），基于纯 TypeScript 无头空间内核，原生支持内置 AI 与外部 MCP 实时共创。

## 项目特性（v0.1 MVP）

- **2D 平面 ↔ 3D 白描双相机切换**：2D 态采用正交相机呈现标准建筑 CAD 平面符号（门框、90° 门扇与开启弧线、三线窗）；3D 态采用透视相机支持 360° 自由环绕与俯仰观察、`LineSegments2` 四级线宽、三面明度平涂、按外墙法线自动剖切与伪日光投射色块。
- **参数化白描家具库（`@traceroom/catalog`）**：25 种内置建筑门窗与家具原型，零外部 `.glb` 依赖，支持按厘米自由伸缩并保持真实结构比例。
- **无头空间内核（`@traceroom/core`）**：纯 TS 半边拓扑引擎（自动闭合识房 + T 型墙打断）、8 类附着层级（含台面承托 `surface` 与地面铺装 `floor_mat`）、Command Bus 原子事务撤销栈、确定性空间校验引擎、低 Token 语义摘要与 BOM 算量、无头 SVG 矢量出图。
- **内置 AI 与外部 MCP 共用语义工具集（`@traceroom/mcp`）**：支持免 Key 本地语义规划与 OpenAI 兼容 API 多轮 Tool Calling；外部 MCP Server 支持 `stdio` 接入并附带安全加固（`127.0.0.1` + Origin 校验 + 随机配对 Token）的本地 WebSocket 实时画布桥接。
- **本地优先存储**：基于浏览器 IndexedDB（Dexie.js）离线管理多方案与缩略图，支持 `.traceroom.json`、PNG 与 2D 矢量 SVG 导出。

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

```bash
pnpm typecheck    # 全仓严格 TypeScript 类型检查
pnpm test         # 核心单测 + fast-check 属性测试 + MCP 端到端测试
pnpm check:arch   # dependency-cruiser 分层依赖边界检查
pnpm lint         # Biome 静态检查与格式校验
pnpm build        # 全量编译与 Web 生产构建
```
