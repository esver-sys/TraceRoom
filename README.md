# TraceRoom · 描间

描间是一款在浏览器里画户型、试摆家具的室内设计工具。你可以在平面图上按厘米调整墙体和门窗，再切到 3D 白描视图，看看沙发是否挡住开门、餐桌旁还剩多少空间。

[打开在线工作台](https://traceroom-one.vercel.app) · [墙体和门窗操作指南](docs/editing.md) · [版本记录](https://github.com/esver-sys/TraceRoom/releases)

| 2D 平面图 | 3D 白描视图 |
| --- | --- |
| ![示范户型的客餐厅、卧室和门窗位置](tests/visual/baselines/viewport.spec.ts/studio-2d.png) | ![同一户型的家具、采光与外墙剖切效果](tests/visual/baselines/viewport.spec.ts/studio-3d.png) |

## 试着改一个房间

1. 打开示范户型，按 `2` 切到平面图。拖动墙端调整房间形状，或从「家具库」选一扇窗，移到墙上单击放置。
2. 拖动家具，在右侧修改尺寸。打开「体检」，检查家具重叠、门窗遮挡和过窄的通道。
3. 按 `3` 切到立体视图，拖动空白处环绕房间。试试更换纸张主题，或导出 PNG 和 SVG 分享方案。

点击「保存」会把方案留在当前浏览器。换设备或清理浏览器数据前，请导出 `.traceroom.json`，之后可重新导入并继续编辑。

## 本地运行

推荐使用 Node.js 24 和 pnpm 11.14.0。在仓库根目录执行以下命令，然后打开 [本地工作台](http://127.0.0.1:5173)。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

画图、摆放家具和内置的本地布局指令都可以直接使用。需要对话式设计时，可配置兼容 OpenAI 的接口。两种[内置 AI 规划](docs/editing.md#内置-ai-规划)都先展示草稿和体检结果，采纳后才修改画布。外部 AI 客户端可通过 [MCP 与本地桥接](docs/architecture.md#34-外部-mcp-与本地桥接)连接画布。

## 进一步了解

- [产品与系统设计](docs/design.md) 介绍设计目标和交互思路。
- [工程架构](docs/architecture.md) 介绍模块分工、测试方法和发布流程。
- [AI 开发规范](AGENTS.md) 说明在本仓库改代码时应遵守的规则。
