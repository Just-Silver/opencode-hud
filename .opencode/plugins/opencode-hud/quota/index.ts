// ─── 统一前缀：此插件所有 quota 逻辑由此分发 ───
// 供应商自动发现：运行时扫描 quota/providers/<name>.ts，凡导出 provider 即视为一个查询。
// 加载机制（opencode 源码确认）：TUI 插件由 bun 运行时逐文件动态 import（plugin/loader.ts
// `await import(entry)`），无打包器、无 import.meta.glob；本模块用同款机制（fs 扫描 + 动态
// import）实现运行时发现。新增供应商 = 只新增 providers/<name>.ts 一个文件，热重载即生效。
//
// Rune 桌面把插件目录内所有脚本都送进 Psychoscript 编译器：这里不能用 import.meta（new.target
// 报错）或顶层 await（解析失败）。因此改为模块求值后立即启动异步发现并导出 quotaReady，
// Server / TUI 入口 await quotaReady 后再构造后端；测试也 await 它。
import { readdirSync } from "fs"
import { dirname, join } from "path"
import { fileURLToPath } from "url"
import { createRegistry, type ProviderRegistration } from "./registry.ts"

// 从调用栈定位当前模块文件：Node 是 file:// URL，Bun 是本地路径（Windows 带盘符）。
function moduleFile(): string | undefined {
  const stack = new Error().stack
  if (typeof stack !== "string") return undefined
  for (const line of stack.split("\n")) {
    const url = /file:\/\/.*?\/quota\/index\.ts/.exec(line)?.[0]
    if (url) {
      try {
        return fileURLToPath(url)
      } catch {
        // 继续尝试路径格式
      }
    }
    const win = /[A-Za-z]:[\\/].*?[\\/]quota[\\/]index\.ts/.exec(line)?.[0]
    if (win) return win
    const posix = /\/.*?\/quota\/index\.ts/.exec(line)?.[0]
    if (posix) return posix
  }
  return undefined
}

function providersDir(): string {
  const file = moduleFile()
  if (!file) throw new Error("无法定位 providers 目录（模块非磁盘加载）")
  return join(dirname(file), "providers")
}

async function discoverProviders(): Promise<ProviderRegistration[]> {
  const out: ProviderRegistration[] = []
  for (const name of readdirSync(providersDir())) {
    if (!name.endsWith(".ts") && !name.endsWith(".tsx")) continue
    const mod = (await import(`./providers/${name}`)) as { provider?: ProviderRegistration }
    if (mod.provider) out.push(mod.provider)
  }
  return out
}

let registry = createRegistry([])
let resolveReady: (() => void) | undefined
let rejectReady: ((reason: unknown) => void) | undefined

// 模块加载时启动发现；失败时让等待方拿到真实错误（不静默降级成空注册表）
export const quotaReady = new Promise<void>((resolve, reject) => {
  resolveReady = resolve
  rejectReady = reject
})

void discoverProviders().then(
  (providers) => {
    registry = createRegistry(providers)
    resolveReady?.()
  },
  (error) => {
    rejectReady?.(error)
  },
)

const isQuotaProvider = (pid: string): boolean => registry.isQuotaProvider(pid)
const getProviderApiUrl = (pid: string): string | undefined => registry.getProviderApiUrl(pid)
const getProviderRenderer = (pid: string): string | undefined => registry.getProviderRenderer(pid)
const fetchQuota = (pid: string, apiUrl: string, key: string) => registry.fetchQuota(pid, apiUrl, key)
const listProviders = () => registry.listProviders()
const getProviderName = (pid: string): string | undefined => registry.getProviderName(pid)

// 结构化导出：TUI / Server 直接把它交给 createQuotaBackend({ registry })
const quotaRegistry = {
  isQuotaProvider,
  getProviderApiUrl,
  getProviderRenderer,
  fetchQuota,
  listProviders,
  getProviderName,
}

export {
  isQuotaProvider,
  getProviderApiUrl,
  getProviderRenderer,
  fetchQuota,
  listProviders,
  getProviderName,
  quotaRegistry,
}
