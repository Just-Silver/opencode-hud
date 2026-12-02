<!-- 职责：记录版本号移入卡片的实施与验收步骤；不写：发布和更新协议。 -->
# HUD 卡片版本号实施计划

> **For agentic workers:** Use test-driven development and verification before completion.

**目标：** 实现[已确认的卡片内版本设计](../specs/2026-12-02-hud-version-in-card-design.md)，不新增运行时依赖。

- [x] 修改现有桌面回归：检查首卡标题同一行右端仅有当前 `v${VERSION}`；数据变化时从上下文让位到额度、子代理；只有更新提示或全空时无当前版本标签。先验证旧独立行实现会失败。
- [x] 在两端根视图按现有卡片顺序传入展示开关；桌面由卡片标题布局对齐，TUI 在卡片顶边绘制版本，不增加布局行。同步 `docs/ui-guidelines.md`，保留旧设计作为历史。
- [x] 桌面回归 7 项通过；TUI 打包及 37 列 OpenTUI 渲染检查通过；Node 全量 371 项通过、1 项因 Windows 符号链接权限跳过。桌面 bundle 重建成功并核对全局仍指向仓库；实际桌面窗口仍需重启以加载新产物。
