<!-- 职责：在真实环境中演练更新提示与安装/更新链路（TUI 一键更新、Rune Desktop 更新提示）的操作步骤；不写失败根因与实现原理（见 delivery.md 与 superpowers/specs/）。 -->
# 演练更新流程

## 什么时候用

改动了 `update/`、`desktop/update.ts`、`shared/lock.ts` 或安装脚本后，除离线单测外，需要在真实环境核对提示与落位行为：

- 离线覆盖：`node --test tests/update.test.ts tests/update-release.test.ts tests/update-apply.test.ts tests/update-download.test.ts tests/update-tar.test.ts tests/release-asset.test.ts tests/desktop-rune.test.ts`。
- 真实 TUI：一键更新会下载、校验并落位全局插件目录；单元测试覆盖不到宿主文件监听与进程占用。
- 真实 Rune Desktop：更新提示与「复制安装命令 / 打开发布页」对话框由 `Http.FetchAsync`（GitHub API）与 App 数据文件缓存驱动；Rune 不能在运行期覆盖自己的安装目录，落位由安装脚本完成。

## 前提与原则

- 更新提示来自「本机版本 < 最新 Release」，下载地址必须是真实存在的 tag。不要只伪造 `update-check.json` 的 `latest`，否则下载阶段会 404。
- 想测 TUI 一键更新又不发新版：把**临时安装副本**的 `update/version.ts` 版本号降一格（内容仍是当前 HEAD，含改动），装进全局 `plugins/opencode-hud` 后再启动 TUI；测完重跑安装脚本恢复正式版。不要长期保留降级副本。
- Rune Desktop 端更新不会自替换：对话框只展示安装命令与发布页，验证点是提示能出现、弹窗内容正确、复制/打开发布页可用，以及按提示重跑安装脚本并重启后版本更新。
- 当前处于源码模式（`bash scripts/dev-mode.sh on`）时，TUI 一键更新落位的是全局 `plugins/opencode-hud`，不会改变正在加载的仓库源码；要测落位先 `bash scripts/dev-mode.sh off`。

## TUI 一键更新

1. 准备一个版本号低于最新 Release 的安装副本（保留当前 HEAD 的 `update/`、`model/`、`view/` 改动），覆盖到全局插件目录 `<全局配置根>/plugins/opencode-hud/`。
2. 启动 TUI，HUD 应出现更新提示；点击后在弹窗内确认「更新」。
3. 更新完成后核对：
   - 全局目录的 `update/version.ts` 版本等于最新 Release，`tui.tsx`、`index.ts`、`plugin.toml`、`desktop/init.ts` 等入口存在且非空；
   - 更新检查缓存 `pluginDataDir()/update-check.json` 的 `latest` 已清空（`markUpdated`），提示消失；
   - `plugins/` 下没有残留 `.opencode-hud-install-*` 事务容器与 `.opencode-hud.lock` 目录锁。
4. 失败时旧版必须保持完整、目录锁释放、下一次启动仍提示更新；结构性恢复仍走重跑安装脚本。
5. 测完重跑 `install.*`（或确认源码模式）恢复正式版本。

## Rune Desktop 更新提示

1. 用正式安装脚本安装与当前代码一致、版本低于最新 Release 的临时副本（或等待真实新 Release），启动最新版 Desktop 并打开会话 HUD 面板。
2. HUD 顶部应出现 `vX 可用 · 查看更新`；点击弹窗应显示当前/最新版本、平台对应的安装命令（Windows PowerShell 或 bash），「复制安装命令」「打开发布页」「关闭」按钮可用。
3. 复制命令到终端重跑安装脚本，按提示重启 OpenCode Desktop；重新打开 HUD 后版本号应更新为新版，提示消失。
4. Rune 窗口只会在插件自身的 App 数据目录写 `update-check.json` 缓存（成功 24h / 失败冷却 1h），不会写插件安装目录、不会尝试替换目录；若网络失败应静默且保留上次成功版本。

## 注意

- 同一台机器同时只跑一次更新/安装，测试期间不要并行运行安装脚本。
- 不要手工修改已发布 Release 的资产或 `CHANGELOG.md`；发版与资产校验规则见 [delivery.md](delivery.md#发版流程)。
