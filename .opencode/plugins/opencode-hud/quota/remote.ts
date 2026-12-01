// ─── 桌面额度后端：RPC 快照 + 真实请求事件，复用 TUI 的 useQuota 排程与展示 ───
// 本模块必须保持浏览器安全（桌面窗口 bundle）：不 import fs/path/crypto，不接触凭据。
// 服务端（index.ts）持有 QuotaStore 做节流；这里只镜像快照、丢弃乱序、处理离线与重连。
import { normID } from "../shared/id.ts"
import { quotaAge } from "../model/quota.ts"
import type { QuotaData, QuotaStatus } from "../model/types.ts"
import {
  QuotaDefinition,
  type QuotaBackend,
  type QuotaLoadInput,
  type QuotaProviderInfo,
  type QuotaSnapshot,
  type QuotaStoreLike,
  type QuotaWireError,
  type QuotaWireStatus,
} from "./contract.ts"

export type QuotaRpc = {
  snapshot(input: unknown): Promise<QuotaSnapshot>
  probe(input: unknown): Promise<QuotaSnapshot>
  load(input: QuotaLoadInput): Promise<QuotaSnapshot>
  events: {
    subscribe(name: "changed", options?: { signal?: AbortSignal }): AsyncIterable<{ data: QuotaSnapshot }>
  }
}

// 宿主 client 的 rpc() 是「按 definition 推导方法」的泛型函数；这里只做结构桥接，
// 在 quotaRpc() 一处断言为本协议，避免把宿主泛型类型复制进来（桌面 bundle 不带 SDK 类型）。
export type QuotaRpcClient = {
  rpc: (...args: never[]) => unknown
}

export type CreateRemoteQuotaBackendOptions = {
  /** 每次调用现读：宿主重连/服务端重启后会换成一个新 client。 */
  client(): QuotaRpcClient
  /** 离线/事件流失败时报告一次（恢复后再次断开会重新报告）。 */
  onError?(message: string): void
}

export type QuotaRemoteBackend = QuotaBackend & {
  online(): boolean
  dispose(): void
}

function emptyStatus(): QuotaStatus {
  return { phase: "empty", hasData: false, fetching: false, stale: false }
}

function entryFor<T>(entries: Map<string, T>, pid: string): T | undefined {
  return entries.get(normID(pid))
}

function errorOf(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message?: unknown }).message)
        : "quota rpc unavailable"
  return message.slice(0, 200)
}

function toStatus(status: QuotaWireStatus): QuotaStatus {
  const error: QuotaWireError | undefined = status.error
  return {
    phase: status.phase,
    hasData: status.hasData,
    fetching: status.fetching,
    stale: status.stale,
    ...(status.ageMs === undefined ? {} : { ageMs: status.ageMs }),
    ...(status.updatedAt === undefined ? {} : { updatedAt: status.updatedAt }),
    ...(status.nextRefreshAt === undefined ? {} : { nextRefreshAt: status.nextRefreshAt }),
    // 跨进程只传 code/status；message 留在服务端日志里
    ...(error === undefined
      ? {}
      : { error: { code: error.code, ...(error.status === undefined ? {} : { status: error.status }), message: "" } }),
  }
}

export function createRemoteQuotaBackend(options: CreateRemoteQuotaBackendOptions): QuotaRemoteBackend {
  let providers: QuotaProviderInfo[] = []
  let availablePids: string[] = []
  let entries = new Map<string, { data?: QuotaData; status: QuotaStatus }>()
  // boot 区分服务端实例；revision 在同一实例内单调递增。retired 防止旧进程的迟到响应复活。
  let boot: string | undefined
  let revision = -1
  const retired = new Set<string>()

  let isOnline = false
  let reportedOffline = false
  let disposed = false
  let controller: AbortController | undefined
  let probeFlight: Promise<string[]> | undefined
  const listeners = new Set<() => void>()

  function notify() {
    for (const fn of [...listeners]) fn()
  }

  function markOnline() {
    const changed = !isOnline
    isOnline = true
    reportedOffline = false
    // 恢复后必须让 useQuota 重排唤醒；否则离线期间攒下的 nextRefreshAt 不会被重新接管
    if (changed) notify()
  }

  function markOffline(error: unknown) {
    const changed = isOnline
    isOnline = false
    if (changed) notify()
    if (reportedOffline) return
    reportedOffline = true
    options.onError?.(errorOf(error))
  }

  function apply(next: QuotaSnapshot): boolean {
    if (disposed || !next || typeof next.boot !== "string") return false
    if (boot !== undefined && next.boot !== boot) {
      if (retired.has(next.boot)) return false
      retired.add(boot)
      boot = next.boot
      revision = -1
    } else if (boot === undefined) {
      boot = next.boot
    }
    if (next.revision <= revision) return false
    revision = next.revision

    providers = Array.isArray(next.providers) ? next.providers.map((p) => ({ ...p })) : []
    availablePids = Array.isArray(next.available) ? [...next.available] : []
    entries = new Map()
    for (const entry of next.entries ?? []) {
      entries.set(normID(entry.pid), {
        ...(entry.data === undefined ? {} : { data: entry.data }),
        status: toStatus(entry.status),
      })
    }
    notify()
    return true
  }

  function rpc(): QuotaRpc {
    // 唯一的宿主边界断言：definition 的运行时形状（id/methods/events）即协议本身。
    const call = options.client().rpc as unknown as (definition: typeof QuotaDefinition) => QuotaRpc
    return call(QuotaDefinition)
  }

  function ensureSubscribed() {
    if (disposed || controller !== undefined) return
    const active = new AbortController()
    let source: AsyncIterable<{ data: QuotaSnapshot }>
    try {
      source = rpc().events.subscribe("changed", { signal: active.signal })
    } catch (error) {
      markOffline(error)
      return
    }
    controller = active
    const signal = active.signal
    void (async () => {
      try {
        for await (const event of source) {
          if (signal.aborted) return
          // RPC 事件流覆盖所有项目；唯有直接响应能确认本窗口所请求的服务实例。
          if (event.data.boot === boot) apply(event.data)
        }
      } catch (error) {
        if (!signal.aborted) markOffline(error)
      } finally {
        if (controller === active) controller = undefined
      }
    })()
  }

  function probe(): Promise<string[]> {
    if (probeFlight) return probeFlight
    if (disposed) return Promise.resolve(available())
    probeFlight = (async () => {
      try {
        const next = await rpc().probe({})
        apply(next)
        markOnline()
        ensureSubscribed()
      } catch (error) {
        markOffline(error)
      } finally {
        probeFlight = undefined
      }
      return available()
    })()
    return probeFlight
  }

  async function load(pid: string): Promise<boolean> {
    if (disposed) return false
    try {
      const next = await rpc().load({ pids: [pid] })
      apply(next)
      markOnline()
      ensureSubscribed()
    } catch (error) {
      markOffline(error)
      return false
    }
    return entryFor(entries, pid)?.data !== undefined
  }

  function subscribe(fn: () => void): () => void {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }

  function available(): string[] {
    return [...availablePids]
  }

  function findProvider(pid: string): QuotaProviderInfo | undefined {
    const normalized = normID(pid)
    return providers.find((provider) => normID(provider.id) === normalized)
  }

  const store: QuotaStoreLike = {
    get: (pid) => entryFor(entries, pid)?.data,
    status(pid, now = Date.now()) {
      const entry = entryFor(entries, pid)
      if (!entry) return emptyStatus()
      const { nextRefreshAt, ...rest } = entry.status
      const { ageMs, stale } = quotaAge(rest.updatedAt, now)
      const phase = rest.hasData
        ? rest.error
          ? "error"
          : stale
            ? "stale"
            : "ready"
        : rest.fetching
          ? "loading"
          : rest.error
            ? "error"
            : "empty"
      return {
        ...rest,
        phase,
        stale,
        // 离线时数据仍展示，但不能说「正在更新」，也不暴露旧的刷新时刻（那会触发 250ms 空转）
        fetching: isOnline ? rest.fetching : false,
        ...(ageMs === undefined ? {} : { ageMs }),
        ...(isOnline && nextRefreshAt !== undefined ? { nextRefreshAt } : {}),
      }
    },
    nextCheckAt: (pid) => (isOnline ? entryFor(entries, pid)?.status.nextRefreshAt : undefined),
    load,
    subscribe,
  }

  return {
    store,
    online: () => isOnline,
    dispose() {
      if (disposed) return
      disposed = true
      controller?.abort()
      controller = undefined
      listeners.clear()
      probeFlight = undefined
    },
    listProviders: () => providers.map((provider) => ({ ...provider })),
    isQuotaProvider: (pid) => findProvider(pid) !== undefined,
    getProviderName: (pid) => findProvider(pid)?.name,
    getProviderRenderer: (pid) => findProvider(pid)?.renderer,
    available,
    probe,
    subscribe,
  }
}
