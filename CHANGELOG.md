# Changelog

本仓库所有重要变更记录于此，格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [6.0.3](https://github.com/Just-Silver/opencode-hud/compare/v6.0.2...v6.0.3) - 2026-12-29


### 修复

- 子代理耗时改按本轮运行起点计时并发布 6.0.3
## [6.0.2](https://github.com/Just-Silver/opencode-hud/compare/v6.0.1...v6.0.2) - 2026-12-19


### 修复

- 修复更新弹窗命令溢出与更新检查 403，发布 6.0.2
## [6.0.1](https://github.com/Just-Silver/opencode-hud/compare/v6.0.0...v6.0.1) - 2026-12-19


### 新功能

- 无 HUD 的会话自动打开面板并发布 6.0.1
## [6.0.0](https://github.com/Just-Silver/opencode-hud/compare/v5.4.8...v6.0.0) - 2026-12-19


### 新功能

- 桌面 HUD 重写为 Rune 契约 1.22 插件并发布 6.0.0（破坏性变更）

### 杂项

- **dev** 增加源码模式切换脚本与开发流程说明
## [5.4.8](https://github.com/Just-Silver/opencode-hud/compare/v5.4.7...v5.4.8) - 2026-12-02


### 其他

- 移除桌面上下文状态提示

### 文档

- **update** 增加桌面自更新演练脚本与操作说明
- 收敛项目文档职责与维护入口

### 新功能

- 在首张数据卡片右侧显示 HUD 版本

### 杂项

- 发布 v5.4.8（v4.1.x 用户需重跑安装脚本并手工删除 opencode-tui-usage 旧目录；Windows 桌面 v5.4.6 及更早版本需重跑安装脚本）
## [5.4.7](https://github.com/Just-Silver/opencode-hud/compare/v5.4.6...v5.4.7) - 2026-12-01


### 修复

- **update** 修复桌面自更新失败与回滚毁安装（≤5.4.6 需重跑 install.*）
## [5.4.6](https://github.com/Just-Silver/opencode-hud/compare/v5.4.5...v5.4.6) - 2026-12-01


### 修复

- 更新提示移到 HUD 内容顶部，发布 v5.4.6
## [5.4.5](https://github.com/Just-Silver/opencode-hud/compare/v5.4.4...v5.4.5) - 2026-12-01


### 修复

- 改进安装与桌面 HUD 稳定性，发布 v5.4.5
## [5.4.4](https://github.com/Just-Silver/opencode-hud/compare/v5.4.3...v5.4.4) - 2026-12-01


### 修复

- 修复桌面额度编码与面板滚动

### 新功能

- 适配 OpenCode Desktop HUD 并清理废弃实验
- **desktop** 升级桌面仪表盘并发布 v5.4.4
## [5.4.3](https://github.com/Just-Silver/opencode-hud/compare/v5.4.2...v5.4.3) - 2026-11-27


### 修复

- **perf** 将 TTFT 和速度左对齐
## [5.4.2](https://github.com/Just-Silver/opencode-hud/compare/v5.4.1...v5.4.2) - 2026-11-25


### 回滚

- **release** 移除 Release 说明的升级须知追加机制

### 新功能

- **perf** 性能行迁到输入框上方并按分隔线右对齐
## [5.4.1](https://github.com/Just-Silver/opencode-hud/compare/v5.4.0...v5.4.1) - 2026-11-18


### CI

- **release** 按 tag 前置版本级升级须知

### 修复

- **update** Windows 宿主持有插件目录句柄时改用复制备份替换
## [5.4.0](https://github.com/Just-Silver/opencode-hud/compare/v5.3.0...v5.4.0) - 2026-11-18


### 新功能

- **subagent** 运行中卡片补充 agent/模型/供应商与缓存率
## [5.3.0](https://github.com/Just-Silver/opencode-hud/compare/v5.2.0...v5.3.0) - 2026-11-16


### 修复

- **hud** ViewModel 入参改 getter，修复 props 快照导致的会话不刷新
- Windows 下 tar 改用相对路径并修正 CI 编码与清理

### 文档

- 同步 HUD 约束（胶囊配色、getter 入参、计数定宽）

### 新功能

- **hud** Token 缩写增加 B 档（十亿），并处理 999.9M 进位降格
- 落实全项目审计决策并发布 5.3.0

### 样式

- **hud** 子代理卡片头计数去掉文字标签，只留状态灯与数字
- **hud** 子代理计数改为状态胶囊（灯 + 状态暗底 + 3 位定宽数字）
## [5.2.0](https://github.com/Just-Silver/opencode-hud/compare/v5.1.0...v5.2.0) - 2026-11-15


### 修复

- **hud** 额度请求开始时立即通知，让「更新中」能被看到

### 新功能

- **hud** 额度组头改为下次刷新倒计时，并加秒级 UI 心跳

### 杂项

- 版本号更新到 v5.2.0
## [5.1.0](https://github.com/Just-Silver/opencode-hud/compare/v5.0.0...v5.1.0) - 2026-11-12


### 修复

- **hud** 子代理表尾不再被高度裁成空行，合计正常显示
- **hud** 子代理收起上移与额度新鲜度落定即撤销

### 文档

- 额度重置提示改为相对剩余时长的设计与计划
- 明确额度重置提示是查询时刻快照

### 新功能

- **hud** 子代理运行中常驻行增加首字与速度（TTL / tok/s）
- 额度重置提示改为相对剩余时长
- 数据年龄以 0m 起步，登记额度重置口径文档
- **hud** 子代理 Task Inspector 双列展开详情（v5.1.0）

### 样式

- **hud** 取消卡片之间的空行间隔，卡片直接相邻
- **hud** 去掉卡片底部内边距，消除卡内多余空行
- **hud** 合计消耗移到子代理卡片头右端，紧邻运行/停止计数
- **hud** 额度已用占比的低档配色改为绿色
- **hud** 子代理运行中绿色、已停止黄色，竖线与计数同色
- **hud** Tok/s 与首字同色，收起不再触发文本选区
## [5.0.0](https://github.com/Just-Silver/opencode-hud/compare/v4.4.0...v5.0.0) - 2026-11-11


### 修复

- **hud** 额度加载只对已注册供应商发起，缺失凭据日志按刷新间隔节流
- **hud** 修正额度组点击收起、探测缓存与折叠摘要
- **hud** 额度区块改为紧凑排布，去掉组头与条目间的空行

### 文档

- 多订阅额度的调研、设计与实施计划
- 同步多订阅额度区块的展示口径与设计状态

### 新功能

- **quota** 供应商注册表提供启用清单与显示名
- **quota** 多订阅排序、折叠摘要与展开判定纯函数
- **hud** 额度区块展示全部已登录订阅并支持逐组展开
- **hud** 侧栏重做为 OpenCode Native Pro 重型仪表盘
## [4.4.0](https://github.com/Just-Silver/opencode-hud/compare/v4.3.1...v4.4.0) - 2026-11-10


### 新功能

- 接入 OpenAI/ChatGPT 订阅额度查询

### 杂项

- 发布 4.4.0
## [4.3.1](https://github.com/Just-Silver/opencode-hud/compare/v4.3.0...v4.3.1) - 2026-11-04


### 修复

- 修正 DB 凭据选取并加固额度请求与刷新策略

### 文档

- 新增 opencode-quota 参考并更新额度行为说明

### 杂项

- 发布 v4.3.1
## [4.3.0](https://github.com/Just-Silver/opencode-hud/compare/v4.2.0...v4.3.0) - 2026-11-01


### 修复

- 补全性能消息的 streamed 时间字段

### 文档

- 子代理展开行首字与速度规格
- 子代理首字与速度实现计划
- 修正子代理性能的口径与文档矛盾

### 新功能

- 子代理行携带首字与速度样本
- 子代理展开时按需读取首字与速度
- 子代理展开行显示首字与速度

### 杂项

- 发布 v4.3.0

### 重构

- 抽取首字与速度的共用格式化
## [4.2.0](https://github.com/Just-Silver/opencode-hud/compare/v4.1.0...v4.2.0) - 2026-10-27


### 文档

- 同步 AGENTS.md 的测试用例数（134）
- TODO 记录 v4.6.0 清理改名迁移保护

### 杂项

- 发布 v4.2.0（更名 opencode-hud + 安装脚本修正）

### 重构

- 插件更名为 opencode-hud
## [4.1.0](https://github.com/Just-Silver/opencode-hud/compare/v4.0.1...v4.1.0) - 2026-10-26


### 其他

- 同步更新文档

### 文档

- 重写 AGENTS.md 为可扫读的 agent 指南

### 新功能

- 子代理区块默认只常驻最近 5 条已完成（v4.1.0）
## [4.0.1](https://github.com/Just-Silver/opencode-hud/compare/v4.0.0...v4.0.1) - 2026-10-22


### 文档

- 补充 DeepSeek Harness 的 TPS 口径与已知误差

### 新功能

- 速度守卫改为增量跨度下限（去掉 1000 tok/s 上限）

### 杂项

- 发布 v4.0.1
## [4.0.0](https://github.com/Just-Silver/opencode-hud/compare/v3.2.0...v4.0.0) - 2026-10-21


### 文档

- 补回 v3.2.0 的详细变更记录（git-cliff 覆盖了手写内容）
## [3.1.1](https://github.com/Just-Silver/opencode-hud/compare/v3.1.0...v3.1.1) - 2026-10-20


### 修复

- 侧边栏用量改取宿主会话聚合列（v3.1.1）
## [3.1.0](https://github.com/Just-Silver/opencode-hud/compare/v3.0.0...v3.1.0) - 2026-10-19


### 其他

- 子代理区块与性能块（v3.1.0）

### 文档

- 新增「额度供应商管理」技能（新增/修改/删除标准流程）

### 新功能

- 新增子代理区块与性能块（v3.1.0）
## [3.0.0](https://github.com/Just-Silver/opencode-hud/compare/v2.4.0...v3.0.0) - 2026-10-12


### 新功能

- 额度展示改为数据驱动 + 共享渲染器层（供应商自选渲染形态）（破坏性变更）
## [2.4.0](https://github.com/Just-Silver/opencode-hud/compare/v2.3.1...v2.4.0) - 2026-10-12


### 修复

- 额度凭据支持 Console 登录（OAuth）与 integration 映射

### 新功能

- 额度行显示窗口重置时间（resetsAt）+ 进度条与对齐修复

### 重构

- 额度端点常量归位供应商文件，移除 registry 冗余与兜底
## [2.3.1](https://github.com/Just-Silver/opencode-hud/compare/v2.3.0...v2.3.1) - 2026-10-09


### 修复

- 修复会话初始无事件时空边框占位
## [2.3.0](https://github.com/Just-Silver/opencode-hud/compare/v2.2.0...v2.3.0) - 2026-10-06


### 新功能

- 侧边栏视觉改版（带边框面板 + opencode 主题配色 + 数值右对齐）
## [2.2.0](https://github.com/Just-Silver/opencode-hud/compare/v2.1.0...v2.2.0) - 2026-09-26


### 修复

- 一键更新改为插件内自包含（避免 Windows Defender 误报）
- 安装脚本改为取最新 Release（与 TUI 一键更新对齐）

### 新功能

- 更新横幅支持一键更新（弹窗 + 执行官方安装脚本）
## [2.1.0](https://github.com/Just-Silver/opencode-hud/compare/v2.0.1...v2.1.0) - 2026-09-26


### 回滚

- 分发回退为脚本安装（TUI 配置安装存在双 Solid 缺陷）

### 新功能

- 恢复启动时更新检查（磁盘缓存节流）并将插件数据移至自身目录
## [2.0.1](https://github.com/Just-Silver/opencode-hud/compare/v2.0.0...v2.0.1) - 2026-09-23


### 文档

- README 只保留用户向内容（维护者发版说明留在 AGENTS）并将版本升至 2.0.1
- README 只保留用户向内容；版本升至 2.0.1（破坏性变更）
## [2.0.0](https://github.com/Just-Silver/opencode-hud/compare/v1.0.1...v2.0.0) - 2026-09-23


### 文档

- Spec 自审修正（更新/卸载目标写法、发版上线次序、版本同源、成功标准措辞）
- 需求变更——移除侧边栏更新横幅与更新检查（spec/plan 同步）
- Plan 补充 Task 4 触发时的路径替换约定
- 修正 plan Task1 files 覆盖断言（路径归一化）
- Plan README 段落去掉侧边栏更新提示表述
- 修正终审指出的 AGENTS/release/plan 过期陈述

### 重构

- 移除侧边栏更新横幅与更新检查模块（更新交由 opencode plugin update）
## [1.0.1](https://github.com/Just-Silver/opencode-hud/compare/v1.0.0...v1.0.1) - 2026-09-10


### CI

- 修复 Release 工作流 --current 因 CHANGELOG 提交后 HEAD 无 tag 而失败

### 修复

- 适配 opencode2 beta-19425 插件加载（改包名 + 目录型 tui 入口）
## [1.0.0](https://github.com/Just-Silver/opencode-hud/releases/tag/v1.0.0) - 2026-09-01


### CI

- 发布流程接入 git-cliff 自动生成 CHANGELOG
- 修复 tag 触发的 Release 工作流——detached HEAD 下 git push 需显式指定目标分支
- 升级 checkout v7 与 action-gh-release v3，消除 Node 20 弃用警告

### 修复

- 按供应商分桶字典缓存与按前缀分文件，修复配置空值崩溃与60s限流
- 空会话不查额度统一日志与清理死类型
- 安装脚本原子化与 PowerShell 错误检测加固
- 真原子安装、去重启与日志提示
- 精简完成提示并为关键输出加色
- 安装脚本零残留与同文件系统准确表述
- 修复安装/卸载脚本回退下载 404、STAGE 残留嵌套与清理缺失
- 占比显示补括号，缓存写入为 0 时隐藏该行

### 其他

- Initial commit
- 创建 opencode-tui-usage.tsx
- 凭据解析收拢为共享模块并支持配置多来源，白名单归一化匹配

- 新增 quota/key.ts：resolveProviderKey 按 keyCache → 项目配置 → 全局配置 → DB credential 表顺序解析，支持 V1/V2 配置格式、{env:} 占位符与 JSONC，模块零日志脱敏
- 插件入口凭据逻辑迁出，readProviderKey 收拢为 resolveProviderKey 转发
- quota/index.ts 新增 isQuotaProvider：白名单守卫与 fetcher 分发按「小写+只留 [a-z]」归一化，兼容 opencode-go/opencodego/opencode_go 等用户写法
- 新增 tests/：key/quota 单元测试 18 例全过 + 官方格式 fixtures
- AGENTS.md 更新热重载、测试命令与归一化说明
- MVVM 四层重构：入口薄壳化，model/quota/shared/view 解耦

- 入口从 421 行收拢为 14 行薄壳（render=<Sidebar/>），Plugin.define 仅保留挂载
- 新增 model/：types（UsageData/QuotaData/MessageLike 契约唯一真源）、usage（聚合/缓存率/上下文/上限/供应商解析纯函数）、quota（QuotaStore 状态机，fetch/log 依赖注入可单测）
- 新增 shared/：format/id（归一化）/jsonc 纯帮助函数，quota 层改为引用
- 新增 view/：Sidebar=ViewModel 响应式编排、UsageSection/QuotaSection/Collapsible/ColorBar/theme 纯展示层
- quota/types.ts 迁入 model/types.ts（原文件删除，引用全改）
- 单元测试 40 例全过（新增 model 13 / quota-store 6 / shared 3）
- 行为零变化：日志文案、60s 限流、missing key 路径、UI 输出 1:1 迁移
- AGENTS.md 更新四层结构与关键逻辑描述
- 新增 Command Code 额度查询（实现完成、注册暂注释）并引入 getProviderApiUrl 归一化 URL 查找

- quota/command-code.ts：mapCommandCode 纯转换（5h/周/月三窗口 + PLAN_CREDITS 套餐映射 + subscriptions 降级）、fetchCommandCode 双 API 主入口（credits 失败 throw）
- quota/index.ts：getProviderApiUrl 活跃（URL 查找走 normID 归一化，未注册落 QUOTA_API_URL 兜底）；Command Code 注册 4 处注释占位（常量/QUOTA_INTEGRATIONS/PROVIDER_API_URL/fetchers + import，取消注释即启用）；清理指向已删 types.ts 的残留 re-export
- view/Sidebar.tsx：apiUrlFor 一行改用 getProviderApiUrl
- 测试 51 例全过（新增 command-code 8 例 + getProviderApiUrl 2 例）
- AGENTS.md 记录 Command Code 状态与启用方式
- 供应商自动发现机制：providers/ 约定导出 + glob 收集，新增供应商只增一个文件

- 新增 quota/registry.ts：ProviderRegistration 发现接口（id/apiUrl/fetch/enabled?）与 createRegistry 纯逻辑（白名单/URL/fetcher 推导，node 可测）
- quota/index.ts 重写为薄入口：import.meta.glob 收集 providers/*.ts，enabled:false 过滤后交 createRegistry，导出面收敛为 isQuotaProvider/getProviderApiUrl/fetchQuota/QUOTA_API_URL
- quota/providers/：opencode-go.ts（含注册对象）与 command-code.ts（enabled:false 待验）迁入集中目录
- 新增供应商 = 只新增 providers/<name>.ts 一个文件（glob 打包期展开，重启服务重新打包生效）；enabled:false 跳过白名单
- 测试 52 例全过：quota.test.ts 改由 createRegistry 静态注册驱动（绕开 node 不支持 glob），增补 enabled 开关场景；ea build 保留 glob（bun 原生支持，esbuild 仅本地工具不转换）
- AGENTS.md 更新自动发现与启用方式说明
- 供应商运行时自动发现：fs 扫描 + 动态 import 替换 glob（源码级确认可行）

- 源码调查（anomalyco/opencode plugin/loader.ts + opentui runtime-plugin-support）：TUI 插件由 bun 运行时逐文件动态 import（await import(entry)），无打包器、无 import.meta.glob
- quota/index.ts 重写：顶层 await + readdirSync 扫描 providers/ + 动态 import 收集 provider 导出（enabled 过滤由 createRegistry 承担）；import.meta.url 非磁盘时防御兜底退回显式注册 opencode-go
- 新增供应商 = 只新增 providers/<name>.ts 一个文件，热重载重新 import 即自动发现（无需重启）
- 新增 tests/discovery.test.ts：node 直接 import index.ts 验证真实扫描链路（opencode-go 注册、command-code enabled:false 跳过）
- 测试 55 例全过；esbuild 打包通过（动态 import 运行时解析保留）
- AGENTS.md 更新自动发现机制描述
- 修复首次启动额度不显示：QuotaStore 订阅通知 + 轮询 force 绕过限流

- model/quota.ts：新增 subscribe/bump（写库即通知订阅者，跨组件重建安全）；load(pid,{force}) 供轮询绕过 60s 限流（限流与轮询相位解耦，重试确定性）；并发等待者返回缓存状态
- view/Sidebar.tsx：onCleanup 订阅 store 写库通知（永远绑定当前组件实例）；effect 保留限流防抖，timer 改用 force 轮询必然真请求；临时探针日志（providerID 首次解析打一条 info，诊断后删除）
- 根因：opencode render 反复重建组件，旧 setQuotaVer 信号随组件销毁而失效；cache 为模块级单例，停用重启用可从缓存读到 —— 修复后写库即通知当前组件，零延迟显示
- 测试 60 例全过（新增 subscribe/退订/多订阅者/force 5 例，并发分支断言更新）
- AGENTS.md 更新订阅机制说明
- 修复 Solid props 快照破坏响应式（额度/进度条不刷新）；探针改 TUI_USAGE_PROBE 开关默认禁用
- AGENTS.md 补全：完整校验命令（7 测试文件 + esbuild 打包检查）、官方源码速查（sst/opencode sparse clone 法）
- AGENTS.md 补供应商模板与功能开关一览；修正 providers/registry 注释中过时的 import.meta.glob 说法（实际为 fs 扫描 + 动态 import）
- AGENTS.md 记录 opencode2 beta 上游回归：18721 起 TUI 插件不加载，最后无 bug 版本 18707，含禁自升级配置
- AGENTS.md 记录我方上报的插件回归 issue #46408（与 #42051 同族互证）
- AGENTS.md 记录 opencode2 插件加载回归三层根因调查：发现器严格化/依赖外置化/mtime URL bug（18743 实测 + service 日志实锤，#42485 未合并）
- 启用 Command Code 供应商：enabled 改 true，白名单命中后即查询显示额度；同步发现测试与 AGENTS.md 文档
- Merge branch 'main' of https://github.com/Just-Silver/opencode-tui-usage
- 额度百分比完全透传：UI 层零加工，供应商决定精度

- fmtPctInt 改为原样透传（42→42%、0.36→0.36%），仅保留 isFinite 守卫与 0-100 clamp
- command-code 保留一位小数（供应商自己决定精度），注释同步新契约
- 新增供应商只需写 providers/<name>.ts 返回真实数值，显示层永不再改
- 新增插件更新提示：SemVer + GitHub Release + Actions 自动发版

- update/version.ts：VERSION 常量（唯一版本事实源）+ parseVersion/compareVersions 纯函数
- update/index.ts：启动时查 releases/latest，resolveUpdate 纯逻辑对比，静默失败原则
- view/UpdateBanner.tsx：侧边栏顶部黄色横幅提示重跑 install.sh，无更新零占位
- .github/workflows/release.yml：推 v* tag 自动创建 Release，校验 tag 与 VERSION 一致
- 新增 tests/update.test.ts（9 用例），70 测试全过；文档同步 README/AGENTS
- 更新提示改轻量单行可关闭，置于插件最下方

### 文档

- 新增 AGENTS.md 沉淀单插件结构与热重载等硬知识
- 精简 README 为人类可读（仅保留装卸两段）

### 新功能

- 新增全局安装与卸载脚本及 README（curl+bash 主推）
- 缓存区块新增总量/推理/命中率行，明细行显示占总量占比

### 杂项

- 更新 LICENSE 版权信息

### 样式

- 明细数值列固定宽度对齐，百分比列起点统一
- 命中率行改名为缓存命中率，与缓存读取组成末两行
- 缓存明细行改 flex 布局，标题与值隔开并右侧靠齐（同额度样式）
- 明细改三列对齐、区块标题与内容加间距、缩减上下文与总量间隔
- 总量与缓存命中率行补百分比列占位，三列起点统一
- 进度条加轨道底色，完整长度可见
- Indent 0

### 重构

- 缓存容器改名为会话，折叠摘要改为总量
