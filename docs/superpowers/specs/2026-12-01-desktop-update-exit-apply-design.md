<!-- 职责：记录 Desktop 自更新在 Windows 上的失败根因、退出阶段落位设计与验收证据；不写：下载校验/归档扫描/目录锁的实现细节（见 docs/delivery.md 与 update/ 源码）。 -->
# Desktop 自更新：Windows 根因与退出阶段落位（2026-12-01）

## 现象

Desktop HUD 点「更新」必现失败，弹窗原文：

```
更新失败：ENOTEMPTY, Directory not empty:
'C:\Users\13178\.config\opencode\plugins\opencode-hud': 旧版本已备份到
C:\Users\13178\.config\opencode\plugins\.opencode-hud-install-XXXX\backup，
但恢复失败：EPERM, Permission denied:
'C:\Users\13178\.config\opencode\plugins\opencode-hud'
```

失败后安装目录被删成半截（`update/`、`view/` 消失，`model/` 变成不可访问的幽灵目录），必须重装。

## 复现（Desktop 主进程内）

在被宿主加载并监听的全局插件目录上，于 Electron main 里执行旧的 `installAtomically` 全流程，逐步骤记录结果：

```
rename-live-to-backup → EPERM
copy-live-to-backup   → OK
rm-live               → ENOTEMPTY, Directory not empty: '...\plugins\opencode-hud'
restore-rm-live       → EPERM, Permission denied
restore-copy-backup   → EIO 拒绝访问 '...\opencode-hud\model'
live-after            → desktop,footer.tsx,gui-experimental.js,index.ts,model,quota,shared
```

同一份代码在宿主句柄过期（刚替换过 / 服务重启前）时能成功——这就是「有时行、有时不行」的来源。

## 根因

1. 宿主（后台服务进程）对插件每个源文件的**父目录**开 `fs.watch`：`model/`、`quota/`、`view/`、`shared/`、`desktop/` 与插件根目录都被句柄覆盖（`watcher subscribe ... type=file`）。
2. 子孙有打开的句柄时，`rename(插件目录 → 备份)` 必然 **EPERM**。
3. 降级路径 `rmSync(插件目录, { recursive: true })`：文件删得掉，但被监听的子目录进入 Windows 的 **delete-pending**（名字仍在、打不开），最后 `rmdir(插件目录)` 报 **ENOTEMPTY**，此时目录已经被删了一半。
4. 回滚再 `rmSync` → **EPERM**（delete-pending 打不开），`cpSync(备份 → 目录)` → **EIO 拒绝访问**（写不进 delete-pending 子目录）→ 回滚不可能成功，旧安装被毁。
5. 目录一消失，宿主立即重新订阅失败（服务日志 `watcher callback failed ... EPERM, watch`）并触发 `plugin.updated` → main 重新列插件 → 热重载本插件 main 实例。

**与版本号无关**：`update/apply.ts` 在 v5.4.4→v5.4.6 逐字节相同（只改了 `version.ts` 与 UI）。决定成败的是宿主监听是否新鲜；一旦留下 delete-pending 幽灵目录，后续每次都会失败，直到宿主释放句柄。

**与 TUI 的差异**：TUI 的替换由 TUI 进程自己执行，没有「第三方常驻服务进程持句柄 + main 重新列插件/热重载」这条组合；Desktop 的替换发生在 Electron main，句柄却在后台服务进程里。

## 设计

- **运行期**（`desktop/update.ts`）：只做校验、下载、归档扫描、解压、复核，然后把新树复制到 `plugins/.opencode-hud-install-XXXX/stage`，不触碰安装目录；待办写入 `pluginDataDir()/pending-update.json`（跨越 main 实例热重载）。
- **退出阶段**（`app.on("before-quit")`）：同步读取待办 → `applyStagedUpdate`：同步目录锁（`withDirLockSync`，拿不到立即失败、不等待）→ 整树复制备份 → **逐文件覆盖**（`installByOverlay`，不 rename、不删目录）→ 按 sha256 校验 → 失败用备份覆盖回去。成功后清理容器，`restart` 为真则 `app.relaunch()`。
- **落位原语**（`update/apply.ts`）：`treeDigests` / `overlayTree` / `sameTree` / `installByOverlay`。入口文件（`gui-experimental.js`、`index.ts`、`tui.tsx`）最后写，避免中间态被宿主当成新版本加载；内容已一致的文件跳过，让回滚不会去碰只读/被占用的旧文件；旧版独有**文件**删除，**目录**保留（删目录正是失败来源）。
- **TUI 不变**：`installAtomically` 仍先走 rename 事务；rename 被句柄挡住时降级为同一套文件覆盖（原来的「删目录再改名」被移除，因为它会在失败时毁安装）。
- **失败口径**：运行期只暂存时不清更新提示（`installUpdate` 仅在真正落位后 `markUpdated`）；退出时应用失败写 `update-apply.json` 并保留旧版，下次启动继续提示。

## 排除的方案

- 目录 rename / 整树删除：运行期必失败且会毁安装（上证据）。
- 运行期文件覆盖后直接生效：替换会让宿主热重载插件 main 实例，打断正在返回的安装 IPC，用户会看到假失败。
- 退出后由独立 helper 替换并停服务：后台服务默认随应用退出继续运行（`lifecycle/background-notice`），仍需停用服务与跨平台脚本，收益低于成本。

## 验收

- `node --test tests/*.test.ts`：370 通过 / 0 失败 / 1 跳过（Windows 无 GNU tar 的 release-asset 组，按设计跳过）。
- 新增 `tests/update-staged.test.ts`：暂存不动安装目录；落位不依赖 rename；写入失败按备份逐字节还原；待办标记在暂存缺失时失效。
- `tests/update-apply.test.ts`：降级替换在写入失败时完整还原；真实 `fs.watch` 句柄下仍能完成替换。
- 实机（真实全局安装目录，宿主持续监听）：
  - `stageUpdate` + `applyStagedUpdate` → `{"ok":true}`（251ms），安装目录与新版本逐字节一致，容器与锁均已清理；
  - 伪造写入失败（只读 `tui.tsx`）→ `{"ok":false,"message":"EPERM..."}`，安装目录逐字节未变，容器已清理。
