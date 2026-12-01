/** @jsxImportSource @opentui/solid */
import { usePlugin } from "@opencode/plugin/tui"
import { useSessionPerformance } from "./view/hooks/useSessionPerformance.ts"
import { PerfFooter } from "./view/PerfFooter.tsx"

// 输入框上方性能行（首字 + 速度）。
// 数据全来自宿主内存投影：session.message.list() 里的每条 assistant 消息。
// 宿主在 session.step.ended 时把 tokens / time.completed 写回该消息，memo 随之重算——
// 因此每个步结束都会刷新一次，生成过程中保持上一步的值不动（不估算、不插值、无定时器）。
export function FooterPerf(props: { sessionID?: string }) {
  const ctx = usePlugin()

  const perf = useSessionPerformance(() => props.sessionID, () => ctx.data)

  return <PerfFooter sessionID={props.sessionID} ttftMs={perf().ttftMs} tps={perf().tps} />
}
