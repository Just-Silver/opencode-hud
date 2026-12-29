<!-- 职责：说明当前 Rune 桌面 HUD 的契约入口、数据通道、呈现约束与验证方法；不写：TUI 布局、用量/性能公式、供应商契约或安装脚本细节。 -->

# OpenCode Desktop（Rune）HUD

桌面端按 OpenCode Desktop（Rune）GUI 插件契约 **1.22** 加载，宿主直接读取插件目录源码，**零构建**：

- 清单在插件根目录 `plugin.toml`：`id = "opencode-hud"`、`entry = "desktop/init.ts"`、`contract = "1.22"`、`capabilities = ["server-rpc", "network"]`。
- 会话侧栏注册固定的 **HUD** 面板（`ctx.AddPanel`，`first` / `fallback`）；首字与速度用 `ComposerPill` 显示在输入框上方，子代理会话不挂胶囊、改为 `session.header` 槽位内的短指标。Rune 的 `PanelSpec` 没有 `pinned`：窗口启动、`Sessions.RoutedChanged` 与面板 `onClose` 后，若当前路由会话的 HUD 面板状态是 `closed`，插件经 `task.defer` 调用 `Layout.OpenPanel("hud", { sessionId, transition: "none" })` 打开；不记忆关闭状态，手动关闭也会立即补开（等同旧版不可关闭的 pinned），切走再回来或重启同样会重新打开（`desktop/auto-open.ts`）。会话已有其它已存页签时使用 `background: true`（只把 HUD 放进页签条，不抢当前选中的页签或展开侧栏），空会话/新会话前台打开；`closedTab` 返回 `null`，补开不写入「最近关闭」。
- 需要宿主实现契约 1.22（`server-rpc` 能力、`ui.progressBar` 等 1.22 API）。更早的 Desktop 会拒绝清单里的新能力或缺少相应节点。
- 旧 Electron Desktop（2.4.3 及更早，`desktop/index.ts` → `gui-experimental.js`、Electron main/IPC 更新）已移除，不再支持。

契约、API 与服务说明见 [Rune 桌面 GUI 插件开发参考](rune-desktop-gui-plugin.md)。

## 入口与模块

| 文件 | 职责 |
| --- | --- |
| `plugin.toml` | Rune 清单：id、版本（与 `update/version.ts` 同步）、入口、能力。 |
| `desktop/init.ts` | 窗口半部：注册面板/胶囊/槽位/更新对话框；信号与定时；`Server.Resource` / `Server.RpcAsync` / `Server.OnEvent` 取数；驱动重绘。 |
| `desktop/data.ts` | 纯适配：把 `/api/session*`、消息、active、agent 响应整理成现有 `model/` 函数期望的形状。 |
| `desktop/auto-open.ts` | 路由会话时若 HUD 页签为 `closed` 则主动打开；宿主调用异常静默放弃。 |
| `desktop/view.ts` | 声明式 `ui.*` 视图；只用宿主语义 token，不注入 CSS，不依赖 Solid。 |
| `desktop/quota.ts` | 额度快照解包（`ServerResponse.json` → RPC `output` → 快照）与 boot/revision 镜像状态机。 |
| `desktop/update.ts` | Rune 端更新检查纯逻辑：GitHub API tag 解析、缓存节流、安装命令与发布页链接。 |
| `index.ts` | Server 入口不变：桌面额度 RPC（`opencode-hud.quota`）。 |
| `tui.tsx` | TUI 入口不变。 |

**Rune 会编译插件目录内的所有脚本，而不只是入口可达模块**：`quota/index.ts` 及 TUI/Server 代码也参与编译（运行期不会被窗口加载）。因此插件目录内任何 `.ts`/`.tsx`/`.js`/`.jsx` 都不能使用 `import.meta` 或顶层 `await`（Psychoscript 解析失败）；`tests/desktop-rune.test.ts` 有静态守卫。额度供应商自动发现因此改为模块求值后启动异步扫描并导出 `quotaReady`，Server/TUI setup await 它后再构造后端。

## 数据通道

- **会话用量与上下文**：`Server.Resource` 读取 `/api/session/:id`（`Session.Info`：累计 `tokens` 聚合列、`revert.messageID`、`model`、`time`）与 `/api/session/:id/message?limit=50&order=desc`（倒序为时间正序后交给 `model/usage.ts`、`model/perf.ts`）。累计用量只取 `SessionInfo.tokens`，上下文取最后一条合资格 assistant，上限用上下文归属步的 `model.providerID/id` 查 `Models.Get(...).contextLimit`（provider+id 优先，缺失 provider 时用 `Models.List()` 按 id 回退），口径见 [Token 统计](token-accounting.md)。
- **子代理**：从当前会话沿 `parentID` 回溯根会话，再用 `/api/session?parentID=<id>&order=desc&limit=100` 逐层 BFS（跟随 `cursor.next`，每层最多 4 页、总节点上限 64）收集整棵家族；运行态取 `/api/session/active` 的 `running` 集合；行组装、排序、计数、折叠复用 `model/subagent.ts`。名称来自 `Models.Get`（模型/供应商）与 `/api/agent`（agent）。TTFT/速度只对运行中与当前可见的已完成行读取 `/api/session/:id/message?limit=20&order=desc`，折叠历史不发起读取；数据口径见 [子代理区块](design-subagent-section.md)。
- **额度**：窗口用 `Server.RpcAsync("opencode-hud.quota", "probe"|"load", input)` 拉取快照，响应体是 `{ output: QuotaSnapshot }`；同时订阅 `Server.OnEvent("rpc.opencode-hud.quota.changed")`，只采纳已由直接响应确认过的 `boot` 的快照。窗口只镜像 `boot/revision`、按 `nextRefreshAt` 安排唤醒并在面板可见时每 60s 兜底探测；凭据、供应商 HTTP 与 SQLite 仍只在 Server 进程。额度分组顺序复用 `orderQuotaProviders`（当前会话 → 运行中子代理在用 → 其他可用）。
- **更新**：Rune 的 `Http.FetchAsync` 跟随重定向且不暴露最终 URL，不能沿用服务端/TUI 的 `releases/latest` 302 `Location`；桌面端优先读 `raw.githubusercontent.com` 上 `main` 的 `.opencode/plugins/opencode-hud/update/version.ts` 的 `VERSION`（不经 GitHub API，避免匿名限流 403），失败再回退 `api.github.com/.../releases/latest` 的 `tag_name`；同样静默失败与 24h 成功 TTL / 1h 失败冷却 / 8s 超时，缓存用 `App.ReadDataFileAsync` / `App.WriteDataFileAsync` 写到插件数据目录的 `update-check.json`。Rune 第三方插件不能自行覆盖安装目录：提示横幅点击后打开对话框，醒目提示“安装完成后必须重启 OpenCode Desktop 才会生效”，显示平台对应安装命令（可复制的折行代码块）与发布页链接，用户运行脚本后重启 Desktop；TUI/Server 的一键更新路径不变。

## 仪表盘呈现

- 颜色只用 Rune 语义 token（`surface-*`、`border-*`、`text-*`、`accent`、`status-*`），并随主题变化：琥珀是强调色；绿色表示运行中/成功/低占用；黄色表示警告/已停止；红色只给真实错误与 ≥85%。上下文百分比低于 50% 走琥珀、≥50% 警告、≥85% 危险；额度已用占比低绿、中黄、高红。规则见 [UI 硬约束](ui-guidelines.md)。
- 与 TUI 相同的门控与文案，桌面差异如下：上下文卡指标写「Token 总量」（TUI 为「总量」）；折叠历史入口写「更早的 N 条 / 收起历史」（TUI 为「还有 N 条已完成」）；子代理计数胶囊带文字「运行中 / 已停止 / 失败」（TUI 胶囊仅圆点 + 数字）；折叠历史展开态为窗口级共享（切换会话保持），TUI 为组件内内存态。其余门控沿用 TUI：无数据区块整块不渲染；更新提示固定在最上方、可关闭；版本号作为低强调文字放在第一张可见数据卡片标题行右端；只有更新提示时不显示版本。面板自身可滚动，布局按 `PanelProps.width` 自适应。
- Rune 契约没有渲染后的 effect/更新钩子：`buildHudData` 在渲染内按本轮运行起点（`time.busy`）把子代理耗时高水位写入内部缓存（不驱动重绘）；`Models.List()` 在同一次 `buildHudData` 内构建 `modelId → providerId` 索引供上下文上限与标签查询复用。
- 上下文卡显示使用率、剩余空间（最低 0）与「已用 / 容量」，Token 明细保留占比，缓存写/推理只在用量大于零时出现。子代理卡常驻全部运行中 + 最近 5 条已完成，历史可展开/收起，卡片始终显示明细；运行中条目耗时每秒刷新，并在面板可见时轮询 active（2s）与家族列表（5s）。面板不可见（`Layout.PanelState("hud") !== "visible"`）时不驱动秒级重绘或轮询，额度唤醒排程（`scheduleQuotaWake`）与刷新入口（`quotaRefresh`）同样直接返回/清除已有唤醒（额度事件仍会更新镜像但不排程）；`ComposerPill` 与 `session.header` 通过会话版本和资源 generation 更新，不依赖面板计时器。
- 资源读取统一走 `desktop/init.ts` 的辅助函数：正常态沿用基础版本；`Server.Resource` 返回 `status === "error"` 时改用叠加 `slow` 轮询代次的重试版本（失败期间随代次变化重试，成功/读取中固定该版本，基础版本变化时复位），正常态不额外请求。`Server.Connected` 重连时调用 `Server.Invalidate("/api/")` 丢弃全部 `/api/` 缓存并 `Fire` 刷新信号（不依赖面板可见性），面板可见时再触发额度刷新。`Sessions.RoutedChanged` 比较 server 标识与 directory 组成的路由键；变化时递增额度请求代次（丢弃在途旧 server 响应，不更新 `quotaBoot`/镜像/不继续 load）、清空 `quotaBoot`、调用 `mirror.reset()`（清空 providers/available/entries/boot/revision/retired/online 并保留 listeners）、清除额度唤醒、`Server.Invalidate("/api/")`、刷新界面，并在面板可见时立即重拉额度。

## 验证

- 全量测试：`node --test tests/*.test.ts`。其中 `tests/desktop-rune.test.ts` 覆盖清单一致性与能力、Rune 可达模块图、整目录脚本兼容约束、API 适配、子代理折叠/性能目标、额度镜像、HUD 自动打开与桌面更新逻辑。
- 桌面入口语法/打包检查（与 CI 相同）：

```bash
npx --yes esbuild@0.28.2 .opencode/plugins/opencode-hud/desktop/init.ts \
  --bundle --platform=neutral --format=esm \
  --external:@opencode/plugin --external:@opencode/ui \
  --outfile="$TEMP/hud-rune-check.js"
node --check "$TEMP/hud-rune-check.js"
```

- 宿主加载冒烟：用实现契约 1.22 的 OpenCode Desktop 以开发目录加载并列出贡献：

```bash
opencode-desktop --plugin-dir <插件目录> --plugin-index
```

  输出应包含 `opencode-hud` 的 `opencode-hud.hud` 面板与 `session.header` 槽位（无 `Not loaded` / 编译错误）。隔离本机配置时可设置 `RUNE_DIRS_ROOT=<临时目录>`（宿主所有数据/配置写入都落在该根下）。`--plugin-hot` 可在保存源码后原地热重载；安装/包插件改动文件会重新触发信任确认，开发用 `--plugin-dir` 不需要信任确认。
- 真实会话交互（面板渲染、额度刷新、输入框胶囊、标题行指标、更新提示对话框）需在最新版 Desktop 中用真实会话验收；本仓库单元测试不启动 GUI 或服务端。

### 源码与全局安装之间切换

```bash
bash scripts/dev-mode.sh on      # 备份全局安装 → 配置指向本仓库，无需构建
bash scripts/dev-mode.sh status  # 只读核对：配置项、全局安装、备份、更新缓存、服务实际 active 源
bash scripts/dev-mode.sh off     # 移除配置项 → 恢复备份 → 清更新检查缓存
```

- Rune 桌面零构建，`on` 不再生成或修改 `gui-experimental.js`；`--restart` 同时重启后台服务。`on` / `off` 幂等。
- 全局旧副本备份到 `<配置根>/backups/`（插件发现目录之外）；每次改配置前另存 `opencode.json.<时间>.bak`。
- 全局 `plugins/opencode-hud/` 与配置中的源码目录同时存在时宿主的发现优先级仍以低版本/全局为准，切换后须核对 `/api/plugin` 只有预期来源；源码模式下 TUI 自更新落位写的是全局安装，不会改变正在加载的仓库源码。
- 脚本只编辑全局 `opencode.json`；只有 `opencode.jsonc` 时不会自动改（会丢注释），需手工加入路径。
