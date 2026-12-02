<!-- 职责：面向用户的安装、更新、卸载说明；不写：开发约束、技术设计、发版流程与内部校验实现（见 docs/README.md）。 -->

# opencode-hud

OpenCode TUI 与 Desktop 的 HUD：上下文占用与 token 构成、已登录订阅的额度、子代理运行监控，以及首字延迟（TTFT）和生成速度。

## 安装

Linux / macOS（bash）：

```bash
curl -fsSL https://raw.githubusercontent.com/Just-Silver/opencode-hud/main/install.sh | bash
```

Windows（PowerShell 7+）：

```powershell
irm https://raw.githubusercontent.com/Just-Silver/opencode-hud/main/install.ps1 | iex
```

脚本会把插件整目录安装到全局插件目录：优先使用 `OPENCODE_CONFIG_DIR`（该值就是配置根本身，不再拼接 `opencode`），否则 `$XDG_CONFIG_HOME/opencode`，最后 `~/.config/opencode`。默认位置：Linux/macOS `~/.config/opencode/plugins/opencode-hud/`，Windows `%USERPROFILE%\.config\opencode\plugins\opencode-hud\`。重启 opencode 生效。

脚本只安装最新正式 Release 的带校验资产：下载归档与同名 `.sha256`，校验通过才解压落地，任何一步失败都不会覆盖现有安装。

包含桌面 HUD 的 Release 使用同一个安装目录与资产，无需额外配置；旧版资产不包含桌面 HUD。OpenCode Desktop 2.4.3 可在会话右侧区域看到固定的 **HUD** 页签，无需从「+」菜单添加。首字和速度显示在输入框上方的原生胶囊；子代理会话没有这个槽位，改在标题行显示。TUI 的位置不变。

安装、更新、卸载共用一把目录锁（`<全局配置根>/plugins/.opencode-hud.lock`）。锁不会自动失效：若安装、卸载或一键更新异常退出留下锁目录，先确认没有 opencode 或安装进程在操作，再手工删除该锁目录后重试。并发操作时拿不到锁的一方会直接失败，不会改动或删除现有安装。

如果安装中断且 HUD 消失，可先重跑安装脚本。要恢复旧版，先关闭 OpenCode 并确认无安装进程，再到同一 `plugins/` 目录检查 `.opencode-hud-install-*/backup`。只有确认目标 `opencode-hud/` 不存在、备份完整时，才把该 `backup` 改回 `plugins/opencode-hud/`。如果目标已存在，不要直接覆盖。

> 若同时还残留改名前的旧目录（`<全局配置根>/plugins/opencode-tui-usage/`），宿主会把它当第二个插件加载，侧栏与性能块会重复渲染；请手工删除该目录后重启。

## 更新

HUD 会自动对比本地版本与 GitHub 最新 Release，有新版本时在 HUD 底部显示黄色提示：**点这行文字即可在弹窗里一键更新**（点 `✕` 则在本次应用运行期间关闭提示）。

一键更新只接受正式版本，取源与校验规则和安装脚本一致，并在目录锁内落位全局插件目录。**Desktop 的更新在退出阶段完成**：点「更新」只做下载与校验，弹窗随后给出「重启」——点它会退出并在退出时替换目录、自动重开，启动即新版（运行期替换会与宿主的文件监听冲突，Windows 上会失败并可能破坏安装，所以不在运行期动安装目录）。TUI 仍是即时更新，成功后点「重启」会退出，随后手动重新运行 `opencode`。也可以直接重跑上面的安装脚本。

> **从 v5.4.6 及更早的 Windows 桌面版升级**：旧版更新器在运行期替换目录，会报 `ENOTEMPTY`/`EPERM` 并可能把安装删成半截，请直接重跑安装脚本（或重新安装），不要点 HUD 的更新提示。

## 卸载

Linux / macOS（bash）：

```bash
curl -fsSL https://raw.githubusercontent.com/Just-Silver/opencode-hud/main/uninstall.sh | bash
```

Windows（PowerShell 7+）：

```powershell
irm https://raw.githubusercontent.com/Just-Silver/opencode-hud/main/uninstall.ps1 | iex
```

卸载按与安装相同的全局配置根定位目标，并清理历史布局残留（`plugins/tui/opencode-hud*`）。某个目录删不掉时（通常是 opencode 仍在运行）会继续清理其余目标，最后提示关闭 opencode 后重试。卸载与安装/更新共用同一把目录锁：拿不到锁会直接失败且**不删除任何目标**，稍后重试即可。改名前的旧目录（`opencode-tui-usage`）不会被脚本删除，需按上面的说明手工清理。插件自己的本地数据目录（更新检查缓存，Windows `%LOCALAPPDATA%\opencode-hud`、macOS `~/Library/Application Support/opencode-hud`、Linux `$XDG_DATA_HOME/opencode-hud` 或 `~/.local/share/opencode-hud`）不会被卸载脚本删除，可手工清理。
