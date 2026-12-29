// ─── 桌面数据适配：OpenCode HTTP 数据 → 现有 model/ 纯函数口径（无 Rune 依赖，可单测） ───
// 数据口径与 TUI 一致；只负责把宿主 API 的返回形状整理成 model/ 期望的形状。
import type { MessageLike, PerfMessage, SubagentInfo, TokenLike, UsageData } from "../model/types.ts"
import { latestPerf } from "../model/perf.ts"
import {
  calcCacheRate,
  calcPercent,
  contextModelRefOf,
  contextUsageOf,
  resolveProviderID,
  usageFromTokens,
} from "../model/usage.ts"
import {
  buildRow,
  runningProviderIDs,
  sortRows,
  subagentCounts,
  subagentIdsOf,
  totalTokensText,
  visibleRows,
  type ElapsedMemo,
  type SubagentCounts,
  type SubagentRow,
} from "../model/subagent.ts"

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

export type ResourceReadVersions = { primary: string; retry: string }

// 首次读取沿用基础版本（正常态不额外请求）；宿主对同版本失败态不会重取，
// 失败时叠加轮询代次得到新的重试版本，使下一次轮询/重连有重新抓取机会。
export function resourceReadVersions(baseVersion: string, retryEpoch: number | string): ResourceReadVersions {
  const primary = String(baseVersion)
  return { primary, retry: `${primary}#retry:${retryEpoch}` }
}

// Models.List() 一次建成 modelId → providerId 索引，同名模型保留首次命中（与原线性查找同口径）。
export function modelProviderIndex(
  entries: readonly { providerId?: unknown; modelId?: unknown }[],
): Map<string, string> {
  const index = new Map<string, string>()
  for (const entry of entries) {
    if (!entry || typeof entry.modelId !== "string" || typeof entry.providerId !== "string") continue
    if (!index.has(entry.modelId)) index.set(entry.modelId, entry.providerId)
  }
  return index
}

// `/api/session/:id` 与 `/api/session` 列表里的 Session.Info 子集（见 packages/schema/src/session.ts）
export type SessionInfoLike = {
  id: string
  parentID?: string
  agent?: string
  model?: { id?: string; providerID?: string; variant?: string }
  title?: string
  tokens?: TokenLike
  outcome?: "succeeded" | "failed" | "interrupted"
  time?: { created?: number; updated?: number; busy?: number; idle?: number; viewed?: number; archived?: number }
  revert?: { messageID?: string }
  location?: { directory?: string; workspaceID?: string }
}

// 取 `{data: ...}` 响应体，或直接返回已有的 data 对象
function unwrapData(input: unknown): unknown {
  const obj = record(input)
  if (obj && "data" in obj) return obj.data
  return input
}

export function sessionInfoOf(input: unknown): SessionInfoLike | undefined {
  const data = record(unwrapData(input))
  if (!data || typeof data.id !== "string" || data.id.length === 0) return undefined
  return data as SessionInfoLike
}

// `/api/session` 列表响应：`{data: Session.Info[]}`（或直接数组）
export function sessionListOf(input: unknown): SessionInfoLike[] {
  const data = unwrapData(input)
  if (!Array.isArray(data)) return []
  const out: SessionInfoLike[] = []
  for (const item of data) {
    const info = sessionInfoOf(item)
    if (info) out.push(info)
  }
  return out
}

// 列表响应里的下一页 cursor（`{data, cursor: {next?}}` 或 unwrap 前对象）
export function sessionListNextCursor(input: unknown): string | undefined {
  const obj = record(input)
  const cursor = obj ? record(obj.cursor) : undefined
  return typeof cursor?.next === "string" && cursor.next.length > 0 ? cursor.next : undefined
}

// `/api/session/:id/message?order=desc` 的响应：`{data: Message[]}`；
// 接口按 desc 返回，model/usage 与 model/perf 都按时间正序扫描，这里倒序。
export function messagesAscOf(input: unknown): MessageLike[] {
  const data = unwrapData(input)
  if (!Array.isArray(data)) return []
  const out: MessageLike[] = []
  for (const item of data) {
    const msg = record(item)
    if (msg) out.push(msg as MessageLike)
  }
  return out.reverse()
}

export function perfMessagesOf(messages: readonly MessageLike[]): PerfMessage[] {
  return messages as unknown as PerfMessage[]
}

export type SessionStats = {
  usage?: UsageData
  cacheRate?: number
  ctxUsage?: number
  limit?: number
  ctxPct?: number
  providerID?: string
}

export type SessionStatsLookup = {
  // 按上下文归属步的模型引用取上限（保留 provider+id 优先、id 回退）
  contextLimitOf?: (ref: { id: string; providerID?: string }) => number | undefined
  // 消息未带 providerID 时的 model.id → providerID 反查
  providerOfModel?: (modelID: string) => string | undefined
}

// 会话统计：累计用量只取 SessionInfo.tokens（聚合列）；上下文取最后一条合资格 assistant
export function sessionStatsOf(
  session: SessionInfoLike | undefined,
  messages: readonly MessageLike[],
  lookup: SessionStatsLookup = {},
): SessionStats {
  const list = messages as MessageLike[]
  const usage = usageFromTokens(session?.tokens)
  const cacheRate = calcCacheRate(usage)
  const boundary = session?.revert?.messageID
  const ctxUsage = session ? contextUsageOf(list, boundary) : undefined
  const limit =
    ctxUsage === undefined || !lookup.contextLimitOf
      ? undefined
      : (() => {
          const ref = contextModelRefOf(list, boundary)
          return ref ? lookup.contextLimitOf(ref) : undefined
        })()
  const ctxPct = calcPercent(ctxUsage, limit)
  const providerID = resolveProviderID(list, (id) => {
    const pid = lookup.providerOfModel?.(id)
    return pid ? { providerID: pid } : undefined
  })
  return { usage, cacheRate, ctxUsage, limit, ctxPct, providerID }
}

// 单条子会话的 API Session.Info → SubagentInfo
export function toSubagentInfo(info: SessionInfoLike): SubagentInfo {
  return {
    id: info.id,
    ...(info.parentID === undefined ? {} : { parentID: info.parentID }),
    ...(info.agent === undefined ? {} : { agent: info.agent }),
    ...(info.title === undefined ? {} : { title: info.title }),
    ...(info.tokens === undefined ? {} : { tokens: info.tokens }),
    ...(info.model === undefined ? {} : { model: info.model }),
    ...(info.time === undefined ? {} : { time: info.time }),
    ...(info.outcome === undefined ? {} : { outcome: info.outcome }),
  }
}

export function subagentsFromInfos(infos: readonly SessionInfoLike[]): SubagentInfo[] {
  return infos.map(toSubagentInfo)
}

// `/api/session/active` 响应：`{data: {[sessionID]: {type: "running"}}}`
export function activeSessionIDsOf(input: unknown): string[] {
  const data = record(unwrapData(input))
  if (!data) return []
  const ids: string[] = []
  for (const [id, value] of Object.entries(data)) {
    const entry = record(value)
    if (entry && entry.type === "running") ids.push(id)
  }
  return ids
}

// `/api/agent` 响应：`{data: Agent.Info[]}`；返回 id → 展示名
export function agentNamesOf(input: unknown): Map<string, string> {
  const data = unwrapData(input)
  const out = new Map<string, string>()
  if (!Array.isArray(data)) return out
  for (const item of data) {
    const info = record(item)
    if (!info || typeof info.id !== "string" || info.id.length === 0) continue
    if (typeof info.name === "string" && info.name.length > 0) out.set(info.id, info.name)
  }
  return out
}

export type SubagentLabels = {
  modelName?: string
  providerName?: string
  agentName?: string
}

export type SubagentListInput = {
  sessionId: string
  infos: readonly SubagentInfo[]
  runningIds: readonly string[]
  now: number
  showAllDone: boolean
  perfOf?: (id: string) => { ttftMs?: number; tps?: number } | undefined
  labelsOf?: (info: SubagentInfo) => SubagentLabels | undefined
  prevElapsedOf?: (id: string) => ElapsedMemo | undefined
}

export type SubagentList = {
  rows: SubagentRow[]
  head: SubagentRow[]
  tail: SubagentRow[]
  counts: SubagentCounts
  total?: string
  activeProviderIDs: string[]
  // 需要读取子会话消息以计算 TTFT/TPS 的条目：运行中 + 当前可见的已完成行（含已展开的历史）
  perfTargetIds: string[]
}

export function subagentListOf(input: SubagentListInput): SubagentList {
  const byId = new Map<string, SubagentInfo>()
  for (const info of input.infos) byId.set(info.id, info)
  const familyIds = input.infos.map((info) => info.id)
  const ids = subagentIdsOf(input.sessionId, familyIds, (id) => byId.get(id)?.parentID)
  const running = new Set(input.runningIds)

  const rows: SubagentRow[] = []
  for (const id of ids) {
    const info = byId.get(id)
    if (!info) continue
    rows.push(
      buildRow(info, {
        running: running.has(id),
        expanded: false,
        now: input.now,
        prevElapsed: input.prevElapsedOf?.(id),
        perf: input.perfOf?.(id),
        labels: input.labelsOf?.(info),
      }),
    )
  }
  const sorted = sortRows(rows)
  const parts = visibleRows(sorted)
  const visibleDone = parts.head.filter((row) => !row.running)
  const visibleTail = input.showAllDone ? parts.tail : []
  const perfTargetIds = [
    ...parts.head.filter((row) => row.running).map((row) => row.id),
    ...visibleDone.map((row) => row.id),
    ...visibleTail.map((row) => row.id),
  ]
  return {
    rows: sorted,
    head: parts.head,
    tail: parts.tail,
    counts: subagentCounts(sorted),
    total: totalTokensText(sorted),
    activeProviderIDs: runningProviderIDs(sorted),
    perfTargetIds,
  }
}

// 单会话性能：最近首字与速度（只算已完成步，守卫在 model/perf.ts）
export function sessionPerfOf(messages: readonly MessageLike[]): { ttftMs?: number; tps?: number } {
  return latestPerf(perfMessagesOf(messages))
}
