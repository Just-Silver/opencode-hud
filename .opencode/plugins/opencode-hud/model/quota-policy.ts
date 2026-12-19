// ─── 模型层：额度纯策略（常量、排序、新鲜度与状态注记；无 Node/HTTP/class 依赖） ───
// Rune 窗口可达模块只引用这里，不引用会带入 shared/http.ts 与 QuotaStore class 的 model/quota.ts。
import { fmtAge, fmtCountdown } from "../shared/format.ts"
import { normID } from "../shared/id.ts"
import type { QuotaItem, QuotaStatus } from "./types.ts"

// 网络刷新最小间隔：额度接口按次计费/限流，60s 强刷不划算。
export const QUOTA_REFRESH_MS = 5 * 60_000
// 超过这个年龄的缓存视为过期：正常 5min 刷新下不会发生，说明刷新连续失败或进程被挂起。
export const QUOTA_STALE_MS = 2 * QUOTA_REFRESH_MS
// 兜底心跳：只做凭据探测与「到点没被唤醒」的补漏，不决定请求节奏（请求节奏由 nextCheckAt 排程）。
export const QUOTA_TICK_MS = 60_000

// ─── 多订阅展示（纯函数，node 可测） ───
export type QuotaOrderInput = {
  current: string | undefined
  subagentPids: readonly string[]
  available: readonly string[]
}

// 顺序：当前会话 → 本会话运行中子代理在用 → 其余候选（发现顺序）。
// 当前会话供应商即使不在候选里也保留：它仍走原来的按需加载路径，不依赖凭据探测。
export function orderQuotaProviders(input: QuotaOrderInput): string[] {
  // 归一化 → 规范写法（候选里的原始 pid）；同一供应商多种写法只留第一次出现的
  const canonical = new Map<string, string>()
  for (const pid of input.available) {
    const key = normID(pid)
    if (!canonical.has(key)) canonical.set(key, pid)
  }
  const out: string[] = []
  const seen = new Set<string>()
  const push = (raw: string) => {
    const key = normID(raw)
    if (key === "" || seen.has(key)) return
    const hit = canonical.get(key)
    if (hit === undefined && raw !== input.current) return // 不在候选里，也不是当前会话 → 丢弃
    seen.add(key)
    out.push(hit ?? raw)
  }
  if (input.current) push(input.current)
  for (const pid of input.subagentPids) push(pid)
  for (const pid of input.available) push(pid)
  return out
}

// 折叠行摘要：已用最多（最紧张）的一条；并列取先出现；无百分比取首个有文本的；空 → undefined
export function representativeItem(items: readonly QuotaItem[]): QuotaItem | undefined {
  let best: QuotaItem | undefined
  for (const item of items) {
    if (typeof item.percent !== "number") continue
    if (best === undefined || item.percent > (best.percent ?? 0)) best = item
  }
  if (best !== undefined) return best
  return items.find((item) => typeof item.text === "string" && item.text.length > 0)
}

// 展开态：显式记录优先，否则只有默认行展开
export function isQuotaRowOpen(
  pid: string,
  defaultPid: string | undefined,
  state: ReadonlyMap<string, boolean>,
): boolean {
  return state.get(pid) ?? pid === defaultPid
}

// 点击组头后的新状态：取反「当前可见状态」（默认展开规则参与），返回新 Map 供信号驱动
export function toggleQuotaRowState(
  state: ReadonlyMap<string, boolean>,
  pid: string,
  defaultPid: string | undefined,
): Map<string, boolean> {
  const next = new Map(state)
  next.set(pid, !isQuotaRowOpen(pid, defaultPid, state))
  return next
}

// ─── 新鲜度（展示元信息，纯函数） ───

// 失败原因 → 短标签：只给「能不能用 / 该不该重试」的判断，
// 详细文本（已脱敏）留在 error.message 里，供应用内 console 排查。
export function quotaErrorLabel(error: { code?: string } | undefined): string | undefined {
  if (!error) return
  switch (error.code) {
    case "login_expired":
      return "凭据失效"
    case "rate_limited":
      return "限流"
    case "timeout":
      return "超时"
    case "network":
      return "网络异常"
    case "bad_response":
      return "响应异常"
    case "provider_error":
      return "查询失败"
    default:
      return "查询失败"
  }
}

export type QuotaTrailTone = "muted" | "accent" | "danger"
export type QuotaTrail = { text: string; tone: QuotaTrailTone }

// 多供应商共用一条心跳：下一次需要唤醒的绝对时刻取最早的一个；没有可排程目标 → undefined。
export function nextWakeAt(times: readonly (number | undefined)[]): number | undefined {
  let next: number | undefined
  for (const at of times) {
    if (at === undefined) continue
    if (next === undefined || at < next) next = at
  }
  return next
}

// 数据年龄/过期：唯一计算入口。快照（status）与逐秒展示（quotaStatusTrail）都走它，
// 不允许出现第二套公式，否则「刚刷新」和「已过期」会各说各话。
export function quotaAge(updatedAt: number | undefined, now: number): { ageMs: number | undefined; stale: boolean } {
  if (updatedAt === undefined) return { ageMs: undefined, stale: false }
  const ageMs = Math.max(0, now - updatedAt)
  return { ageMs, stale: ageMs > QUOTA_STALE_MS }
}

function remainingOf(at: number | undefined, now: number): number | undefined {
  return at === undefined ? undefined : at - now
}

// 组头右端的状态注记（摘要文本由 UI 自己拼在后面）。展开态永远有内容，它就是 HUD 的心跳：
//   更新中 → 失败原因 + 真实重试倒计时 → 缓存过期 → 下次刷新倒计时 → 数据年龄（兜底）
// 折叠行只给异常前缀：后台刷新是常态，为倒计时挤掉摘要/重置时间不划算。
// now 来自共享秒级时钟：年龄与过期都按 updatedAt 现算，不吃构建行时的快照。
export function quotaStatusTrail(
  status: QuotaStatus,
  open: boolean,
  now: number = Date.now(),
): QuotaTrail | undefined {
  const { ageMs, stale } = quotaAge(status.updatedAt, now)
  if (!open) {
    if (status.error) return { text: "失败", tone: "danger" }
    if (stale) return { text: "旧", tone: "accent" }
    return undefined
  }
  if (status.fetching) return { text: "↻ 更新中", tone: "accent" }
  if (status.error) {
    const label = quotaErrorLabel(status.error) ?? "查询失败"
    // 「查询失败」没有额外信息量，换成「重试」更贴切；凭据失效/限流这类具体原因原样保留
    const prefix = label === "查询失败" ? "重试" : label
    const countdown = fmtCountdown(remainingOf(status.nextRefreshAt, now))
    if (countdown) return { text: `${prefix} ${countdown}`, tone: "danger" }
    const age = fmtAge(ageMs)
    return { text: age ? `${label} ${age}` : label, tone: "danger" }
  }
  if (stale) {
    const age = fmtAge(ageMs)
    return { text: age ? `旧 ${age}` : "旧", tone: "accent" }
  }
  // 无法确定下次刷新（没凭据/端点未注册）时只说实际年龄，不伪造 05:00
  const countdown = fmtCountdown(remainingOf(status.nextRefreshAt, now))
  if (countdown) return { text: `↻ ${countdown}`, tone: "muted" }
  const age = fmtAge(ageMs)
  return age ? { text: age, tone: "muted" } : undefined
}
