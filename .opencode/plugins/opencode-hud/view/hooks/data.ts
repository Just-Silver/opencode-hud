import type { usePlugin } from "@opencode/plugin/tui"

type Data = ReturnType<typeof usePlugin>["data"]

export type HudData = {
  session: Pick<Data["session"], "get" | "family" | "status"> & {
    message: Pick<Data["session"]["message"], "list" | "sync">
  }
  location: Pick<Data["location"], "model" | "provider" | "agent">
}
