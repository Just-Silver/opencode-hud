import { createSignal } from "solid-js"
import type { UpdateResult } from "../../update/apply.ts"

type Phase = "available" | "updating" | "done" | "failed"

export function useUpdateInstall(install: () => Promise<UpdateResult>, onUpdated?: () => void) {
  const [phase, setPhase] = createSignal<Phase>("available")
  const [error, setError] = createSignal("")

  async function run() {
    if (phase() !== "available") return
    setPhase("updating")
    try {
      const result = await install()
      if (!result.ok) {
        setError(result.message)
        setPhase("failed")
        return
      }
      setPhase("done")
      onUpdated?.()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setPhase("failed")
    }
  }

  return { phase, error, run }
}
