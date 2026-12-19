<!-- 职责：OpenCode Desktop (Rune) GUI 插件开发参考（契约 1.22）；不写：具体插件迁移计划、仓库流程或发版规则。 -->

# OpenCode Desktop (Rune) GUI 插件开发文档

适用于 OpenCode Desktop（Rust/Rune 版）的 Psychoscript GUI 插件，当前契约版本 **1.22**。Rust 是宿主运行时；插件使用 JavaScript / TypeScript（`.js` / `.jsx` / `.ts` / `.tsx`）+ `plugin.toml`，无需编译即可加载。

## 参考资料（本机位置）

宿主源码：`E:\Code\Projects\Agent\Externals\opencode`。

- 完整 API 参考：`packages/desktop/crates/opencode-plugin-spec/docs/api.md`
- 开发指南：`packages/desktop/crates/opencode-plugin-spec/docs/writing-a-plugin.md`
- 官网文档：`services/site/src/docs/content/build/plugins/gui/index.mdx`
- 类型声明：`packages/desktop/plugins/opencode.d.ts`、`packages/desktop/plugins/types/*.d.ts`
- 清单 schema：`packages/desktop/plugins/plugin.schema.json`
- 示例插件：`packages/desktop/crates/opencode-plugin-spec/samples/`（`session-stats`、`workbench`、`goal`、`wsl-lite`）
- 内置插件：`packages/desktop/plugins/*/`（与外部插件同一契约）
- 脚手架：`packages/desktop/scripts/new-plugin.{ps1,sh,mjs}`
- 宿主实现：`packages/desktop/apps/desktop/src/plugin_host/`、`packages/desktop/crates/opencode-plugin-runtime/src/`

## 插件目录与 `plugin.toml`

一个插件就是一个目录：

```text
my-plugin/
  plugin.toml
  init.ts         # 窗口半部（entry）
  app.js          # 应用半部（可选）
  helpers.ts      # 本地模块
  locales/en.json # 可选：文案
  icons/logo.svg  # 可选：自定义图标
```

```toml
#:schema ../node_modules/@opencode/plugin/gui-experimental/plugin.schema.json
id = "my-plugin"
name = "My Plugin"
version = "1.0.0"
contract = "1.22"
entry = "init.ts"
app = "app.js"                  # 可选
description = "说明"
capabilities = ["network"]      # 按需声明，默认拒绝
os = ["windows", "macos"]       # 可选：限定平台
channels = ["latest"]           # 可选：限定发布通道

[[stores]]
name = "show-spend"             # 声明 Store.Value 使用的持久键
```

- `id`：小写字母、数字、连字符，字母开头。
- `contract`：`MAJOR.MINOR`；1.x 宿主可运行更早的 1.x 插件。
- `entry`：窗口半部入口，默认 `init.js`；路径必须在插件目录内。
- `app`：可选应用半部入口，每个进程运行一次。
- `capabilities`：第三方（安装/包插件）默认拒绝所有特权能力；用到哪些声明哪些，未声明调用会失败。
- `[[stores]]`：持久化 `Store.Value` 的键名。
- `ctx.options`：`opencode.json` 中该插件条目的 `options`，只读，未配置时为 `{}`。

允许读取的文件：`plugin.toml`、`*.js`、`*.jsx`、`*.ts`、`*.tsx`、`*.json`、`*.html`、`*.css`、`*.wgsl`、`icons/**/*.svg`（最多 3 层）。隐藏目录、`node_modules`、指向插件目录外的符号链接不会加载；插件从不加载原生二进制。整个插件目录有大小限制（单文件 2 MiB、总量约 5 MiB）；相对导入不能离开插件目录。

### 安装、发现与信任

| 位置 | 运行方式 |
| --- | --- |
| `opencode-desktop --plugin-dir <目录>` | 单次启动加载一个插件目录或包含多个插件的目录，无需信任确认 |
| `<data>/plugins/<id>/` | 安装插件，首次运行前询问；不能覆盖内置 id |
| `<config>/plugins-override/<id>/` | 覆盖同 id 内置插件，首次运行前询问 |
| 包导出 `"./gui-experimental": "./gui/plugin.toml"` | npm 插件；导出必须直接指向名为 `plugin.toml` 的文件 |
| 本地配置目录 | 没有 `package.json` exports 的本地目录插件，直接读取目录根的 `plugin.toml` |

- Windows 上 `<config>` / `<data>` 默认在 `%APPDATA%\rune-opencode*`，macOS 在 `~/Library/Application Support/rune-opencode*`，Linux 按 XDG。
- 第三方插件按文件 SHA-256 记录授权；文件变化后会重新询问。`--plugin-dir` 的开发插件不需要信任确认。
- `opencode-desktop --plugin-hot`：保存插件文件后原地热重载。
- `opencode-desktop --plugin-index`：列出每个插件的来源、状态与贡献点。
- 设置 → Extensions → Plugins：查看、开启/关闭、Reload。
- Web (`wasm32`) 只运行预编译的内置 `.psbc` 包，不编译 TypeScript，不加载第三方目录。

### 包导出（npm 插件）

```json
{
  "exports": {
    ".": "./src/index.ts",
    "./tui": "./src/tui.tsx",
    "./gui-experimental": "./gui/plugin.toml"
  },
  "files": ["src", "gui"]
}
```

`./gui-experimental` 必须解析到 `plugin.toml`；不再支持旧 Electron `.cjs` bundle，也不存在两种宿主并存模式。

## 模块与上下文

```ts
import plugin from "@opencode/plugin"
import ui from "@opencode/ui"

export default plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server")
  const changed = ctx.CreateSignal()
  // 注册贡献……
})
```

- 普通 `.js` 使用 CommonJS：`require("@opencode/plugin")`、`require("@opencode/ui")`、`module.exports = ...`。
- `.ts` / `.tsx` 支持 ESM `import` / `export default`；`.tsx` 的 JSX 由宿主内嵌转换器降级（`__rune_jsx` / `__rune_frag`），无需预编译。
- 可选内置模块：
  - `@opencode/plugin`：`.contract`、`.defineWindow(setup)`、`.defineApp(setup)`
  - `@opencode/ui`：全部 `ui.*` 节点构造器 + `ui.hex(color)` + `ui.each(items, key, version, build)`
  - `@rune/signal`：`.new()` 创建脚本信号
- 全局 `task`：`.spawn(fn, ...args)`、`.defer(fn)`、`.delay(seconds, fn)`、`.wait(seconds?)`、`.cancel(handle)`。

### 两个半部

| 半部 | 定义 | 运行频率 | 用途 |
| --- | --- | --- | --- |
| Window | `plugin.defineWindow(setup)` | 每个窗口一次 | 面板、槽位、菜单、胶囊、对话框、命令、图形/着色器 |
| App | `plugin.defineApp(setup)` | 每个进程一次，先于窗口半部 | 进程、服务端来源、原生菜单栏、共享状态、退出前清理 |

`ctx` 共有成员：`id`、`half`、`contract`、`options`、`CreateSignal()`、`services`、`GetService(name)`、`Disposing`（信号，参数为 `"quit" | "reload" | "disable" | "window-close"`）、`FocusChanged`（仅窗口半部）。
窗口半部另有：`CreateEditor(initial?)`、`BindHotState(save, load)`、全部窗口贡献方法。
应用半部另有：`AddMenubarItem`、`AddServerSource`、`AddMcpTool`。

两个半部通过 `Contracts.Provide(id, value)` / `Contracts.Use(id)` 共享值。

## 声明式 UI

渲染函数（`render`、`label`、`show`、`match` 以及对话框/弹出层渲染等）**必须同步且无副作用**：读取数据、返回新的 `UiNode` 树，不修改已有节点。

`render` 的第一个参数是 `View`：

```ts
interface View {
  readonly dark: boolean
  readonly reducedMotion: boolean
  Memo(key: string, version: MemoVersion, build: () => UiNode | null | undefined): UiNode | null
  Handler(callback: UiHandler): UiHandler
}
```

- `view.Memo(key, version, build)`：`version` 相等时直接复用上次子树，不执行 JS。`key` 在同一次渲染中必须唯一；`version` 必须覆盖 build 读取的全部可变数据。
- 事件回调可用 `view.Handler(fn)` 包裹（也接受普通函数）；回调可以 `async`。

```ts
ctx.AddPanel({
  id: "main",
  title: "Session stats",
  render: (view, props) => {
    const session = Sessions.Get(props.sessionId)
    const version = `${props.sessionId}:${session?.version ?? 0}:${changed.Version()}:${props.width}`
    return view.Memo("panel", version, () =>
      ui.col({ w: "full", h: "full", fill: "bg-base", pad: 16, gap: 12 }, [
        ui.text("Context tokens", { size: 12, color: "text-weak" }),
        ui.metric({ value: total, text: format.int(total), weight: "semibold" }),
        ui.button({
          text: "Compact",
          size: "small",
          onPress: view.Handler(() => Commands.Run("session.compact")),
        }),
      ]),
    )
  },
})
```

### 布局节点

`ui.box`、`ui.row`、`ui.col`、`ui.frame`。常用属性（完整定义见 `opencode.d.ts` 的 `UiBoxProps` / `UiFrameProps`）：

- 尺寸：`w`、`h`（数字或 `"full"` 等 `UiSize`）、`minW`/`minH`/`maxW`/`maxH`、`grow`、`shrink`、`aspect`、`cols`
- 间距：`pad`、`px`/`py`/`pt`/`pr`/`pb`/`pl`、`m`/`mx`/`my`/`mt`/`mr`/`mb`/`ml`、`gap`
- 对齐：`align`、`justify`、`center`、`wrap`
- 外观：`fill`、`hover`、`press`、`selected`、`border`、`borderWidth`、`radius`、`corners`、`shadow`、`opacity`、`clip`、`outline`
- 滚动：`scrollY`、`scrollX`、`stickBottom`、`dragAxis`、`onScroll`
- 交互：`focusable`、`disabled`、`onPress`、`onHover`、`onDrag`、`onMiddlePress`、`menuTrigger`、`hoverGroup`
- 定位/动效：`pin`、`offset`、`scale`、`rotate`、`origin`、`pressScale`、`pressOffset`、`bounce`、`animation`
- 无障碍/提示：`role`、`label`、`help`、`helpSide`、`helpOpen`、`dir`

`ui.frame` 与 `ui.box` 的区别：`box`/`row`/`col` 的边框内嵌绘制、不占布局空间；`frame` 的边框占布局空间（类似 CSS border-box），并支持 `borderSides`、`stickyTop`、`onFileDrop`。

`ui.spacer()` 占满剩余空间；`ui.divider()` 为 1px 分隔线。

### 内容与控件节点

- `ui.text(content, props?, ...args?)`：文本；props 含 `size`、`weight`、`color`、`mono`、`truncate`、`noWrap`、`wrap`、`align`、`selectable`、`py` 等。`content` 中的 `{1}`、`{2}` 由后续 args 填充。
- `ui.rich(items, props?)`：带样式/链接的行内富文本。
- `ui.icon(name, props?)`：内置图标名或插件自定义图标（置于 `icons/<name>.svg`，引用为 `<plugin-id>:<name>` 或本插件内 `<name>`）。
- `ui.image({ src?, image?, ... }, fallback?)`：宿主图片缓存；`Images.Load` 管理加载。
- `ui.canvas(props, children?)`：GPU 2D 矢量图形（圆、弧、线、折线、多边形、圆角矩形、SVG path），支持渐变、虚线、指针/滚轮回调；适合进度环、自定义条形图。
- `ui.progressBar({ value, max, tone, height, indeterminate, label })`：主题化线性进度条。
- `ui.progressCircle`、`ui.loader`、`ui.shimmer`、`ui.metric`、`ui.badge`、`ui.pill`、`ui.keybind`
- `ui.button({ text, icon, variant, size, disabled, loading, pressed, onPress, autofocus, focusReturn, label, help })`
- `ui.iconButton({ icon, label, variant, size, disabled, pressed, expanded, color, keybind, help, onPress, autofocus, focusReturn })`
- `ui.field({ editor, placeholder, size, invalid, secure, disabled, readOnly, multiline, mono, lineNumbers, variant, icon, clearable, focusDown, keys, onSubmit, onPaste, ... })`：`editor` 来自 `ctx.CreateEditor()`。
- `ui.select({ value, options, onChange, placeholder, disabled, ... })`：选项为 `{ value, label }[]`；受控。
- `ui.switch`、`ui.checkbox`、`ui.radio`、`ui.segmented`、`ui.tabs`
- `ui.listbox` + `ui.option`
- `ui.collapsible`、`ui.slider`、`ui.table`、`ui.tree`、`ui.chart`
- `ui.tooltip(props, [trigger, content?])`、`ui.flyoutRow`、`ui.dialogHeader`
- `ui.dragItem` / `ui.dropZone`、`ui.splitPane`
- 原生/重型节点：`ui.markdown`、`ui.virtualList`、`ui.codeView`、`ui.diffView`、`ui.fileTree`、`ui.terminalSurface`、`ui.browserSurface`、`ui.terminalTabLabel`、`ui.embeds`、`ui.officePages`、`ui.officeSheet`、`ui.genUi`、`ui.perfChart`、`ui.panelSidebar`、`ui.openInButton`

长列表使用 `ui.virtualList`，0 基索引，只构建可见行：

```ts
ui.virtualList({
  key: "rows",
  w: "full",
  grow: 1,
  count: rows.length,
  estimatedRowHeight: 28,
  version,
  rowKey: (index) => rows[index].id,
  renderRow: (index) => ui.row(
    { key: `row-${rows[index].id}`, w: "full", h: 28, px: 8, align: "center", gap: 8, radius: 4, hover: "surface-hover", onPress: view.Handler(() => open(rows[index])) },
    [ui.text(rows[index].label, { truncate: true, shrink: true })],
  ),
})
```

`ui.each(items, key, version, build)` 用于普通列表的按项 memo 化：`key`/`version` 可传字段名或函数，项的 key 会成为节点的 key。

### 语义颜色 token

颜色参数 `Color` 使用语义 token（完整表见 `api.md#semantic-tokens`），例如：

- 背景：`bg-base`、`bg-weak`、`bg-strong`
- 表面：`surface-1`、`surface-2`、`surface-3`、`surface-4`、`surface-hover`、`surface-press`、`surface-selected`、`surface-inverse`
- 边框：`border-weak`、`border-base`、`border-strong`、`border-selected` 等
- 文本：`text-strong`、`text-base`、`text-weak`、`text-muted`、`text-link`、`text-accent` 等
- 图标：`icon-weak`、`icon-base`、`icon-strong` 等
- 状态：`status-success`、`status-warning`、`status-danger`、`status-info` 等

不要写死颜色；确需固定色时用 `ui.hex("#RRGGBB")`，但它不会跟随主题。

## 状态、重绘与异步

宿主无法观察到普通 JS 变量赋值。改变任何渲染会读取的数据后，要让宿主重绘：

```ts
const changed = ctx.CreateSignal()
let title = ""
function setTitle(next: string) {
  if (title === next) return
  title = next
  changed.Fire() // 触发重绘，并递增 changed.Version()
}
// 渲染中把 changed.Version() 放进 view.Memo 的 version
```

- 信号也可用 `@rune/signal` 的 `new()` 创建；`ctx.CreateSignal()` 返回 `ScriptSignal`：`Fire()`、`Version()`。
- 贡献点方法如 `.Refresh()` 也能请求重绘。
- `ctx.CreateEditor(initial?)` 返回宿主管理的 `Editor`：`Text()`、`SetText(text)`、`Insert(text)`、`Version()`、`Focus()`、`Blur()`、`SelectAll()`、`Selection()`/`SetSelection()`（UTF-8）、`SelectionUtf16()`/`SetSelectionUtf16()`（UTF-16）等。输入变化时把 `editor.Version()` 纳入渲染版本；输入控件用 `ui.field({ editor })`。
- `ctx.BindHotState(save, load)` 在热重载时保存/恢复普通对象。

### 事件与等待

- 每个事件源（服务信号）提供 `.Connect(handler)`、`.Once(handler)`、`.Wait()`（返回 Promise）；连接在半部销毁时自动断开。
- 方法名以 `Async` 结尾的返回 Promise；在 `async` 回调、`task.spawn` 或信号回调里 `await`。
- `setTimeout` / `setInterval`（及 `clearTimeout` / `clearInterval`）在契约 1.22 的 `opencode.d.ts` 声明中由宿主帧时钟提供；等待、轮询与延时仍优先用 `await task.wait(seconds)`、`task.delay(seconds, fn)`、`task.delay` 循环或 `task.spawn(async () => { while (...) { await task.wait(1); ... } })`。取消用 `task.cancel(handle)` 或 `ctx.Disposing.Connect(...)`。
- `task.delay` / `task.wait` 等待时不占 CPU；不要在渲染回调里调用。
- 经典异步加载与防竞态：

```ts
let attempt = 0
let state: { tag: "idle" | "loading" | "ready" | "error"; items: Item[]; error?: string } = { tag: "idle", items: [] }
const changed = ctx.CreateSignal()

function load(query: string, scope: { server: string; directory: string }) {
  const mine = ++attempt
  state = { tag: "loading", items: state.items }
  changed.Fire()
  task.spawn(async () => {
    const res = await Server.RequestAsync(
      "GET",
      `/api/find?q=${encodeURIComponent(query)}`,
      undefined,
      { server: scope.server, directory: scope.directory },
    )
    if (mine !== attempt) return // 过期响应
    state = res.ok
      ? { tag: "ready", items: res.json ?? [] }
      : { tag: "error", items: [], error: res.error ?? `HTTP ${res.status}` }
    changed.Fire()
  })
}
```

## 贡献点

每个 `ctx.Add*` 调用返回一个 `Contribution` 句柄；半部卸载/重载时宿主自动撤回；也可手动 `.Withdraw()`。渲染回调必须同步；事件/命令处理器可 `async`。

| 方法 | 半部 | 说明 | 规格类型 |
| --- | --- | --- | --- |
| `AddCommand` | window | 命令面板项、可选快捷键与斜杠命令 | `CommandSpec` |
| `AddPanel` | window | 会话侧栏面板页签 | `PanelSpec` |
| `AddSetting` | window | 设置页插件行 | `SettingSpec` |
| `AddSettingsPage` | window | 设置页或宿主设置页内分区 | `SettingsPageSpec` |
| `AddMenuItem` | window | 应用内菜单项（6 种菜单） | `MenuItemSpec` |
| `AddMenubarItem` | app | 原生菜单栏项 | `MenubarItemSpec` |
| `AddLinkHandler` | window | 处理本地链接 | `LinkHandlerSpec` |
| `AddTitlebarItem` | window | 标题栏末尾按钮 | `TitlebarItemSpec` |
| `AddComposerPill` | window | 输入框上方胶囊 | `ComposerPillSpec` |
| `AddCodeBlock` / `AddCodeBlockAction` | window | 代码围栏渲染器/操作按钮 | `CodeBlockSpec` / `CodeBlockActionSpec` |
| `AddSlot` | window | 向 19 个 shell 槽位填充内容 | `SlotSpec` |
| `AddTheme` | window | 自定义颜色主题 | `ThemeSpec` |
| `AddFileViewer` | window | 按扩展名显示文件 | `FileViewerSpec` |
| `AddServerSource` | window, app | 注册服务器来源（需 `servers`） | `ServerSourceSpec` |
| `AddDialog` | window | 模态对话框（`Dialog.Open` 打开） | `DialogSpec` |
| `AddPopover` | window | 弹出层（`Popover.Open` 打开） | `PopoverSpec` |
| `AddMcpTool` | window, app | 客户端 MCP 工具 | `McpToolSpec` |
| `AddWindow` | window | 浮动/辅助 Rune 窗口（需 `windows`） | `WindowSpec` |
| `AddMentionProvider` | window | `@` 提及提供者（同步） | `MentionProviderSpec` |

### Panel

```ts
interface PanelSpec {
  id: string
  title: string
  description?: string
  icon?: IconName
  order?: number
  wide?: boolean
  width?: number              // 侧栏宽度（点）
  transient?: boolean
  launcher?: boolean          // 是否出现在 + 菜单/新页签视图，默认 true
  first?: boolean             // 页签排在前面
  fallback?: boolean          // 关闭当前页签时选中它
  mobile?: PanelMobileView
  enabled?: boolean | ((sessionId: string) => boolean)
  pane?: PanelPane            // 默认 "side"
  closed?: ClosedTab
  isWide?: () => boolean
  tabTitle?: (sessionId: string) => string
  list?: (sessionId: string, open: string[]) => PanelTab[]   // 实例面板
  render: (view: View, props: PanelProps) => UiNode | null | undefined
  label?, onClose?, onFocus?, closedTab?, restore?
}
```

`PanelProps` 提供 `sessionId`、`directory`、`instance`、`active`、`placement`（`"side"` 或 `"mobile"`）、`width`、`height`、`drawer`、`pane`、`compact`。面板渲染应按 `width`/`height` 自适应，不依赖媒体查询。

### 槽位与菜单

19 个 `SlotName`：

- 窗口 chrome：`window.top`、`window.bottom`、`window.right`、`window.overlay`、`titlebar.end`
- 侧栏与首页：`sidebar.header`、`sidebar.section`、`sidebar.footer`、`home.main`、`new-session.composer.after`
- 会话与面板：`session.header`、`session.location.menu`、`session.panel.end`、`session.panel.new`、`session.panel.new.list`、`session.message.footer`、`session.message.menu`
- 输入框：`composer.before`、`composer.toolbar`

6 个 `MenuName`：`session.panel`、`session.row`、`session.message`、`composer.add`、`server.add`、`server.row`。

```ts
ctx.AddSlot({
  id: "header-action",
  at: "session.header",
  render: (view, props) => props.active
    ? ui.tooltip({ help: "打开面板", side: "bottom" }, [
        ui.iconButton({
          key: "open-panel",
          icon: "window-analytics",
          label: "打开面板",
          size: "small",
          onPress: view.Handler(() => Layout.OpenPanel("main", { sessionId: props.sessionId })),
        }),
      ])
    : null,
})

ctx.AddMenuItem({
  id: "main",
  menu: "session.panel",
  title: "My panel",
  icon: "window-analytics",
  opened: (sessionId) => Layout.PanelState("main", sessionId) !== "closed",
  run: (sessionId) => Layout.OpenPanel("main", sessionId ? { sessionId } : undefined),
})
```

### ComposerPill

```ts
ctx.AddComposerPill({
  id: "status",
  order: 10,
  show: (props) => ({ label: "OK", icon: "circle-check", tone: "success", title: "详情" }), // 同步；无内容返回 null/undefined
  renderMenu: (view, props) => view.Memo("menu", version, () => ui.col({ gap: 8 }, [/* 节点 */])),
  // run?: (props) => void   // 无菜单时点击行为
})
```

`show` 每次渲染/更新会被调用，必须同步且便宜；不要在 `show` 中发请求或做重计算。

### 命令

```ts
ctx.AddCommand({
  id: "open",
  title: "My plugin: Toggle panel",
  description: "说明",
  keywords: "…",
  section: "session",
  bind: "mod+shift+s",
  slash: { name: "myslash", arguments: true },
  requiresSession: true,
  enabled: () => true,
  hidden: () => false,
  run: (input?: string) => { Layout.TogglePanel("main"); },
})
```

`run` 返回 `false` 可拒绝该按键（按键继续传递）；其他返回值视为已处理。

### 对话框、弹出层与快捷输入

- 自定义模态框：

```ts
ctx.AddDialog({
  id: "confirm-leave",
  title: "未保存的更改",
  size: "large",
  render: (view, props) => ui.frame({ w: "full", gap: 12, p: 16, focusReturn: true }, [
    ui.dialogHeader({ title: "未保存的更改" }),
    ui.text(String(props.data?.message ?? "")),
    ui.row({ justify: "end", gap: 8 }, [
      ui.button({ text: "继续编辑", size: "small", variant: "neutral", autofocus: true, onPress: view.Handler(() => Dialog.Close()) }),
      ui.button({ text: "保存", size: "small", variant: "contrast", onPress: view.Handler(async () => { await save(); Dialog.Close() }) }),
    ]),
  ]),
})
// Dialog.Open("confirm-leave", { message: "…" })
```

- 宿主便捷确认/提示（无自定义布局）：

```ts
const ok = await Dialog.ConfirmAsync({ title: "清除覆盖？", body: "恢复到原生模型选择", label: "清除" })
const text = await Dialog.PromptAsync({ title: "名称", placeholder: "…" })
await Dialog.AlertAsync({ title: "保存失败", body: "…" })
const choice = await Dialog.SelectAsync({ title: "选择", options: [{ value: "a", label: "A" }] })
```

- 弹出层：`ctx.AddPopover({ id, title?, width?, render })`，用 `Popover.Open({ id, anchorKey?, x?, y?, data? })` 或 `ui.flyoutRow` 打开；`Popover.Close()` / `IsOpen(id)`。
- 菜单：`Menu.OpenAsync({ anchorKey?, x?, y?, items })`，支持 `icon`、`shortcut`、`keybind`、`detail`、`checked`、`danger`、`enabled`、`children` 子菜单。
- 标题栏：`ctx.AddTitlebarItem({ id, label?, title?, icon?, show?, run?, alwaysInTitlebar?, ... })`。

## 服务

用 `ctx.GetService("Name")` 或 `ctx.services.Name` 获取。方法与字段完整定义见 `api.md#services` 与 `opencode.d.ts`。

### 会话与模型

- **Sessions**：`Get(sessionId, server?)`、`List({ server?, directory? })`、`Routed()`、`Open()`、`Changed`、`RoutedChanged`。
  `Session` 字段：`id`、`serverId`、`directory`、`title`、`parentId?`、`projectId?`、`agent?`、`variant?`、`busy`、`status?`、`version`、`messagesVersion`、`messages?`、`cost`、`usage?`、`usageProviderId?`、`usageModelId?`、`usageMessageId?`、`usageCreated?`、`providerId?`、`modelId?`、`created?`、`updated?`、`windowStart?`、`lastErrorStatus?`。
- **Models**：`List()` → `ModelEntry[]`（`providerId`、`modelId`、`name`、`providerName?`、`integration?`、`free`、`paid`）；`Get(providerId, modelId)` → `ModelInfo`（`providerName?`、`modelName?`、`contextLimit?`、`outputLimit?`、`paid?`）；`Changed`。
  `Models.SetBadges` / `Models.SetGoUsage` 可向模型选择器发布插件徽标/额度（仅窗口半部）。
- **Timeline**：`Turns(sessionId?)`、`ActiveMessage()`。

### Server、请求与事件

- `Server.RequestAsync(method, path, body?, options?)`：`options` 含 `{ server?, directory?, headers?, timeout? }`；返回 `{ ok, status, json?, text, error? }`。需用于 POST/PUT/DELETE 或无需缓存的 GET。
- `Server.Resource(path, version, items?, options?)`：同步缓存的 GET；状态 `status`（`loading`/`ready`/`error`）、`json`、`items`、`generation` 等。版本变化才会重新请求；只能在渲染/读上下文里同步读取，不要在回调里等它。`items: true` 时列表数据在 `items` 中，`json` 是其余字段。
- `Server.RpcAsync(rpcId, method, input?, options?)`：调用服务端插件 RPC（`POST /api/rpc/<rpcId>/<method>`），需要 `server-rpc` 或 `server-write`。`options.directory` 作为请求 location。
- `Server.OnEvent(prefix, { server?, allServers? })`：返回 `Signal<[ServerEvent]>`；事件形状 `{ type, data, serverId, server?, directory? }`。事件的 `data` 形状由服务端事件发送方决定。
- `Server.EncodeUri(text)`、`Server.Invalidate(prefix)`、`Server.IsLive()`、`Server.IsLocal()`、`Server.CanWrite()`、`Server.Version()`、`Server.Connected`、`Server.OnEvent(...).Connect(...)`。
- `Servers.List()`、`Servers.Current()`、`Servers.Health(key)`、`Servers.Endpoint(key?)`、`Servers.Changed`。`Servers.Connect` 需要 `servers`。

服务端 HTTP API 的路径与参数按 OpenCode 服务端契约使用（例如 location 定向常用 `?location[directory]=...`；实际字段以服务端 OpenAPI / 内置插件实现为准），`ServerRequestOptions.directory` 会随请求发送 location。`Server.RpcAsync` 的 `input` 是 RPC 方法入参本身，不要额外包一层 `{ input }`。

### 窗口布局、命令与导航

- **Layout**：`OpenPanel(panelId, { sessionId?, instance?, background?, transition?, mode?, pane? })`、`TogglePanel`、`ClosePanel`、`HidePanel`、`PanelState(panelId, sessionId?)`、`StoredPanels(sessionId?)`、`SideWidth()`、`ResizeSide(width)`、`SetPanelCompact(panelId, compact)`、`OpenSettings(pageId?)`、`Narrow()`、`RegionOpen(sessionId?)`、`RegionFocused()`、`Focus(key)`、`NewDraft`/`OpenDraft`/`OpenProject`。
- **Tabs**：`List()`、`Open(spec?)`、`Focus(tabId)`、`Close(tabId)`、`Move(tabId, index)`、`Changed`。
- **Commands**：`Run(commandId, input?)`、`Keybind(commandId)`。非特权插件只能给自身命令传 `input`；宿主导航类命令多数无需额外能力；`session.undo`/`session.redo`/`session.compact`/`prompt.stop` 需要 `server-write`。
- **Links**：`Open(link)`、`Exists(link)`。
- **Theme**：`Current()`、`IsDark()`、`Resolve(color)`、`Font(family)`、`Scheme()`、`SetScheme(scheme)`、`Changed`。
- **App**：`Version`、`Channel`、`Platform`、`Commit?`、`Locale()`、`Arg(name)`、`LogsDir()`、`DownloadsDir()`、`ReducedMotion()`、`ReducedMotionChanged`、`Announce(message, politeness?)`、`LocaleChanged`、`CliCommand()`、`HostWindowCount()`、`PluginOptions()`、`PluginDataDir()`、`TempDir()`、`ReadDataFileAsync` / `ReadDataBytesAsync` / `WriteDataFileAsync` / `ListDataDirAsync` / `DeleteDataFileAsync`（受限在插件数据目录或临时目录内，有 64 MiB 总配额）、`SetBadge(count?)`、`BeforeQuit`、`HostWindowClosed`、`Route()`、`RouteChanged`、`VisibilityChanged`。
- **System**：`Now()`、`UtcOffset(ms)`、`CopyText(text)`、`OpenExternal(url)`、`Reveal(path)`、`FreePort()`、`RandomId()`、`OpenPath(path)`、`ClipboardTextAsync()`（需 `clipboard-read`）、`ClipboardImageAsync()`。
- **Notifications**：`Notify(spec)`。
- **Workspace**：`ReadFileAsync`、`WriteFileAsync`、`ReadBytesAsync`、`ListDirAsync`、`StatAsync`、`SearchFilesAsync`、`PickFileAsync`、`PickDirectoryAsync`、`SaveDownloadAsync`、`SaveFileAsAsync`、`OpenFile`、`OpenDocument`、`OpenTree`、`OpenInApps`、`OpenIn`、`Relative`、`WatchPath`、`FileChanged`、`Removed` 等（写入/删除/重命名等需 `workspace-write`；路径严格限制在工作区内）。
- **Http**：`FetchAsync(request)`（需 `network`）；**Process**：`Spawn(spec)` / `RunAsync(spec)`（需 `process`）；**WebSocket**：`Connect(url, opts)`（需 `network`）。
- **Dialog**：`Open`/`Close`/`IsOpen`/`AnyOpen`、`ConfirmAsync`/`AlertAsync`/`PromptAsync`/`SelectAsync`。
- **Popover**：`Open`/`Toggle`/`Close`/`IsOpen`。
- **Menu**：`OpenAsync(spec)`。
- **Toast**：`Show(spec)`、`Info(title, description?)`、`Success`、`Error`。
- **Store**：`Value(name, default)`（全局，写盘）、`SessionValue(name, default)`（按会话保存，保留最近 50 个会话）、`Memory(name, initial)`（仅内存，热重载保留）。
  `StoreValue`：`Get()`、`Set(value)`、`Version()`、`Changed`。
- **Contracts**：`Provide(id, value)`、`Use(id)`（返回 `Live`：`Get()`、`State()`、`Generation()`、`Changed`、`Version()`）、`Register(registryId, item)`、`List(registryId)`、`RegistryChanged(registryId)`、`Summary()`。
- **Plugins**：`ListAsync(dir?)`、`CheckUpdatesAsync(target?)`、`UpdateAsync(targets)`（后两者仅内置插件）。
- **Updater**（仅内置插件）：`State()`、`CheckAsync()`、`InstallAsync()`、`StateChanged`。
- **I18n**：`T(key, args?)`、`Has`、`Locale`、`Direction`、`Plural`、`Number`、`Date`、`RelativeTime`、`RelativeDay`、`List`、`Changed`。插件文案放在 `locales/<lang>.json`（扁平 key，支持 `{{name}}` 与 `key.one`/`key.other` 复数）。
- 其他：`Terminal`、`Browser`（`embeds`）、`Diff`、`Composer`、`Office`、`Diagnostics`、`Power`、`Qr`、`Images`、`Video`、`Audio`、`Embeds`、`Windows`、`Shaders`、`Secrets`、`Askpass`（详见 `api.md#services`）。

### 能力（Capabilities）

| 能力 | 允许 |
| --- | --- |
| `process` | 启动本地子进程 |
| `network` | 外部 HTTP/WebSocket |
| `workspace-write` | 写入、重命名、删除工作区文件 |
| `terminal` | 创建/控制工作区终端（高影响） |
| `server-write` | 变更服务端请求；`Commands.Run` 的 `session.undo`/`redo`/`compact`/`prompt.stop`；隐含 `server-rpc`（高影响） |
| `server-rpc` | 通过 `Server.RpcAsync` 调用服务端插件 RPC |
| `servers` | 注册服务器来源、切换服务器 |
| `secrets` | 读写系统密钥链凭据 |
| `embeds` | 嵌入式网页、浏览器页签 |
| `windows` | 辅助插件窗口 |
| `microphone` | 捕获麦克风 |
| `clipboard-read` | 读取剪贴板文本/图片 |
| `power` | 保持屏幕/系统唤醒 |
| `shaders` | 自定义 WGSL 片元着色器与整窗 `Shaders.SetWindowFilter("window", ...)`（高影响） |

能力必须在 `plugin.toml` 声明；第三方插件默认拒绝未声明能力。

## 构建与类型

### 零构建

桌面端直接加载 `.js` / `.ts` / `.tsx` 插件目录：TypeScript 类型擦除、JSX 转换由宿主内嵌完成。无需在插件目录运行 build。

- 允许纯 `.js` 使用 CommonJS；`.ts`/`.tsx` 支持 ESM 或 CommonJS。
- 不支持在窗口半部直接 `import` npm 包（除非打包进插件单文件且外部化宿主模块）；`node_modules` 不会被加载。
- 相对导入必须位于插件目录内，使用实际文件扩展名（`.ts`/`.tsx`/`.js`）。

### 预打包（可选）

若使用 npm 依赖或想把多文件打成一个入口：

```sh
esbuild src/gui.ts --bundle --format=cjs --target=es2021 \
  --external:@opencode/* --external:@rune/* --outfile=gui/init.js
```

- 每个文件保持 < 2 MiB，目标 ES2021（避免 `#private` 字段和 `static {}`）。
- `@opencode/plugin`、`@opencode/ui`、`@rune/ui` 保持 external。
- 不要把循环对象传过宿主边界；避免 `Symbol()` key、`Proxy`、ES5 降级的辅助类。

### 类型检查

- 插件包 `@opencode/plugin/gui-experimental` 提供 `opencode.d.ts`、`types/plugin.d.ts`、`types/ui.d.ts`、`tsconfig.json`、`plugin.schema.json`。
- 在插件目录添加：

```json
// gui/tsconfig.json
{ "extends": "@opencode/plugin/gui-experimental/tsconfig.json" }
```

- 该基础配置启用 `strict`、`checkJs`、`ES2021`、`jsx: react`（`__rune_jsx`）、`allowJs`；全局契约类型在 `opencode.d.ts` 中可见。`.js` 中可用 JSDoc（`@type`、`@param`、`@import`）获得检查。
- `plugin.toml` 的 `#:schema` 指向 `plugin.schema.json` 可获得 TOML 编辑器校验。

## 与旧 Electron API 的对应关系

| 旧 Electron (`@opencode/plugin/gui`) | Rune 桌面 |
| --- | --- |
| `Plugin.define(...)` | `plugin.defineWindow`（`entry`）+ 可选 `plugin.defineApp`（`app`） |
| `Registry.define` / `ctx.add` / `ctx.list` | `Contracts.Register` / `Contracts.List` / `Contracts.RegistryChanged` |
| `Slot` / `Panel` / `Command` | `ctx.AddSlot` / `ctx.AddPanel` / `ctx.AddCommand` |
| `MenuItem` / `MenubarItem` | `ctx.AddMenuItem` / `ctx.AddMenubarItem` |
| `TitlebarItem` / `ComposerPill` | `ctx.AddTitlebarItem` / `ctx.AddComposerPill` |
| `CodeBlock` / `SettingsPage` | `ctx.AddCodeBlock` / `ctx.AddSettingsPage` |
| `LinkHandler` / `Server` / `Theme` | `ctx.AddLinkHandler` / `ctx.AddServerSource` / `ctx.AddTheme` |
| `FileViewer` | `ctx.AddFileViewer` |
| `Style`（CSS 注入） | 语义 token、`ui.frame`、`ui.canvas`、`ColorMatrix` 滤镜、WGSL `Shaders` |
| `Ipc.define` | `app` 半部 + `Contracts.Provide` / `Contracts.Use` |
| `ctx.embeds` / `ctx.use(Browser)` | `Embeds` / `Contracts.Use("browser")` |
| `ctx.dialogs` / `toast` / `attention` | `Dialog` / `Toast` / `Notifications` / `App.SetBadge` |
| `ctx.storage` | `Store.Value` / `Store.SessionValue` / `Store.Memory` / `App.*DataFileAsync` |
| `ctx.desktop` / `screen.*` | `App` / `System` / `Windows.Displays` / `Windows.ParentBounds` / `Theme.Scheme` |
| `./gui-experimental`（`.cjs`） | 指向 `./gui/plugin.toml`（或本地目录根 `plugin.toml`） |

## 运行时约束与常见错误

- 渲染中做异步/副作用：渲染回调必须同步，副作用放到事件处理器或 `task.spawn`。
- 改了变量但没 `Fire()`，或 `view.Memo` 的 `version` 漏掉某个输入：界面不刷新或显示旧值。
- `ui.field` 未传 `editor`（必须 `ctx.CreateEditor()`），或未把 `editor.Version()` 放进 version。
- 在渲染中使用 `setTimeout` / `setInterval` 或做副作用（请求、文件访问）：渲染必须同步且无副作用；`fetch` / `fs` / `document` / `window` 等浏览器/Node 全局在窗口半部不存在，网络用 `Http.FetchAsync`。
- 把 `@opencode/plugin/gui`、Solid、`@opencode/client`、`@opentui/*` 或 Node 内置模块导入进窗口半部。
- 声明缺失的能力（`server-rpc`、`network` 等）导致调用失败；或为不必要功能声明高影响能力。
- 在 `Server.RpcAsync` 的 `input` 里再包一层 `{ input: ... }`；服务端 RPC 的 `input` 就是方法入参，location 通过 `options.directory` 或请求查询参数传递。
- 把 `Server.Resource` 的结果当同步加载保证：它可能仍处于加载中；根据 `status` 显示加载/失败/空态，并用版本触发重读。
- 忘记处理过期异步响应：切换会话/目录/服务器/面板后旧请求返回，必须用代数或绑定键丢弃。
- 忽略 `ctx.Disposing`：定时任务、订阅和外部资源在重载/关闭后仍存在。
- 插件文件变化后未重新信任：安装/包插件按 SHA-256 授权，改动文件会再次弹信任提示；开发用 `--plugin-dir`。
