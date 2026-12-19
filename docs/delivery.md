<!-- 职责：安装/更新/卸载的资产协议、目录锁与备份恢复、更新检查节流、发版与 CHANGELOG 回推流程、CI 门禁；不写：用户安装命令与配置根位置（见 README.md 安装段）、桌面入口与构建（见 desktop-hud.md）、插件发现与热重载（见 plugin-loading.md）。 -->

# 交付链路：安装、更新、卸载与发版

面向用户的操作说明与配置根位置以 [README.md](../README.md) 安装段为准；本文记录维护者需要遵守的协议与失败语义。

## 安装 / 卸载协议

- 面向用户只支持脚本安装：`install.sh` / `install.ps1` 用 `curl` 不跟随跳转读 `releases/latest` 的 `%{http_code} %{redirect_url}`，只接受本仓库正式 tag（`vX.Y.Z`）的 3xx；再取 `.sha256`、有界下载（16 MiB / 120 s）、核对 SHA256、`gzip` 有界解压（64 MiB）、逐 512 字节校验归档头（条目 ≤ 2000）、解压后复核，最后在目录锁内事务式装到 `<全局配置根>/plugins/opencode-hud/`（配置根优先级与默认位置以 [README](../README.md) 安装段为准，实现见 `shared/paths.ts` 的 `globalConfigDir()`）。
- `uninstall.*` 删该目录并清理 hud 旧布局 `plugins/tui/*` 残留。提升后必须读回 stage 里写的安装身份标记才认成功：`mv`/`Move-Item` 落到期间被创建的目录时会静默嵌套并返回 0。
- **没有无校验回退**：不得恢复 `git clone`、`git ls-remote`、tag 源码归档或 main 下载；旧 Release 缺资产即失败。
- **备份保护从移动旧版之前开始**：脚本的退出清理不能删除可能仍含唯一旧版的事务容器。新版通过根身份和入口检查后，或旧版已核验恢复后，才清理本次容器。移动报错时，即使目标存在也要检查备份：目标可能是期间创建的。

## 目录锁

- `<全局配置根>/plugins/.opencode-hud.lock`（目录锁，30 s 等待 / 200 ms 轮询）。Node 用 `mkdirSync`、bash 用 `mkdir`、PowerShell 用 `New-Item`（**不能加 `-Force`**，否则已存在目录也会成功、互斥失效）。
- `owner` 四行 `tool=`/`pid=`/`startedAt=`/`token=`，只有 token 相同的持有者才释放；不按年龄破锁、不扫描/清理 `.opencode-hud-install-*`。
- 安装、更新、卸载共用这一把锁；拿不到锁时安装/卸载直接失败且不改动/不删除目标。崩溃后需人工确认并删除锁目录。

## 旧名兼容已结束

- 源码与脚本不再引用或删除 `plugins/opencode-tui-usage*`，运行时也不删除用户机器上的旧目录。**从 v4.1.x 升级或卸载后，旧目录不会被脚本自动删除；旧副本仍可能被宿主加载并与新安装重复注册相同 slot（侧栏、性能块重复渲染），必须手工删除后重启。** 不要新增按内容探测旧副本或自动清理逻辑。
- 老用户从 v4.1.x 升级时，**旧版更新器按旧子路径 `.opencode/plugins/opencode-tui-usage` 找入口，在 v4.2.0+ 的归档里必然失败**（报「归档中未找到插件入口 tui.tsx」），不会自动迁移；Release 说明必须要求这类用户重跑 `install.*` 并手工删除旧目录。

## 更新检查

- TUI / Server 的更新检查走 `github.com/<repo>/releases/latest` 的 302 `Location`，**不要改 `api.github.com`**（未认证限流 60 次/小时，部分网络直接 403）。节流：成功 TTL 24h / 失败冷却 1h / 超时 8s；缓存写到 `pluginDataDir()/update-check.json`。
- Rune Desktop 的 `Http.FetchAsync` 跟随重定向且不暴露最终 URL，无法读取 302 `Location`；桌面端优先读 `raw.githubusercontent.com` 上 `main` 的 `.opencode/plugins/opencode-hud/update/version.ts` 里的 `VERSION`（不经 `api.github.com`，避免匿名限流 403），失败再回退 `api.github.com/repos/<repo>/releases/latest` 的 `tag_name`，沿用同一套节流常量与 `resolveUpdate` 判定（`update/check.ts`），缓存写到插件自己的 `App` 数据目录 `update-check.json`。失败仍静默并保留上次成功版本。
- **不要改成只读 `api.github.com`**：未认证 60 次/小时，共享出口已实测 403；桌面端 raw 版本源是主路径，API 仅作回退。
- 一键更新是插件自包含（TUI）：取 `.sha256` → 有界下载 → 解压前扫描归档头（与安装脚本同一套规则）→ 目录锁内落位 `globalPluginDir()`；任何校验失败都不触碰现有安装，也不回退源码归档/`git clone`/`main`。**不要改回“下载并执行安装脚本”**：`irm ... | iex` 会被 Windows Defender 判为 `Trojan:Win32/Commando.A!ml`。`child_process` 只用于本地 `tar`（120s 超时、`windowsHide`）。Rune Desktop 不自行安装更新，只在弹窗给出可复制的安装命令与发布页链接，由用户重跑安装脚本并重启 Desktop。
- 「保留旧成功版本」的共享逻辑在 `update/check.ts`；`update/index.ts` 负责 TUI/Server 的磁盘缓存与 `releases/latest` 跳转抓取，`desktop/update.ts` 负责 Rune 端的 raw 版本源解析（API 仅回退）与缓存注入。

## 落位：Windows 与更新约束

- **Windows 上禁止用「目录改名 / 整树删除」替换插件目录**：宿主（服务进程与 TUI 文件监听）对本插件每个源文件的父目录开 `fs.watch`，句柄覆盖子树时改名返回 `EPERM`，删除会让被监听的子目录进入 delete-pending，随后 `rmdir` 报 `ENOTEMPTY`、回滚再写只会 `EPERM`/`EIO`，旧安装被删成半截（历史根因见 [根因与设计](superpowers/specs/2026-12-01-desktop-update-exit-apply-design.md)）。
- `installAtomically` 先试整体改名（TUI 的正常路径），被句柄挡住时**降级为文件级覆盖** `installByOverlay`（不碰目录本身：覆盖/新建/删除文件，入口文件 `plugin.toml` / `index.ts` / `tui.tsx` 最后写，先整树复制备份，落位后按 sha256 复核，失败用同一套覆盖把备份还原）。
- `tests/update-apply.test.ts` 必须保留真实 `fs.watch`（含嵌套目录）的回归用例——没有句柄时 rename 在 CI 上永远成功，会把这条路径测成绿的。
- 旧 Electron 桌面的「退出前应用暂存更新」流程（`stageUpdate` / `applyStagedUpdate` / `pending-update.json`）已随 Electron 入口删除；不要再引入依赖 `before-quit` 或运行期目录改名的桌面更新路径。
- 更新链路的人工核对步骤见 [testing-desktop-update.md](testing-desktop-update.md)。

## 发版流程

- 版本唯一来源：`update/version.ts` 的 `VERSION`（SemVer）；`plugin.toml` 的 `version` 必须与它同步（发布脚本与测试校验）。流程：先由用户确认版本号 → 改 `VERSION` 与 `plugin.toml` → commit 到 `main` → `git tag vX.Y.Z` → `git push origin vX.Y.Z`。**只发正式版 `vX.Y.Z`**（无预发布/构建元数据），tag 必须落在 `main` 上。
- `.github/workflows/release.yml` 的链路固定为 `preflight → verify（复用 ci.yml）→ release → changelog`，workflow 级 `concurrency` 串行且不取消在跑的发布。preflight 校验正式 tag 正则、`VERSION` 精确一致、`git merge-base --is-ancestor` 证明 tag 来自 `main`；verify 就是整条 CI 门禁，**门禁失败不发版**。
- 资产协议：CI 用 `scripts/build-release-asset.sh` 构建 `opencode-hud-vX.Y.Z.tar.gz` + 同名 `.sha256`（可复现、拒绝链接/隐藏条目）；归档直接携带 TUI、Server 与 Rune 桌面源码（`tui.tsx`、`index.ts`、`plugin.toml`、`desktop/**`），不再生成旧 Electron bundle。Linux Bash、Windows PowerShell 都在隔离配置根安装同一份资产（替换下载传输，真实执行校验与落位）。
- Release 按 CI 返回的 artifact ID 取已验证的字节，**不重建**；先以 draft 创建并上传，再从线上 `gh release download` 回读两个资产，用 sidecar 复核归档字节，全部通过才 `gh release edit --draft=false`。已公开的 Release 重跑直接失败「拒绝覆盖资产」；draft 重跑先按本次两个资产名 `gh release delete-asset` 再上传。**禁止 `--clobber` 与 `|| true`**。

## CHANGELOG 回推

- 发布顺序：先发 Release、后回推 `CHANGELOG.md`。回推 job 只允许提交 `CHANGELOG.md`（提交后额外断言 `git diff --name-only origin/main HEAD` 只有它），且每轮 `git fetch origin main` 后都比对 `git show "$TAG:CHANGELOG.md"` 与 `origin/main` 的同名字节，不一致即失败而不是覆盖；连续 3 次失败会明确报「Release 已发布，请手工合并」。
- **不要手改 `CHANGELOG.md`**（发版时会被全量覆盖）。
- **Release 已发布后若只有 changelog job 失败，用 Re-run failed jobs 只重跑它**；整条 workflow 重跑会再次进入 release job，因公开态按设计失败。

## CI 门禁

- `.github/workflows/ci.yml` 的判定标准与本机一致：ubuntu + windows 矩阵；`install/uninstall`、`key`（ubuntu 另加 `release-asset`）分组跑 `--test-reporter=tap` 并断言 `# skipped 0`。
- **skip 不算覆盖**，所以 CI 真实安装 bun（`1.3.14`，`key.test.ts` 的 `bun:sqlite` 用例依赖它）；本机跑全量前也要保证 `bun` 在 PATH。
- `release-asset` 组只在 ubuntu 单独跑并断言 0 skip；Windows 不单独跑该组，由全量测试兜底——Windows 的 PATH 常是 bsdtar，找不到 GNU tar 时该组按设计 skip 并打印原因。
- CI 还会跑：全量 `node --test tests/*.test.ts`、逐个对安装、卸载及两份打包 Bash 脚本执行 `bash -n`、PowerShell Parser 检查 `install.ps1`/`uninstall.ps1`、固定 `esbuild@0.28.2` 打包检查 TUI 与 Rune 桌面入口、`bun build` 冒烟、git-cliff 模板全量渲染。`release.yml` 的 verify 直接复用该 workflow，别另写一套门禁。旧 Electron 的桌面 bundle 冒烟与浏览器回归已删除。
