<!-- 职责：记录两端版本标题的实施步骤；不写：发布流程与 HUD 其他区块的设计。 -->
# HUD 版本标题实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** 在 TUI 和桌面 HUD 中一眼识别当前运行版本。

**Architecture:** 两端在已有根视图中渲染一行标题，直接读取同一个 `VERSION`；不增加状态或修改更新逻辑。

**Tech Stack:** Solid、OpenTUI、桌面 DOM/CSS、Playwright。

**Spec:** [HUD 当前运行版本展示](../specs/2026-12-02-hud-version-design.md)

## 全局约束

- 有更新时提示仍排第一；标题不单独撑起空 HUD，不更改桌面页签或版本号。

## 实施与验收

- [x] 更新 `tests/desktop-browser/run.mjs` 的更新提示用例：正文首行依次验证无更新时 `HUD` / `v${VERSION}`，有更新时提示排第一且版本标题紧随其后，关闭后恢复标题第一；也验证仅更新时标题能显示，关闭后回到空态。先运行浏览器回归确认因缺标题而失败。
- [x] 在 `view/Sidebar.tsx` 和 `desktop/view.ts` 中将版本标题放在更新提示之后；在 `desktop/styles.ts` 使用双端对齐、低强调版本样式，不改变 `hasContent()`。
- [x] 重跑桌面浏览器回归、Node 全量、TUI 打包语法检查及桌面 bundle 构建。检查 TUI 标题位于 `hasContent()` 内，且不会挤动更新条的交互布局。
