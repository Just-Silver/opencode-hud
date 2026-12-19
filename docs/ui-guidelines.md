<!-- 职责：在当前仓库里做界面改动时的硬约束（TUI 的 Solid 响应式/几何/视觉分层/配色语义/门控/渲染器登记/更新提示顺序，以及 Rune 桌面的语义 token 与 memo 约束）；不写：各区块的数据口径（见 token-accounting/design-*）、具体实现细节、历史视觉方案（见 superpowers/specs/2026-11-11-heavy-dashboard-design.md）。 -->

# UI 硬约束

改 `view/`、`footer.tsx`、`desktop/view.ts`、`desktop/init.ts` 或任何渲染器前先读本文；Rune 桌面另见 [desktop-hud.md](desktop-hud.md)。以下带 Solid / 37 列几何的条目针对 TUI；Rune 桌面使用声明式 `ui.*` 与语义 token，不注入 CSS、不使用 Solid。这些规则都来自实际踩坑，不要凭直觉绕过。

## 文案与响应式

- **文案只保留区分含义所需的字**：全 HUD 中标签贴近数值，字段之间的间距大于同一字段内的间距；已有单位足以说明含义时不再重复加标签（如 `tok/s`）。
- **组件函数体只执行一次**：禁止 `const x = props.x` 这类 props 快照；取值放 JSX 表达式，或用惰性 getter（`const pct = () => quotaPct(props.item)`）。额度不显示、上下文进度条不刷新都踩过这个坑。
- **ViewModel 入参传 getter、不传值**（`useSessionStats(() => props.sessionID)`）：hook 在组件体创建时只跑一次，传值等于把会话钉在首帧；slot 的 `render` 回调同样不要解构 props（`render: (props) => <Sidebar sessionID={props.sessionID} />`）。
- 周期性重算的行列表用 `<Index>`（子代理区块）；`<For>` 按引用比较会销毁重建整行，清掉用户选中/滚动。数据只在数据源变化时更新的列表（如 `bars` 的 items）可以用 `<For>`。
- **秒级心跳只喂单个文本节点**：`view/hooks/useClock.ts` 是唯一秒级时钟（引用计数，最后一个消费者卸载即停），倒计时/年龄用「绝对时刻 − now」现算；`rows()` 不许读时钟，否则每秒重建全部额度行、重跑供应商 renderer。

## 几何与视觉

- **宿主侧栏为 42 列，本插件可用 37 列**（`42 − 宿主 padding 4 − scrollbox 预留 1`；常量见 `packages/tui/src/ui/layout.ts` 的 `SESSION_SIDEBAR_WIDTH`，sidebar 只引用）。卡片一圈圆角边框（2 列）+ 左右内边距（2 列）→ 内容 **33 列**；所有几何常量只在 `view/layout.ts` 定义，**不要用 `onSizeChange` 实测**（首帧为 0，会让标题在两种截断宽度间闪）。
- 视觉分层两种底色：`CARD_COLOR`（HUD 连续表面 + 卡片底）→ `RAISED_COLOR`（指标块/运行中任务）。卡片之间的空行也用 `CARD_COLOR`，不要露更暗的间隙（会有「断层」感）。区块用 `DashboardCard`：**一卡一圈 `borderStyle="rounded"` 边框 + 边框内标题（box `title`）**，不要再叠第二层边框/分隔线，也不要在卡片下垫色块。
- 卡片**不做整卡折叠**（折叠后只剩空边框）；区块内折叠（额度分组、子代理详情与历史段）保留。
- 进度条 0% 不渲染填充块：OpenTUI 里 `flexGrow=0` 的 box 仍占 1 格，`ColorBar` 用 `Show when={pct > 0}` 门控。
- 含 CJK/符号的拼接才用 `visualWidth`；`↻`(U+21BB) 实测占 2 列，`charColumns` 已特判。新增符号/emoji 要按终端实际渲染宽度核对。

## 配色语义

- 配色只从 `view/theme.ts` 取（OpenCode Native Pro，固定暗色，不跟随 `ctx.theme`）。琥珀是强调色，给品牌元素与上下文主指标；绿色表示「运行中 / 低占用」等非冲突语义（更新成功等单点结果可用绿），但**同一区块内「正在跑」与「已跑完」不能同色**（子代理区块：运行中绿、已停止黄（含成功）、失败红；运行中/已停止为 0 仍显示，失败为 0 不渲染）；红色只给真实错误与 ≥85%。
- 上下文主指标用 `contextColor`（琥珀，≥85 转红），额度「已用占比」用 `usageColor`（低=绿、≥50 橙、≥85 红）。token 分量色：输入蓝 / 输出紫 / 缓存青绿 / 推理琥珀。
- 状态胶囊的三种暗底（`*_WASH_COLOR`）只用于小面积状态块，不做大面积铺色。

## 门控与内容

- 整个 HUD 由 `Sidebar` 的 `hasContent()` 门控（用量 / 额度 / 子代理 / 更新提示全无时整块不渲染）；三块内容各自独立门控，**额度不得嵌在「有会话用量」里**（新会话还没有 token 时，已登录订阅照样要能看）。更新检查在 `view/hooks/useUpdate.ts`，进程内只跑一次 Promise，横幅随 `hasContent()` 一起卸载也不丢状态。
- 无数据区块整块不渲染（额度为空、供应商不支持、无子代理），不要显示「不支持/无数据」占位。
- TUI 和 Rune 桌面都将当前运行的 `v${VERSION}` 作为低强调文字放在第一张可见数据卡片的标题行右端；不占独立行、不重复写 `HUD`。只有更新提示时不另显示当前版本；更新提示仍排在内容最前。桌面页签名仍为 `HUD`。Rune 桌面的视觉实现约束见 [desktop-hud.md](desktop-hud.md)（语义 token：琥珀强调、绿=运行中/成功/低占用、黄=警告/已停止、红=真实错误与 ≥85%）。见[版本号融入卡片的决策](superpowers/specs/2026-12-02-hud-version-in-card-design.md)。

## 渲染器与宿主边界

- 额度渲染器在 `view/renderers/`：新增展示形态要加 `<name>.tsx`，并在 `registry.ts` 的 `RENDERER_NAMES` 与 `index.ts` 的 `RENDERERS` 各登记一项。不要把单个供应商的专属逻辑塞进 `QuotaSection` 或 `bars`。
- **本插件无法移除宿主内置区块**（slot claim 只能加/替换整条路径）：宿主侧栏的 `Context` 块来自内置插件 `opencode.sidebar.context`。不要为此去 `replace: "sidebar.content"`（会连带吞掉 MCP/Todo 等宿主区块）。
