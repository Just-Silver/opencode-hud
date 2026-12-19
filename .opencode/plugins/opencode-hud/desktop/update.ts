// ─── Rune 桌面更新检查：版本源 + App 数据文件缓存（纯逻辑，可注入测试） ───
// api.github.com 匿名限流 60 次/小时，共享出口容易 403；优先读 raw 的 main 分支 VERSION，
// 失败再回退 api.github.com releases/latest。Rune 的 Http.FetchAsync 跟随重定向且不暴露最终 URL，
// 无法沿用 github.com `/releases/latest` 的 302 Location。
import { parseUpdateCache, runUpdateCheck, type UpdateInfo } from "../update/check.ts"
import { parseFormalTag, releasePageUrl } from "../update/release.ts"

export const DESKTOP_UPDATE_VERSION_URL =
  "https://raw.githubusercontent.com/Just-Silver/opencode-hud/main/.opencode/plugins/opencode-hud/update/version.ts"
export const DESKTOP_UPDATE_API_URL = "https://api.github.com/repos/Just-Silver/opencode-hud/releases/latest"
export const DESKTOP_UPDATE_CACHE_FILE = "update-check.json"

export function parseVersionFromSource(text: unknown): string | undefined {
  if (typeof text !== "string") return undefined
  const match = /export\s+const\s+VERSION\s*=\s*"([^"]+)"/.exec(text)
  if (!match) return undefined
  const tag = `v${match[1]}`
  return parseFormalTag(tag) ? tag : undefined
}

export function parseLatestTagFromApi(json: unknown): string | undefined {
  if (typeof json !== "object" || json === null) return undefined
  const tag = (json as { tag_name?: unknown }).tag_name
  return typeof tag === "string" && tag.length > 0 && parseFormalTag(tag) ? tag : undefined
}

export type DesktopUpdateCheckDeps = {
  fetchTag: () => Promise<string | undefined>
  readCacheText: () => Promise<string | null>
  writeCacheText: (text: string) => Promise<void>
  now: number
}

export async function checkDesktopUpdateFor(deps: DesktopUpdateCheckDeps): Promise<UpdateInfo | undefined> {
  let cacheText: string | null = null
  try {
    cacheText = await deps.readCacheText()
  } catch {
    cacheText = null
  }
  const cache = parseUpdateCache(cacheText)
  let pendingWrite: string | undefined
  const info = await runUpdateCheck({
    fetchTag: deps.fetchTag,
    readCache: () => cache,
    writeCache: (next) => {
      pendingWrite = JSON.stringify(next)
    },
    now: deps.now,
  })
  if (pendingWrite !== undefined) {
    try {
      await deps.writeCacheText(pendingWrite)
    } catch {
      // 缓存写盘失败不影响本次提示
    }
  }
  return info
}

export function releaseUrlForVersion(version: string): string | undefined {
  const tag = `v${version}`
  return parseFormalTag(tag) ? releasePageUrl(tag) : undefined
}

export function installCommandFor(platform: string): string {
  if (platform === "windows") {
    return "irm https://raw.githubusercontent.com/Just-Silver/opencode-hud/main/install.ps1 | iex"
  }
  return "curl -fsSL https://raw.githubusercontent.com/Just-Silver/opencode-hud/main/install.sh | bash"
}
