// ─── 桌面额度镜像：Server RPC 快照的状态机（无 Rune / 无定时器依赖，可单测） ───
// 与旧桌面 quota/remote.ts 同一协议语义：boot 区分服务端实例、revision 丢弃乱序、
// 离线时保留缓存但不再显示「更新中」与旧刷新时刻。
import { quotaAge } from "../model/quota-policy.ts"
import type { QuotaData, QuotaStatus } from "../model/types.ts"
import { normID } from "../shared/id.ts"
import type {
  QuotaProviderInfo,
  QuotaSnapshot,
  QuotaWireError,
  QuotaWireStatus,
} from "../quota/contract.ts"

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

// Server.RpcAsync 返回 `{ok,status,json,text}`；服务端 RPC 处理器的响应体是 `{output: snapshot}`；
// SSE 事件可能再包一层 `{data: ...}`。逐层拆到带 `boot` 的快照为止。
export function unwrapQuotaSnapshot(input: unknown): QuotaSnapshot | undefined {
  let value: unknown = input
  const response = record(value)
  if (response && "json" in response && !("boot" in response)) value = response.json
  let obj = record(value)
  for (let depth = 0; depth < 4 && obj && !("boot" in obj); depth++) {
    if ("output" in obj) {
      obj = record(obj.output)
    } else if ("data" in obj) {
      obj = record(obj.data)
    } else {
      break
    }
  }
  if (!obj || typeof obj.boot !== "string") return undefined
  if (typeof obj.revision !== "number" || !Number.isFinite(obj.revision)) return undefined
  if (!Array.isArray(obj.providers) || !Array.isArray(obj.available) || !Array.isArray(obj.entries)) return undefined
  if (typeof obj.now !== "number" || !Number.isFinite(obj.now)) return undefined
  return obj as unknown as QuotaSnapshot
}

function emptyStatus(): QuotaStatus {
  return { phase: "empty", hasData: false, fetching: false, stale: false }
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
      : {
          error: {
            code: error.code,
            ...(error.status === undefined ? {} : { status: error.status }),
            message: "",
          },
        }),
  }
}

export type QuotaMirrorEntry = { data?: QuotaData; status: QuotaStatus }

export function createQuotaMirror() {
  let providers: QuotaProviderInfo[] = []
  let availablePids: string[] = []
  let entries = new Map<string, QuotaMirrorEntry>()
  let boot: string | undefined
  let revision = -1
  const retired = new Set<string>()
  let online = false
  const listeners = new Set<() => void>()

  function notify() {
    for (const fn of [...listeners]) fn()
  }

  function entryFor(pid: string): QuotaMirrorEntry | undefined {
    return entries.get(normID(pid))
  }

  // 返回 true 表示采纳了新快照（boot 切换或 revision 前进），调用方据此刷新界面
  function apply(next: QuotaSnapshot | undefined): boolean {
    if (!next || typeof next.boot !== "string") return false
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
      if (!entry || typeof entry.pid !== "string") continue
      entries.set(normID(entry.pid), {
        ...(entry.data === undefined ? {} : { data: entry.data }),
        status: toStatus(entry.status),
      })
    }
    notify()
    return true
  }

  function markOnline() {
    const changed = !online
    online = true
    if (changed) notify()
  }

  function markOffline() {
    const changed = online
    online = false
    if (changed) notify()
  }

  // 切换 server/directory 后旧镜像全部作废：listeners 保留，其余状态与 boot/revision 归零
  function reset() {
    providers = []
    availablePids = []
    entries = new Map()
    boot = undefined
    revision = -1
    retired.clear()
    online = false
    notify()
  }

  function findProvider(pid: string): QuotaProviderInfo | undefined {
    const normalized = normID(pid)
    return providers.find((provider) => normID(provider.id) === normalized)
  }

  function statusOf(pid: string, now: number = Date.now()): QuotaStatus {
    const entry = entryFor(pid)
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
      // 离线时数据仍展示，但不能说「正在更新」，也不暴露旧的刷新时刻（那会触发空转）
      fetching: online ? rest.fetching : false,
      ...(ageMs === undefined ? {} : { ageMs }),
      ...(online && nextRefreshAt !== undefined ? { nextRefreshAt } : {}),
    }
  }

  return {
    apply,
    markOnline,
    markOffline,
    reset,
    subscribe(fn: () => void): () => void {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    online: () => online,
    get: (pid: string) => entryFor(pid)?.data,
    status: statusOf,
    nextCheckAt: (pid: string): number | undefined => (online ? entryFor(pid)?.status.nextRefreshAt : undefined),
    available: () => [...availablePids],
    listProviders: () => providers.map((provider) => ({ ...provider })),
    isQuotaProvider: (pid: string) => findProvider(pid) !== undefined,
    providerName: (pid: string) => findProvider(pid)?.name,
    providerRenderer: (pid: string) => findProvider(pid)?.renderer,
    entryPids: () => [...entries.keys()],
  }
}

export type QuotaMirror = ReturnType<typeof createQuotaMirror>

// 路由键：server 标识与 directory 任一变化都意味着额度对应的服务端/项目已切换。
export function quotaRouteKeyOf(
  routed: { serverId?: unknown; directory?: unknown } | null | undefined,
): string {
  const serverId = typeof routed?.serverId === "string" ? routed.serverId : ""
  const directory = typeof routed?.directory === "string" ? routed.directory : ""
  return `${serverId}\u0000${directory}`
}

// 请求代次守卫：切换路由时递增；发起请求时捕获代次，返回后 stale 则丢弃结果。
export type EpochGuard = {
  current(): number
  bump(): number
  stale(captured: number): boolean
}

export function createEpochGuard(): EpochGuard {
  let epoch = 0
  return {
    current: () => epoch,
    bump: () => {
      epoch++
      return epoch
    },
    stale: (captured: number) => captured !== epoch,
  }
}
