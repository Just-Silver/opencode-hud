<!-- 职责：本仓库文档总入口与职责索引；不写：具体技术内容、逐文件目录清单、历史变更流水。 -->

# 文档索引

按职责域组织。`AGENTS.md` 只保留工作入口约束与指向这里的链接，不复述本索引内容。

**当前事实**以「当前实现与口径」下的文档和代码为准；`superpowers/specs/`、`superpowers/plans/` 与 `audit-*` 记录形成时的决策、计划与证据，**不代表当前实现**，也不因后续实现变化而回填。

## 当前实现与口径

### 数据与指标

负责各展示数字的取数来源、计算口径与实测边界；不写 UI 布局规范、额度查询实现与安装流程。

- [token-accounting.md](token-accounting.md) — 会话 token 累计与上下文占用的口径、数据来源（含分页陷阱）与宿主 DB 对账。
- [design-performance-footer.md](design-performance-footer.md) — 首字延迟与生成速度的取样守卫、格式化与 TUI 性能行布局；改速度逻辑前必读。
- [design-subagent-section.md](design-subagent-section.md) — 子代理区块的取数、耗时、排序、结局与布局交互（TUI 为主，桌面差异指向 `desktop-hud.md`）。

### 界面

负责响应式、几何、视觉分层与配色等硬约束，以及桌面入口与渲染边界；不写各指标的计算口径与供应商端点。

- [ui-guidelines.md](ui-guidelines.md) — 当前 UI 硬约束：Solid 响应式、37 列几何、视觉分层、配色语义、门控、渲染器登记、标题与更新提示顺序。
- [desktop-hud.md](desktop-hud.md) — Rune 桌面 HUD 的契约入口、数据通道、呈现约束与验证。
- [rune-desktop-gui-plugin.md](rune-desktop-gui-plugin.md) — OpenCode Desktop (Rune) GUI 插件开发参考（契约 1.22）。

### 额度

负责额度契约、供应商发现、凭据解析、刷新状态机与展示口径；单个供应商的端点与实测放在同域的 provider 文档，历史设计留在 `superpowers/specs/`。

- [quota.md](quota.md) — 额度子系统：契约、供应商发现、凭据解析、刷新状态机与区块展示口径。
- [provider-openai-quota.md](provider-openai-quota.md) — OpenAI/ChatGPT 订阅额度的端点、凭据前提、真实响应与复验命令。
- [.opencode/skills/managing-quota-providers/SKILL.md](../.opencode/skills/managing-quota-providers/SKILL.md) — 新增、修改、删除额度供应商的操作流程。

### 交付与维护

负责插件发现/加载、安装/更新/卸载协议、锁与恢复、发版与 CI；不写用户安装命令、桌面 UI 细节与额度逻辑。

- [plugin-loading.md](plugin-loading.md) — 插件发现/加载规则、开发期热重载与 console 观测。
- [delivery.md](delivery.md) — 安装/更新/卸载的资产协议、目录锁与备份、更新检查、发版与 CHANGELOG 回推、CI 门禁。
- [testing-desktop-update.md](testing-desktop-update.md) — 在真实环境演练更新提示、TUI 一键更新与 Rune Desktop 更新引导的操作步骤。
- [config-install.md](config-install.md) — 为什么本插件只支持全局目录安装（配置安装的双 Solid 陷阱）。

## 外部参考

记录外部同类项目的做法、差距与可借鉴清单，不定义本仓库当前实现。

- [reference-opencode-cache-and-tps.md](reference-opencode-cache-and-tps.md) — 外部 TUI 用量/性能插件的设计参考。
- [reference-opencode-quota.md](reference-opencode-quota.md) — 外部 opencode-quota 的行语义、HTTP、凭据与刷新设计参考。
- [reference-multi-provider-quota.md](reference-multi-provider-quota.md) — 多订阅额度展示的同类实现与可借鉴清单。
- [reference-usage-monitor-refresh-cadence.md](reference-usage-monitor-refresh-cadence.md) — 外部用量监控项目的刷新间隔/退避样本。

## 历史设计与计划

- [superpowers/specs/](superpowers/specs/) — 按日期的设计/决策快照（含当时的取舍与验收）。
- [superpowers/plans/](superpowers/plans/) — 按日期的实施计划（含当时的步骤与命令，可能已失效）。
- 审计记录：[2026-11-16](audit-2026-11-16.md)、[2026-12-01](audit-2026-12-01.md) — 覆盖范围、发现、验证证据与当时的用户确认。

## 维护规则

- 新增、删除或迁移文档时，在同一次改动中更新本索引中受影响的条目。
- 当前事实只写在「当前实现与口径」的职责文档中；历史目录不回填现状。
- 代码注释只写不显然的原因/约束；来源、迁移与 review 记录放文档。
