import { applyUpdate, type ApplyUpdateDeps } from "./apply.ts"
import { checkForUpdate, markUpdated, type UpdateCheckDeps } from "./index.ts"

export async function installUpdate(deps: ApplyUpdateDeps, check?: UpdateCheckDeps) {
  const result = await applyUpdate(deps)
  // 只暂存（Desktop）时新版本还没生效：更新提示要留到退出应用成功后才消。
  if (result.ok && !result.staged) markUpdated(check?.now?.(), check?.cachePath)
  return result
}

export async function installOfferedUpdate(deps: ApplyUpdateDeps, check?: UpdateCheckDeps) {
  const offered = await checkForUpdate(check)
  if (offered?.latestVersion !== deps.version) {
    return { ok: false as const, message: "该版本不是本机检测到的更新，请重新检查。" }
  }
  return installUpdate(deps, check)
}
