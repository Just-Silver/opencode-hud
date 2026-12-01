<!-- 职责：说明当前桌面 HUD 的宿主入口、双端共享边界、构建与验证方法；不写：用量/性能公式、供应商契约或安装脚本细节。 -->

# OpenCode Desktop HUD

桌面插件在会话右侧注册固定的 **HUD** 页签，无需从菜单添加，不强制打开右栏或覆盖当前页签。首字与速度在输入框上方使用 `ComposerPill`，与宿主任务和待办共享一行。子代理会话不挂这行胶囊，仅该场景回退到 `session.header`。TUI 仍在原位置显示。

2.4.3 的宿主挂载位置、右栏分屏与会话底部面板的区别，见[可点击的位置地图](desktop-plugin-positions.html)。

在「设置 → 常规」开启 `Keep side panel open across sessions`，可让右栏在切换会话时保持展开。这只共享开关状态，不覆盖各会话选中的页签。

## 入口与数据通道

| 入口 / 进程 | 职责 |
| --- | --- |
| `tui.tsx` | 原有 TUI 槽位与本地后端。 |
| `desktop/index.ts` → `gui-experimental.js` | 同一个 CommonJS bundle 分别在桌面窗口和 Electron 主进程加载。窗口通过 `Panel` / `ComposerPill` / `Slot` 和宿主对话框渲染；主进程复用本地更新器。 |
| `index.ts`（Server） | 桌面额度 RPC；在桌面自己的本机服务解析凭据、查询供应商、执行同一额度状态机，仅返回 HUD 展示数据。 |

- 会话与子代理读当前会话所属服务器的 `session.server.data`，使用同一套 `view/hooks/`、`model/` 与 `shared/format.ts`，不靠额外接口重新计算。切换会话按 `session.key` 重建面板交互状态；额度组展开状态与更新关闭状态跨面板重建保留。
- 额度凭据、供应商 HTTP 和 SQLite 不进入桌面窗口。额度 RPC 不接收路径、凭据或 URL；会话连接到其他服务器时，面板仍显示桌面本机订阅额度。RPC 校验先于 JSON 序列化，因此展示数据缺少可选字段时，快照省略字段，不发送 `undefined`。
- 更新通过桌面窗口与主进程之间的 IPC 使用本机文件系统，不开放写盘 RPC。桌面只可安装当前更新检查确认的版本。确认安装时选择是否立即重启；宿主可能在文件替换后重载插件并关闭原对话框，所以安装和重启选择经同一次 IPC 交给主进程。

## 构建与验证

发布脚本在归档暂存目录生成桌面 bundle，与 TUI 和 Server 入口一起分发。用户仍安装同一份经过校验的资产，无需建包、装依赖或配置 `plugins` 字段。桌面主进程只向应用自己的服务器读取 GUI 插件列表，所以本地插件须放在该服务器的**全局**配置根下；不要依赖打开仓库时才存在的项目配置。

开发验证时，把插件目录复制到隔离的全局配置目录，在该副本构建桌面 bundle：

```bash
bash scripts/build-desktop.sh <插件目录副本> <插件目录副本>/gui-experimental.js
```

`opencode.json` 中指向源码绝对路径不会触发构建。若配置已指向本仓库，在仓库根目录执行以下命令；生成物不随 Git 提交，换设备或修改桌面源码后重新构建即可。

```bash
bash scripts/build-desktop.sh .opencode/plugins/opencode-hud .opencode/plugins/opencode-hud/gui-experimental.js
```

仅为验证服务器发现与 RPC 时，可用随 Desktop 分发的 CLI，在隔离的配置、数据和状态目录运行普通 `serve`，显式指定独立回环端口且不加 `--service`。不要启第二个正式 Desktop 来隔离测试：独立界面数据目录并不能阻止它探测真实共享服务。

核对本机宿主 `packages/plugin/src/host.ts`（目录入口）、`packages/plugin/src/gui/registries.ts`（`SlotMap` / `Panel` / `MenuItem`）和 `packages/desktop/src/main/plugin/host.ts`（本机服务与 bundle 读取）；宿主升级后用构建过的同一资产重新验证 Desktop 和 TUI。
