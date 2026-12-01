// ─── 本机额度后端：TUI 与 Server 共用同一份 registry + 凭据探测 + QuotaStore ───
// 入口注入 registry（quota/index.ts 的发现结果）与宿主映射；Server 用宿主 provider.list()/location，
// TUI 用 setup 绑定的 host.ts。请求节奏、退避、并发去重全部由 model/quota.ts 的 QuotaStore 决定。
import { QUOTA_REFRESH_MS, QuotaStore, type QuotaKeyResolution } from "../model/quota.ts"
import type { QuotaData, QuotaStatus } from "../model/types.ts"
import { hostDirectory, hostIntegrationID, type QuotaHostSource } from "./host.ts"
import { resolveProviderCredential } from "./key.ts"
import type { QuotaBackend, QuotaProviderInfo, QuotaSnapshot, QuotaWireStatus } from "./contract.ts"

export type QuotaRegistry = {
  isQuotaProvider(pid: string): boolean
  getProviderApiUrl(pid: string): string | undefined
  getProviderRenderer(pid: string): string | undefined
  fetchQuota(pid: string, apiUrl: string, key: string): Promise<QuotaData | undefined>
  listProviders(): { id: string; name: string }[]
  getProviderName(pid: string): string | undefined
}

export type CreateQuotaBackendOptions = {
  registry: QuotaRegistry
  /** 缺省读 host.ts 的 setup 绑定（TUI）；Server 显式注入宿主映射。 */
  host?: QuotaHostSource
  /** 可注入用于测试；生产走 key.ts。 */
  resolveKey?(pid: string): Promise<QuotaKeyResolution>
  now?(): number
  log?(level: "warn" | "error", message: string): void
}

export type QuotaLocalBackend = QuotaBackend & {
  snapshot(): QuotaSnapshot
  /** 释放 store 订阅（Server 插件卸载时调用；TUI 随进程结束）。 */
  dispose(): void
}

function defaultLog(level: "warn" | "error", message: string): void {
  if (level === "error") console.error(`[opencode-hud] ${message}`)
  else console.warn(`[opencode-hud] ${message}`)
}

function wireStatus(status: QuotaStatus): QuotaWireStatus {
  const { error, ...rest } = status
  if (!error) return rest
  return {
    ...rest,
    error: {
      code: error.code,
      ...(error.status === undefined ? {} : { status: error.status }),
    },
  }
}

function wireData(data: QuotaData): QuotaData {
  return {
    items: data.items.map(({ label, percent, text, hint }) => ({
      label,
      // 宿主在 JSON 序列化前校验；可选字段必须省略，不能显式传 undefined。
      ...(percent === undefined ? {} : { percent }),
      ...(text === undefined ? {} : { text }),
      ...(hint === undefined ? {} : { hint }),
    })),
  }
}

export function createQuotaBackend(options: CreateQuotaBackendOptions): QuotaLocalBackend {
  const registry = options.registry
  const host = options.host
  const now = options.now ?? (() => Date.now())
  const log = options.log ?? defaultLog

  const resolveKey =
    options.resolveKey ??
    ((pid: string) =>
      resolveProviderCredential(pid, {
        cwd: host ? host.directory() : hostDirectory(),
        integrationID: host ? host.providerIntegrationID(pid) : hostIntegrationID(pid),
      }))

  // Server 进程重启后 revision 归零；客户端靠 boot 识别「这是一个新服务端」。
  const boot = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  let revision = 0
  let listeners = new Set<() => void>()

  function publish() {
    revision++
    for (const fn of [...listeners]) fn()
  }

  const store = new QuotaStore({
    apiUrlFor: registry.getProviderApiUrl,
    resolveKey,
    fetch: registry.fetchQuota,
    log,
    now,
  })
  const offStore = store.subscribe(publish)

  // 凭据探测缓存：只回答「有没有可用 token」，5min TTL 与 TUI 原行为一致；并发只跑一轮。
  let probedAt = 0
  let probedHits: string[] = []
  let probing: Promise<string[]> | undefined

  function probe(): Promise<string[]> {
    if (probing) return probing
    if (probedAt !== 0 && now() - probedAt < QUOTA_REFRESH_MS) return Promise.resolve([...probedHits])
    probing = (async () => {
      try {
        const hits: string[] = []
        for (const { id } of registry.listProviders()) {
          const credential = await resolveKey(id).catch(() => undefined)
          if (credential) hits.push(id)
        }
        probedAt = now()
        probedHits = hits
        publish()
        return [...hits]
      } finally {
        probing = undefined
      }
    })()
    return probing
  }

  function providers(): QuotaProviderInfo[] {
    return registry.listProviders().map(({ id, name }) => {
      const renderer = registry.getProviderRenderer(id)
      return renderer === undefined ? { id, name } : { id, name, renderer }
    })
  }

  function snapshot(): QuotaSnapshot {
    const at = now()
    const entries: QuotaSnapshot["entries"] = []
    for (const { id } of registry.listProviders()) {
      const status = store.status(id, at)
      // 从未请求过、也没有任何状态 → 不出条目；失败但无缓存仍要出（前端显示重试）。
      if (
        !status.hasData &&
        !status.fetching &&
        status.error === undefined &&
        status.updatedAt === undefined &&
        status.nextRefreshAt === undefined
      ) {
        continue
      }
      const data = store.get(id)
      entries.push({
        pid: id,
        ...(data === undefined ? {} : { data: wireData(data) }),
        status: wireStatus(status),
      })
    }
    return {
      boot,
      revision,
      now: at,
      providers: providers(),
      available: [...probedHits],
      entries,
    }
  }

  return {
    store,
    snapshot,
    listProviders: () => registry.listProviders(),
    isQuotaProvider: registry.isQuotaProvider,
    getProviderName: registry.getProviderName,
    getProviderRenderer: registry.getProviderRenderer,
    available: () => [...probedHits],
    probe,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    dispose() {
      offStore()
      listeners = new Set()
    },
  }
}
