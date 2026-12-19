// ─── 更新模块：更新检查（带磁盘缓存节流） ───
// 启动时查询 GitHub 最新 Release 的 tag，与本地 VERSION 对比；落后则在侧边栏提示。
//
// 两条设计原则：
//   1. 静默失败：网络失败 / 无 Release / 本地超前 → 一律不打扰（返回 undefined）。
//   2. 少联网：结果落盘（见 updateCachePath），跨进程共享，避免每次启动都打网络。
//      节流规则见 update/check.ts。
//
// 端点：刻意不用 api.github.com（未认证限流 60 次/小时，且部分网络直接 403），
// 改用 github.com 的 `/releases/latest` 302 跳转——Location 尾部即 tag，无频率限制。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs"
import { dirname, join } from "path"
import { pluginDataDir } from "../shared/paths.ts"
import {
  isCacheFresh,
  parseUpdateCache,
  resolveUpdate,
  runUpdateCheck,
  UPDATE_CHECK_FAILURE_BACKOFF_MS,
  UPDATE_CHECK_SUCCESS_TTL_MS,
  UPDATE_CHECK_TIMEOUT_MS,
  type UpdateCheckCache,
  type UpdateInfo,
} from "./check.ts"
import { parseTrustedReleaseLocation, RELEASES_LATEST_URL } from "./release.ts"
import { VERSION } from "./version.ts"

export { REPO, RELEASES_LATEST_URL } from "./release.ts"
export {
  isCacheFresh,
  resolveUpdate,
  UPDATE_CHECK_FAILURE_BACKOFF_MS,
  UPDATE_CHECK_SUCCESS_TTL_MS,
  UPDATE_CHECK_TIMEOUT_MS,
}
export type { UpdateCheckCache, UpdateInfo }

// 缓存文件路径：插件自己的应用数据目录（见 shared/paths.ts）
export function updateCachePath(): string {
  return join(pluginDataDir(), "update-check.json")
}

// 读缓存（零网络）；无文件 / 损坏 / 形状不符 → undefined（静默）
export function readUpdateCache(path: string): UpdateCheckCache | undefined {
  try {
    if (!existsSync(path)) return undefined
    return parseUpdateCache(readFileSync(path, "utf8"))
  } catch {
    return undefined
  }
}

// 写缓存（静默：只读目录 / 写盘失败一律吞掉，不影响功能）
export function writeUpdateCache(path: string, cache: UpdateCheckCache): void {
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify(cache), "utf8")
  } catch {
    /* 静默 */
  }
}

// 更新成功后调用：把缓存标记为「已是最新」（清空 latest + 刷新成功时间）
// → 横幅立即消失，且 24h 内不再联网（避免刚更新完又提示；重启后新版本 VERSION 也会自然对齐）
export function markUpdated(now: number = Date.now(), cachePath: string = updateCachePath()): void {
  writeUpdateCache(cachePath, { lastAttemptAt: now, lastSuccessAt: now })
}

// 拉取远程最新 Release 的 tag；超时 / 任何失败 / 非受信跳转 → undefined（静默）
export async function fetchLatestTag(
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = UPDATE_CHECK_TIMEOUT_MS,
): Promise<string | undefined> {
  try {
    const res = await fetchImpl(RELEASES_LATEST_URL, {
      redirect: "manual", // 只读 3xx 的 Location，不下载 Release 页面
      headers: { "User-Agent": "opencode-hud" },
      signal: AbortSignal.timeout(timeoutMs), // 网络挂起时 8s 后中止（按失败处理）
    })
    if (res.status < 300 || res.status >= 400) return undefined
    return parseTrustedReleaseLocation(res.headers.get("location"))
  } catch {
    return undefined // 超时 / 网络异常 → 静默
  }
}

// 可注入依赖（测试用；生产走默认实现）
export type UpdateCheckDeps = {
  fetchTag?: typeof fetchLatestTag
  readCache?: (path: string) => UpdateCheckCache | undefined
  writeCache?: (path: string, cache: UpdateCheckCache) => void
  cachePath?: string
  now?: () => number
}

// 便捷入口：带缓存节流，返回"是否有更新 + 提示信息"
export async function checkForUpdate(deps: UpdateCheckDeps = {}): Promise<UpdateInfo | undefined> {
  const fetchTag = deps.fetchTag ?? fetchLatestTag
  const readCache = deps.readCache ?? readUpdateCache
  const writeCache = deps.writeCache ?? writeUpdateCache
  const cachePath = deps.cachePath ?? updateCachePath()
  return runUpdateCheck({
    fetchTag: () => fetchTag(),
    readCache: () => readCache(cachePath),
    writeCache: (cache) => writeCache(cachePath, cache),
    now: (deps.now ?? Date.now)(),
  })
}

// 供测试直接导入
export { VERSION }
