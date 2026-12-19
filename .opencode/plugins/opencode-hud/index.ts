// ─── Server 入口：桌面额度的 RPC 端点 ───
// 桌面窗口通过 ctx.client.rpc() 调这里；凭据、供应商 HTTP、SQLite 只在本机服务进程内。
// RPC 不收路径/集成 id：location 由宿主路由，供应商映射来自 context.provider.list()。
import { Plugin } from "@opencode/plugin"
import { createQuotaBackend } from "./quota/backend.ts"
import { QuotaRpcDefinition } from "./quota/rpc.ts"
import { integrationIDFromProviders, type QuotaHostProvider } from "./quota/host.ts"
import { quotaRegistry, quotaReady } from "./quota/index.ts"
import { normID } from "./shared/id.ts"

const MAX_LOAD_PIDS = 64

export default Plugin.define({
  id: "opencode-hud",
  async setup(context) {
    await quotaReady
    // provider.list() 是异步的，而凭据解析需要同步映射：这里缓存宿主快照，
    // 每次 probe/refresh 前重新同步（登录、换号、新增供应商都会在下一次额度查询前生效）。
    let hostProviders: QuotaHostProvider[] = []
    async function syncProviders(): Promise<boolean> {
      try {
        const listed = await context.provider.list()
        hostProviders = listed.data.map((provider) => ({
          id: provider.id,
          integrationID: provider.integrationID,
        }))
        return true
      } catch {
        return false
      }
    }

    const backend = createQuotaBackend({
      registry: quotaRegistry,
      host: {
        providerIntegrationID: (pid) => integrationIDFromProviders(hostProviders, pid),
        directory: () => context.location.directory,
      },
    })

    const registration = await context.rpc.register(QuotaRpcDefinition, {
      snapshot: async () => backend.snapshot(),
      probe: async () => {
        if (await syncProviders()) await backend.probe()
        return backend.snapshot()
      },
      load: async (input) => {
        const raw = (input as { pids?: unknown } | undefined)?.pids
        const candidates = Array.isArray(raw) ? raw.slice(0, MAX_LOAD_PIDS) : []
        const requested = new Set(candidates.filter((pid): pid is string => typeof pid === "string").map(normID))
        const pids = quotaRegistry.listProviders().flatMap(({ id }) => requested.has(normID(id)) ? [id] : [])
        // 请求频率仍由 QuotaStore 判定（最小间隔/退避/Retry-After）；这里只等待本轮落定
        await Promise.allSettled(pids.map((pid) => backend.store.load(pid)))
        return backend.snapshot()
      },
    })

    // 开始（更新中）与落定各通知一次，附带同一份快照；客户端按 revision 丢弃乱序
    const off = backend.subscribe(() => {
      void registration.events.emit("changed", backend.snapshot()).catch((error: unknown) => {
        console.error(`[opencode-hud] quota event failed: ${String(error)}`)
      })
    })

    return async () => {
      off()
      backend.dispose()
      await registration.dispose()
    }
  },
})
