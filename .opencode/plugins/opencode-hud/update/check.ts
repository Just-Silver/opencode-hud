// ─── 更新模块：更新检查的共享纯逻辑（无 fs / 网络实现，TUI 与 Rune Desktop 共用） ───
// 节流规则与结果解析只保留这一份：调用方只提供 fetchTag 与缓存读写。
import { parseFormalTag } from "./release.ts"
import { compareVersions, VERSION } from "./version.ts"

// 成功 TTL 取 24h：Release 不常发，一天查一次足够；失败冷却取 1h：断网时避免反复重试。
export const UPDATE_CHECK_SUCCESS_TTL_MS = 24 * 60 * 60 * 1000
export const UPDATE_CHECK_FAILURE_BACKOFF_MS = 60 * 60 * 1000
// 查询超时取 8s：避免网络挂起时请求长期悬挂（超时按失败处理，进入冷却）。
export const UPDATE_CHECK_TIMEOUT_MS = 8_000

// 磁盘缓存结构（JSON）
export type UpdateCheckCache = {
  lastAttemptAt: number // 最近一次尝试（成功/失败都写），epoch ms
  lastSuccessAt?: number // 最近一次成功，epoch ms
  latest?: string // 最近一次成功查到的 tag（如 "v1.2.3"）
}

// 更新提示信息（纯数据）
export type UpdateInfo = {
  latestVersion: string // 远程最新 SemVer（去 v 前缀）
}

// 纯逻辑（离线可测）：缓存是否新鲜（成功 TTL 内，或失败冷却期内）→ 新鲜则不联网
export function isCacheFresh(cache: UpdateCheckCache | undefined, now: number): boolean {
  if (!cache) return false
  if (cache.lastSuccessAt !== undefined && now - cache.lastSuccessAt < UPDATE_CHECK_SUCCESS_TTL_MS) return true
  return now - cache.lastAttemptAt < UPDATE_CHECK_FAILURE_BACKOFF_MS
}

// 解析缓存文本/对象；无数据 / 损坏 / 形状不符 → undefined（静默）
export function parseUpdateCache(value: unknown): UpdateCheckCache | undefined {
  let json: Partial<UpdateCheckCache>
  if (typeof value === "string") {
    try {
      json = JSON.parse(value) as Partial<UpdateCheckCache>
    } catch {
      return undefined
    }
  } else if (typeof value === "object" && value !== null) {
    json = value as Partial<UpdateCheckCache>
  } else {
    return undefined
  }
  if (typeof json.lastAttemptAt !== "number") return undefined
  return {
    lastAttemptAt: json.lastAttemptAt,
    lastSuccessAt: typeof json.lastSuccessAt === "number" ? json.lastSuccessAt : undefined,
    latest: typeof json.latest === "string" ? json.latest : undefined,
  }
}

// 纯逻辑（离线可测）：本地版本 vs 远程 tag → 是否需要提示
export function resolveUpdate(local: string, remote: string | undefined): UpdateInfo | undefined {
  if (!remote) return undefined // 无 Release → 不提示
  if (!parseFormalTag(remote)) return undefined // 非正式 tag（预发布/裸版本/垃圾）→ 不提示
  const cmp = compareVersions(local, remote)
  if (cmp === undefined || cmp >= 0) return undefined // 非法/本地不落后（含开发版超前）→ 不提示
  return { latestVersion: remote.slice(1) }
}

export type UpdateCheckRunDeps = {
  fetchTag: () => Promise<string | undefined>
  readCache: () => UpdateCheckCache | undefined
  writeCache: (cache: UpdateCheckCache) => void
  now: number
  localVersion?: string
}

// 带缓存节流的检查；网络失败/非正式 tag 保留上次成功版本并只推进冷却窗口
export async function runUpdateCheck(deps: UpdateCheckRunDeps): Promise<UpdateInfo | undefined> {
  const local = deps.localVersion ?? VERSION
  const cache = deps.readCache()
  if (isCacheFresh(cache, deps.now)) return resolveUpdate(local, cache?.latest)

  const tag = await deps.fetchTag()
  if (tag && parseFormalTag(tag)) {
    deps.writeCache({ lastAttemptAt: deps.now, lastSuccessAt: deps.now, latest: tag })
    return resolveUpdate(local, tag)
  }
  deps.writeCache({ lastAttemptAt: deps.now, lastSuccessAt: cache?.lastSuccessAt, latest: cache?.latest })
  return resolveUpdate(local, cache?.latest)
}
