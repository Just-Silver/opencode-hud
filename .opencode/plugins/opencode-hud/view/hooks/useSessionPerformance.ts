import { createMemo } from "solid-js"
import { latestPerf } from "../../model/perf.ts"
import type { PerfMessage } from "../../model/types.ts"
import type { HudData } from "./data.ts"

export function sessionPerformance(sessionID: string | undefined, data: HudData) {
  return latestPerf(sessionID ? ((data.session.message.list(sessionID) ?? []) as PerfMessage[]) : [])
}

export function useSessionPerformance(sessionID: () => string | undefined, data: () => HudData) {
  return createMemo(() => sessionPerformance(sessionID(), data()))
}
