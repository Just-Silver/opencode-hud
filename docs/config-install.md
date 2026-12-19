<!-- 职责：解释本插件坚持全局目录安装的宿主约束；不写：通用插件打包教程、安装命令、桌面入口细节。 -->

# 为什么使用目录安装

本插件只支持 [README](../README.md) 的脚本安装。脚本把同一份校验资产装到宿主的全局插件目录，TUI 与 Rune Desktop 都通过本地目录发现相应入口（TUI 的 `tui.tsx`、Server 的 `index.ts` 与 Rune 的根 `plugin.toml`），不需要在宿主配置里添加 `plugins`。

对于依赖 Solid 的 TUI 组件，宿主状态投影、组件与 renderer 要使用**同一份 Solid 运行时**。以前在本地验证过：经 `plugins` 加载的包可以带入自己的 Solid，造成首帧能画出、会话或设置更新却无法触发重绘。即便另一种安装方式可被宿主列出，也不能据此证明响应式生效。保持宿主提供的模块实例，不给插件目录随附 `node_modules`。

Rune Desktop 从本地 opencode 服务的 GUI 插件列表读取 `plugin.toml` 所在目录，并把该目录内源码直接交给 Psychoscript 编译器（零构建）；当前入口与调试方法见 [桌面 HUD](desktop-hud.md)。
