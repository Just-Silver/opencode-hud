<!-- 职责：当前额度子系统的契约、供应商发现、凭据解析、刷新状态机与区块展示口径；不写：单个供应商端点与响应映射（见 provider-*.md）、同类实现调研（见 reference-*）、历史设计与实施步骤（见 superpowers/specs、superpowers/plans）。 -->

# 额度子系统（quota/）

增删改供应商前先加载 [.opencode/skills/managing-quota-providers/SKILL.md](../.opencode/skills/managing-quota-providers/SKILL.md)；OpenAI 的端点与凭据实测见 [provider-openai-quota.md](provider-openai-quota.md)。

## 契约与发现

- 供应商是运行时自动发现：`quota/index.ts` 在模块求值后启动异步扫描（fs 扫描 `providers/*.ts` + 动态 import），导出 `provider` 即生效，并导出 `quotaReady`；Server/TUI setup、测试等消费者必须 `await quotaReady` 后再构造后端或断言注册表。**新增供应商只加一个文件，不改注册表；删除只删文件**。Rune 会编译插件目录内全部脚本（包括本文件与 TUI/Server 代码），插件内任何脚本都不能用 `import.meta` 或顶层 `await`。
- `provider = { id, name?, apiUrl, render?, enabled?, fetch }`；`fetch` 返回 `QuotaData = { items: [{ label, percent?, text?, hint? }] }`。契约只放渲染原语，不要加 `resetsAt` 之类语义字段。
- 未用真实响应验证前用 `enabled: false`；展示设计（显示哪几行、标签叫什么）先与用户确认。
- 白名单、URL、fetcher 分发及 `QuotaStore` 的供应商桶键均按 `normID`（小写 + 仅保留 a-z）匹配：同一供应商的别名共用缓存、在途和刷新间隔。传给凭据解析的仍是原始 ID，保留宿主映射规则。未注册/未启用返回 `undefined`，**无兜底**。

## 凭据解析（`quota/key.ts`）

- **宿主有效连接优先**（`credential` 表里宿主会选中的那一行，`ORDER BY active DESC, time_created DESC, id DESC LIMIT 1`）；仅当库不存在 / `:memory:` / 该 integration 零行时才用配置兜底（项目配置近到远、同目录 `.opencode/` 优先 → 全局配置；全局根见 `README.md` 安装段，实现 `shared/paths.ts` 的 `globalConfigDir()`）。
- 解析结果 60s 缓存，按 pid + integration + 实际配置作用域分桶。行值按 `type` 取值：`key` → `key`，`oauth` → `access`；该行不可用（`external` / 缺字段 / 坏 JSON）整体跳过，不回退旧行或配置。
- 身份 = DB 来源 scope + integration + credential id（`key` 另带 key 哈希；配置来源为 config scope + key 哈希）：同一 id 的 OAuth token 刷新不换桶，换号立即换桶并清空旧数据。
- `null` = 有意跳过（宿主状态不明 / 企业等非公共或非法 `metadata.server` 的 Console / 库存在却读不了），不请求、不写数据、不排程也不 warn；`undefined` = 没有任何来源，按 missing 只 warn 一次。
- 宿主映射由 `quota/host.ts` 在 `tui.tsx` setup 绑定、hook 每次调用读取，必须传 `integrationID ?? provider.id`：provider 不在 `provider.list()` 才算未就绪（Console 供应商此时不查库、不走配置兜底），已同步但缺 `integrationID` 按 `provider.id` 查询。
- 显式 `OPENCODE_DB` 只补宿主规则（绝对路径 / 相对 dataDir / `:memory:` 无凭据），不探测频道后缀或其他库。
- `opencode`/`opencode-go` 的 OAuth 凭据都挂在 `integration_id="opencode"` 下；`openai` 的在 `integration_id="openai"`，且**只有 Codex 登录（`chatgpt-browser`/`headless`）的 token 能查额度**，token-sharing 一律 401（见 [provider-openai-quota.md](provider-openai-quota.md)）。只读现值，不刷新、不落盘、不写日志。

## 刷新与状态机（`QuotaStore`）

- 按 providerID 分桶：网络刷新最小间隔 5min（`QUOTA_REFRESH_MS`），失败按 5→10→15min 退避并遵守 `Retry-After`；缓存按凭据身份（identity）分桶，同一凭据刷新 token 不换桶，换号后旧数据立即作废。
- **刷新调度不靠固定轮询**：`nextCheckAt(pid)` 是「下一次允许请求的绝对时刻」的唯一真源（`retryAt` → `at + backoff`），`useQuota` 用 `nextWakeAt()` 取最早目标 `setTimeout` 排到那一刻，60s 的 `QUOTA_TICK_MS` 只做凭据探测 + 补一次 `load`（漏排程兜底），请求频率仍由 store 决定。
- Rune 窗口可达的纯额度策略（`quotaAge`、`QUOTA_REFRESH_MS/QUOTA_STALE_MS/QUOTA_TICK_MS`、`nextWakeAt`、`orderQuotaProviders` 与展示注记纯函数）放在 `model/quota-policy.ts`，不含 Node/HTTP/class 依赖；`model/quota.ts` 重新导出这些名字保持现有导入兼容，桌面窗口模块只导入 `model/quota-policy.ts`。
- **通知订阅者两次**：请求真正开始时（`inFlight` 写入之后——否则「更新中」根本不会出现，倒计时归零后会停在 `00:00`）与落定之后（成功/失败/空响应都通知，且必须在 `inFlight` 清空之后，否则界面会被钉在「有数据 + 更新中」）。被间隔/退避跳过、**同凭据**并发等待的 `load` 不通知；**跨凭据**等待后接续的真实请求仍在该请求开始与落定各通知一次。
- **只有 `isQuotaProvider` 命中的 pid 才调 `load`**：未注册端点静默返回、不记日志（否则非额度供应商会被心跳刷成 `missing api url`）；`missing key` 的 warn 在同一凭据状态下只记一次（登录/切号换桶后重新计数）。
- 网络请求统一走 `shared/http.ts`：5s 超时/中止、8MB 上限、`Retry-After`、401/429/超时/网络/坏 JSON 归类、错误文本先脱敏再截断。provider 不再直接 `fetch`。
- **新鲜度是展示元信息，不进供应商契约**：`QuotaStore` 记录 `updatedAt`（只在成功写入时更新，与「上次尝试 `at`」分离），`status(pid)` 返回 `phase`（`empty/loading/ready/stale/error`）、`fetching`、`ageMs`、`stale`、`updatedAt`、`nextRefreshAt`、`error`；`QUOTA_STALE_MS = 2 × 刷新间隔`。

## 区块展示

- 额度区块展示**本机全部有凭据的已启用供应商**（`listProviders` + 凭据探测，5min TTL；无凭据不出现、不记日志）。排序：当前会话 → 本会话运行中子代理在用 → 其余注册顺序；只展开当前会话那组，其余折叠成一行、点击就地展开，折叠摘要取已用最多的一条。当前会话供应商没有额度查询时它不出行，**全部折叠**（不猜哪条重要）。手动展开态存模块级 Map，跨重建保持。
- UI 只消费 `QuotaStore.status` 的状态（`quotaStatusTrail` / `quotaErrorLabel` / `fmtCountdown` 纯函数）：展开态优先 在途`↻ 更新中` → 失败原因 + 真实重试倒计时（通用原因写`重试`，`凭据失效`/`限流` 原样保留）→ 过期`旧 12m` → 正常`↻ 04:32` → 算不出时刻退回数据年龄；折叠态只给 `失败`/`旧` 前缀 + 摘要（倒计时不挤占摘要）。
- **未取到数据不出行、失败不画 0%**；有缓存时失败仍展示缓存。**倒计时/年龄必须用 `updatedAt`、`nextRefreshAt` 与共享秒级时钟现算**（`rows()` 不读时钟，否则每秒重建全部行、重跑 renderer）。
- 行内 `↻` 重置提示是**查询时刻的快照**：provider 在 fetch 时把 `resetsAt` 格式化成相对剩余时长（`12m` / `4h12m` / `5d`）塞进 `hint`，渲染层不重算。所以它最多滞后一个刷新周期，失败/退避期间可能更久（折叠态靠 `失败`/`旧` 前缀、展开态靠数据年龄兜底）。要真实倒计时得给契约加时间字段，属另一次设计。**别把它和组头的刷新倒计时搞混**：组头 `↻ 04:32` 是本插件下次去查额度的时刻（秒级、真实调度），`hint` 里的 `↻ 4h12m` 是供应商额度窗口重置时刻。

## 当前已启用

- `opencode-go`（`/zen/go/v1/usage`）
- `command-code`（credits + subscriptions 双 API）
- `openai`（`chatgpt.com/backend-api/wham/usage`，5h/周 + 有月度额度时补「月」）

Zen 侧 `/zen/v1/usage` 为 404，所以 `opencode` 不接额度。
