<!-- 职责：给在本仓库工作的 agent 的入口约束（语言、仓库结构、必跑校验、各子系统的必读入口与关键禁令、发版纪律）；不写：技术细节、设计推导与文件清单（见 docs/README.md）。 -->

# 语言

- 全程中文沟通；`git commit` 信息用中文。

# 仓库速览

- 单一 opencode2 HUD 插件仓库，非 monorepo。**没有根 `package.json` 或 lockfile**；测试用 Node 内建，Rune 桌面插件零构建（`plugin.toml` + 源码直接加载），不引入运行时依赖。
- 唯一插件：`.opencode/plugins/opencode-hud/`。TUI 入口 `tui.tsx`（`Plugin.define id:"opencode-hud"`），注册两个 slot：
  - `sidebar.content` → `view/Sidebar.tsx`（ViewModel：信号/memo/副作用都在这里）
  - `session.composer.top` → `footer.tsx` → `view/PerfFooter.tsx`（首字/速度，输入框正上方一行）
- **宿主源码在本机**：`E:\Code\Projects\Agent\Externals\opencode`（opencode 2.x 工作树，版本以它 `package.json` 为准）。核对宿主 API、slot 跨度、键位、内置 UI 行为时直接读那里，**不要先搜网**；文档里引用的 `packages/...` 路径即指这个目录。
- 目录职责：`model/` = 数据与纯函数；`quota/` = 供应商发现 + 凭据 + 查询；`shared/` = 通用纯函数；`view/` = TUI Solid UI；`view/hooks/` = TUI ViewModel（会话用量 / 子代理 / 额度 / 更新 / 共享秒级时钟）；`view/layout.ts` = 侧边栏几何常量唯一真源；`update/` = 更新检查与一键更新；`desktop/` = Rune 桌面入口、数据适配、声明式 UI 与桌面更新检查；`plugin.toml` = Rune 插件清单。
- **相对导入必须带 `.ts`/`.tsx` 后缀**：TUI、Server 与 Rune 桌面都由宿主逐文件加载；Rune 的相对导入还不能离开插件目录。

# 文档入口

- 所有项目文档（当前口径、参考调研、历史设计/计划、审计）的唯一索引是 [docs/README.md](docs/README.md)。动手前按子系统读对应职责文档；不要只凭本文件的摘要实现。
- 新文档在同一次改动中登记到 `docs/README.md`。`docs/superpowers/specs/`、`docs/superpowers/plans/` 与 `audit-*` 是历史记录，不回填现状；当前事实写职责文档。

# 校验（改完必跑）

- 全量测试：`node --test tests/*.test.ts`（Node ≥23.6 原生 TS strip，零依赖；全部用例须过）。单文件可用 `node --test tests/perf.test.ts`。
- 测试按 `node:test` 写，不要用 `bun test` 代替。
- 打包语法检查（Windows PowerShell；`Done in` 即通过）：

```powershell
npx --yes esbuild .opencode/plugins/opencode-hud/tui.tsx --bundle --platform=node --format=esm --jsx=automatic --jsx-import-source=@opentui/solid --external:@opencode/plugin/tui --external:@opentui/solid --external:solid-js --outfile=$env:TEMP\opencode\tui-bundle-check.js
```

- 没有 lint / typecheck / formatter 配置；TUI 与 Rune 桌面入口都用 esbuild 做语法检查：

```powershell
npx --yes esbuild .opencode/plugins/opencode-hud/desktop/init.ts --bundle --platform=neutral --format=esm --external:@opencode/plugin --external:@opencode/ui --outfile=$env:TEMP\opencode\hud-rune-check.js
node --check $env:TEMP\opencode\hud-rune-check.js
```

- **Rune 桌面读源码、零构建**：`plugin.toml` 的 `entry` 指向 `desktop/init.ts`，改完源码重启/热重载 Desktop 即可。**Rune 会编译插件目录内所有脚本**（包括 TUI/Server 文件），因此插件目录任何脚本都不能用 `import.meta` 或顶层 `await`（`tests/desktop-rune.test.ts` 会拦）；不要再用 `scripts/build-desktop.sh` / `gui-experimental.js`。详见 [desktop-hud.md](docs/desktop-hud.md)。
- CI（`.github/workflows/ci.yml`）与本机判定一致：ubuntu + windows 矩阵，**`# skipped 0` 才算覆盖**，本机跑全量前保证 `bun` 在 PATH。完整门禁与发版校验见 [delivery.md](docs/delivery.md#ci-门禁)。
- 运行冒烟：在本仓库启动 opencode（`.opencode/plugins/` 会被发现），侧边栏不出现 `sidebar.content` 崩溃即基本正常；额度/性能逻辑靠应用内 console 面板观察（panel 打不开见 [plugin-loading.md](docs/plugin-loading.md#日志与-console)）。Rune 桌面用 `opencode-desktop --plugin-dir <插件目录> --plugin-index` 核对加载与贡献点（需契约 1.22 宿主；隔离本机配置用 `RUNE_DIRS_ROOT`），见 [desktop-hud.md](docs/desktop-hud.md#验证)。

# 改动前必读与关键禁令

- **UI（`view/`、`footer.tsx`、`desktop/view.ts`、渲染器）**：先读 [ui-guidelines.md](docs/ui-guidelines.md) 与 [desktop-hud.md](docs/desktop-hud.md)。TUI 两条最易踩的：组件函数体只执行一次，禁止 `const x = props.x` 快照；几何常量只在 `view/layout.ts` 定义，不要用 `onSizeChange` 实测。Rune 桌面用 `view.Memo` 且 version 必须覆盖全部可变输入，只用语义颜色 token。
- **额度（`quota/`、`view/QuotaSection`、渲染器）**：先加载 [.opencode/skills/managing-quota-providers/SKILL.md](.opencode/skills/managing-quota-providers/SKILL.md)，当前规则见 [quota.md](docs/quota.md)。不要往 `QuotaItem` 加 `resetsAt` 之类语义字段；不要把单个供应商逻辑塞进 `QuotaSection`/`bars`。
- **数据口径**：以 [token-accounting.md](docs/token-accounting.md)、[design-performance-footer.md](docs/design-performance-footer.md)、[design-subagent-section.md](docs/design-subagent-section.md) 为准。三条硬禁令：禁止用分页的 `session.message.list()` 聚合会话累计用量；性能只算**已完成**的 assistant 步，不做实时估算；结局只取 `SessionInfo.outcome`（`running === false` 时），**禁止用 `running=false` 推断成功**。
- **插件加载**：发现器只认 `plugins/`（或 `plugin/`）的**直接子项**，目录型插件的 TUI 入口必须是 `tui.tsx`；运行时包名是 `@opencode/plugin/tui`。不要改用 `opencode.json(c)` 的 `plugins` 配置安装。细节见 [plugin-loading.md](docs/plugin-loading.md) 与 [config-install.md](docs/config-install.md)。
- **安装 / 更新**：不得增加任何无校验回退（`git clone`、源码归档、main 下载、下载后执行安装脚本）；**Windows 上禁止用目录改名或整树删除替换插件目录**（会毁安装），TUI 一键更新落位走文件级覆盖；Rune 桌面不自行覆盖安装目录，只提示并由用户重跑安装脚本。协议与失败语义见 [delivery.md](docs/delivery.md)。
- **样式与配色**：TUI 只从 `view/theme.ts` 取色；Rune 桌面只用语义 token（`desktop/view.ts`）。琥珀是强调色，绿色不表示「已跑完」，红色只给真实错误与 ≥85%。完整语义见 [ui-guidelines.md](docs/ui-guidelines.md#配色语义)。

# 发版纪律

- **版本号必须先问用户**：每次发版前用提问工具列出候选版本（沿用 `VERSION` / patch / minor / major），**不得自行决定**；确认后再改 `VERSION`。
- 版本唯一来源是 `update/version.ts` 的 `VERSION`；只发正式版 `vX.Y.Z`，tag 必须落在 `main`。
- **不要手改 `CHANGELOG.md`**；先发 Release、后回推 CHANGELOG；Release 已发布后若只有 changelog job 失败，用 Re-run failed jobs 只重跑它。
- 完整链路（preflight → verify → release → changelog）、资产协议与禁止项见 [delivery.md](docs/delivery.md#发版流程)。

# 文档与注释纪律

- 当前事实、规范与技术结论只在其职责文档维护，其他位置用链接引用，不复制正文。
- 历史文档保留形成时的决策与证据；原始内容有事实错误、矛盾或失效链接时修复，必要时保留更正说明，不篡改历史决策。
- 代码注释只解释「为什么这样写」（不显然的约束、反直觉处理、踩坑的最短提示）；不写来源、迁移/重构缘由、版本变更、任务背景或 review 记录。
- `AGENTS.md` 只放普遍适用的工作约束与入口；具体功能设计、模块实现、技术原理、数据口径、API 细节与踩坑详情归入对应文档。
