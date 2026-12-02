<!-- 职责：在真实 Windows Desktop 上演练一次自更新（准备 → 点击 → 核对 → 恢复）的操作步骤；不写失败根因与实现原理（见 specs/2026-12-01-desktop-update-exit-apply-design.md）。 -->
# 演练 Desktop 自更新

## 什么时候用

改动了 `update/`、`desktop/update.ts`、`shared/lock.ts` 等更新链路后，需要在**真实 Desktop**上验证一次「点更新 → 重启 → 落位」。单元测试覆盖不到宿主句柄、热重载与 IPC 这些运行期行为。

## 为什么不能只改检测记录

更新提示来自「本机版本 < 最新 Release」，而下载地址是 `releases/download/<tag>/<asset>`，必须是真实存在的 tag。只伪造 `update-check.json` 里的 `latest` 会在下载阶段 404，测不到落位。

可行且不污染仓库的做法：**把本机安装的*版本号*降一格，内容仍是当前 HEAD（含修复）**。HUD 就会自然提示最新 Release，点进去下载的是真实发布包。

## 步骤

前置：Windows + Desktop、`gh` 已登录、能用 `bash`。

```bash
# 1. 准备（自动：降版本号构建 → 装进全局插件目录 → 清更新检测缓存）
bash scripts/test-desktop-update.sh

# 2. 在 HUD 上点：黄色「发现新版本 vX.Y.Z」→「更新」→ 完成后「重启」
#    （窗口会关闭，退出阶段替换后自动重开）

# 3. 核对
bash scripts/test-desktop-update.sh --verify
```

`--verify` 会打印：最新 Release、已安装版本、`update-apply.json`、事务容器数量、目录锁是否存在，并在版本未到最新时以非零退出。

预期结果：已安装版本 = 最新 Release；`update-apply.json` 为 `{"ok":true,...}`；容器 0；无锁；过程中不应出现 `ENOTEMPTY` / `EPERM`，安装目录不会残缺。

## 失败与恢复

- **更新失败**：安装保持旧版（落位前会整树备份，失败用覆盖还原），`update-apply.json` 记录原因；HUD 下次启动仍会提示更新。
- **想回到官方版本**（不经过更新流程）：
  ```bash
  bash scripts/test-desktop-update.sh --restore
  ```
- 手工核对安装是否与发布包一致：下载同一 tag 的 `opencode-hud-<tag>.tar.gz` 解压后逐文件比对哈希。

## 注意

- 当前处于源码模式（`scripts/dev-mode.sh on`）时先 `bash scripts/dev-mode.sh off`：更新落位写的是全局 `plugins/opencode-hud`，源码模式下实际加载的仍是仓库源码，落位不会生效。
- 脚本只做准备工作；**最后两步必须人点**——那正是被测路径（IPC + 退出落位），脚本代替不了。
- 准备阶段会临时装一个「版本号落后一格」的构建；不测了就 `--restore`，或直接重跑安装脚本。
- 同一台机器同时只跑一次；脚本不动目录锁，测试期间别并行跑安装脚本。
