// ─── 更新模块：待应用的暂存更新 ───
// Desktop 只在退出阶段替换安装目录（运行期宿主持有插件目录句柄，见 update/apply.ts），
// 所以「已下载」和「已生效」是两件事：这份标记是唯一事实源。
// 必须落盘：宿主会热重载插件的 main 实例，进程内变量跨不过去。
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs"
import { dirname, join } from "path"
import { pluginDataDir } from "../shared/paths.ts"
import type { StagedUpdate } from "./apply.ts"

export type PendingUpdate = StagedUpdate & {
  version: string
  restart: boolean // 应用后是否自动重启应用
  at: number
}

export type UpdateApplyResult = {
  at: number
  version: string
  ok: boolean
  message?: string
}

export function pendingUpdatePath(): string {
  return join(pluginDataDir(), "pending-update.json")
}

// 上一次退出时应用更新的结果；失败原因靠它留给下一次启动排查
export function applyResultPath(): string {
  return join(pluginDataDir(), "update-apply.json")
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0
}

export function readPendingUpdate(path: string = pendingUpdatePath()): PendingUpdate | undefined {
  try {
    const json = JSON.parse(readFileSync(path, "utf8")) as Partial<PendingUpdate>
    if (!isText(json.version) || !isText(json.container) || !isText(json.stage) || !isText(json.pluginDir)) return undefined
    // 暂存内容不在了就当作没有待办：不能拿一份不完整的树去覆盖安装
    if (!existsSync(join(json.stage, "tui.tsx"))) return undefined
    return {
      version: json.version,
      container: json.container,
      stage: json.stage,
      pluginDir: json.pluginDir,
      restart: json.restart === true,
      at: typeof json.at === "number" ? json.at : 0,
    }
  } catch {
    return undefined // 缺失/损坏：按没有待办处理（安静）
  }
}

export function writePendingUpdate(pending: PendingUpdate, path: string = pendingUpdatePath()): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(pending), "utf8")
}

export function clearPendingUpdate(path: string = pendingUpdatePath()): void {
  try {
    rmSync(path, { force: true })
  } catch {
    // 清不掉不影响结果：下次读到的标记会因暂存缺失而失效
  }
}

export function writeApplyResult(result: UpdateApplyResult, path: string = applyResultPath()): void {
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify(result), "utf8")
  } catch {
    // 结果文件只是排查线索，写不进去不改变应用结果
  }
}
