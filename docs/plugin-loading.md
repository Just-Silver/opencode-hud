<!-- 职责：插件发现/加载规则、开发期热重载与 console 观测；不写：安装/更新/发版协议（见 delivery.md）、UI 与 slot 视觉约束（见 ui-guidelines.md）、配置安装的取舍（见 config-install.md）。 -->

# 插件加载与开发观测

宿主源码在本机 `E:\Code\Projects\Agent\Externals\opencode`（opencode 2.x 工作树，版本以它 `package.json` 为准）。核对宿主 API、slot 跨度、键位、内置 UI 行为时直接读 `packages/tui/src`、`packages/plugin/src`、`packages/client/src`、`packages/schema/src`，**不要先搜网**；文档里引用的 `packages/...` 路径即指这个目录。

## 发现与入口

- 发现器只认 `plugins/`（或 `plugin/`）的**直接子项**：目录型插件的 TUI 入口是 `tui.tsx`。不要再嵌套目录，也不要把 TUI 入口写成直接子 `.tsx` 文件（文件插件只认 `.ts`/`.js`）。
- 运行时包名是 `@opencode/plugin/tui`，**不是**旧的 `@opencode-ai/plugin/tui`（无兼容重映射，改回旧名会直接加载失败）。
- **不要改用 `opencode.json(c)` 的 `plugins` 配置安装**：插件会落进 `node_modules`，peer 依赖带进第二份 Solid 运行时，表现为只画首帧、切一次会话才刷新。原因与上游 issue 见 [config-install.md](config-install.md)。

## 开发期热重载

- 开发时 opencode2 会热重载该插件目录（新增/重命名/删除文件通常无需重启）。
- **热重载按「内容摘要」判新旧，`touch` 改 mtime 不算改动**：只改 mtime 不会触发重新准备模块图。更坑的是多文件中途失败的加载会让宿主停在上一版（模块图里残留旧模块，日志见 `plugin operation failed ... stage=read`），此时**改入口 `tui.tsx` 的内容**（触发重新准备）即可恢复；必要时重启 opencode。改完多文件先跑一次 esbuild，再改入口内容触发重载，能少踩一次。
- 排查加载：`opencode2 plugin list` 只列候选且读 service 缓存，改盘后可能需要 `opencode2 service restart`；真实加载看 `opencode2 api --standalone --print-logs GET /api/plugin` 的 `loading plugin` / `WARN failed to load plugin`。

## 日志与 console

- **TUI 插件没有 `app.log` API**（`ctx.client.app.log` 会崩）。`console.*` 进 OpenTUI 应用内 console 面板，不进 `opencode.log`；`opencode.log` 只有宿主的插件加载器日志。不要新增文件日志。
- 应用内 console 就是 OpenTUI 的 `TerminalConsole` 覆盖层（默认底部 30%、2000 条环形缓冲、`openConsoleOnError: false`），**不会自己弹出**：`ctrl+p` → 搜「Toggle console」（`app.console` 默认无键位，可在 `cli.json` 的 `keybinds` 绑）；面板内 `ctrl+s` 存 `_console_<时间戳>.log` 到 cwd，`ctrl+shift+c`/`ctrl+y` 复制选区。宿主渲染器配置见 `packages/tui/src/app.tsx` 的 `consoleOptions`。
