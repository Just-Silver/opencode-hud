// ─── Rune 桌面更新检查：GitHub API + App 数据文件缓存（纯逻辑，可注入测试） ───
// Rune 的 Http.FetchAsync 跟随重定向且不暴露最终 URL，无法沿用 github.com `/releases/latest`
// 的 302 Location 读取；改为读 api.github.com 的 releases/latest（24h 磁盘缓存，限流可忽略）。
import { parseUpdateCache, runUpdateCheck, type UpdateInfo } from "../update/check.ts"
import { parseFormalTag, releasePageUrl } from "../update/release.ts"

export const DESKTOP_UPDATE_API_URL = "https://api.github.com/repos/Just-Silver/opencode-hud/releases/latest"
export const DESKTOP_UPDATE_CACHE_FILE = "update-check.json"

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
