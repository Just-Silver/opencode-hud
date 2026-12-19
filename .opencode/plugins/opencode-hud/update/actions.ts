import { applyUpdate, type ApplyUpdateDeps } from "./apply.ts"
import { markUpdated, type UpdateCheckDeps } from "./index.ts"

export async function installUpdate(deps: ApplyUpdateDeps, check?: UpdateCheckDeps) {
  const result = await applyUpdate(deps)
  if (result.ok) markUpdated(check?.now?.(), check?.cachePath)
  return result
}
