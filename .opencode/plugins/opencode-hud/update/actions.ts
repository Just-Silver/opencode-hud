import { applyUpdate, type ApplyUpdateDeps } from "./apply.ts"
import { checkForUpdate, markUpdated, type UpdateCheckDeps } from "./index.ts"

export async function installUpdate(deps: ApplyUpdateDeps, check?: UpdateCheckDeps) {
  const result = await applyUpdate(deps)
  if (result.ok) markUpdated(check?.now?.(), check?.cachePath)
  return result
}

export async function installOfferedUpdate(deps: ApplyUpdateDeps, check?: UpdateCheckDeps) {
  const offered = await checkForUpdate(check)
  if (offered?.latestVersion !== deps.version) {
    return { ok: false as const, message: "该版本不是本机检测到的更新，请重新检查。" }
  }
  return installUpdate(deps, check)
}
