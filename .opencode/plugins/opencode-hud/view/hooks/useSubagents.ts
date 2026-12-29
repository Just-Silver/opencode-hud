// ─── ViewModel 片段：子代理列表 ───
// 结构数据来自 SessionInfo（宿主聚合列）；性能只对显示详情或运行中的条目按需读子会话消息。
// 心跳策略：仅存在运行中条目时开 1s 耗时（TUI 另开 80ms 动画帧）；全 idle 立即停。
// 桌面视图没有逐条展开、也不消费动画帧，用 { desktop: true } 只保留 1s。
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import type { HudData } from "./data.ts"
import type { PerfMessage, SubagentInfo } from "../../model/types.ts"
import { latestPerf } from "../../model/perf.ts"
import {
  buildRow,
  runningProviderIDs,
  sortRows,
  SPINNER_INTERVAL_MS,
  subagentIdsOf,
  subagentLabels,
  type ElapsedMemo,
  type SubagentRow,
} from "../../model/subagent.ts"

const sameIDs = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i])

// 桌面展开长历史会一次冒出几十条明细：同步分运行中/历史两条通道，
// 各有在途上限，既不打满宿主请求，也不让历史占住运行任务的额度。
// 上限属于整个桌面窗口，快速切会话时新旧 owner 共用同一份预算。
const RUNNING_SYNC_LIMIT = 3
const HISTORY_SYNC_LIMIT = 2

type SyncLane = "running" | "history"

export type SubagentSyncBudget = {
  /** 取得一个该车道的在途名额；没有空位返回 undefined。release 可重复调用，只归还一次。 */
  acquire(lane: SyncLane): (() => void) | undefined
  /** 名额归还时通知；桌面窗口内的每个 useSubagents 实例据此继续排队。 */
  onAvailable(listener: () => void): () => void
}

export function createSubagentSyncBudget(): SubagentSyncBudget {
  const active: Record<SyncLane, number> = { running: 0, history: 0 }
  const listeners = new Set<() => void>()
  const limitOf = (lane: SyncLane) => lane === "running" ? RUNNING_SYNC_LIMIT : HISTORY_SYNC_LIMIT
  return {
    acquire(lane) {
      if (active[lane] >= limitOf(lane)) return undefined
      active[lane]++
      let released = false
      return () => {
        if (released) return
        released = true
        active[lane]--
        for (const listener of [...listeners]) listener()
      }
    },
    onAvailable(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export type UseSubagentsOptions = {
  /** 桌面视图：明细常驻、无逐条展开，不需要 80ms 字形帧 */
  desktop?: boolean
  /** 桌面窗口级同步预算；未传时本实例自建一份（TUI 不使用） */
  syncBudget?: SubagentSyncBudget
}

// sessionID 传 getter：组件体只执行一次，传值会把 family/content 钉在首帧的会话上。
export function useSubagents(
  sessionID: () => string | undefined,
  data: () => HudData,
  options?: UseSubagentsOptions,
) {
  const desktop = options?.desktop === true
  const budget = options?.syncBudget ?? createSubagentSyncBudget()
  // 逐条展开态：组件级（侧边栏随会话重建，展开态不跨会话复用）
  const [expanded, setExpanded] = createSignal<Record<string, boolean>>({})
  const [visibleDetails, setVisibleDetails] = createSignal<readonly string[]>([], { equals: sameIDs })
  const [subTick, setSubTick] = createSignal(0)

  // family() 是整棵家族（只增不减）且含 root 自己：排除自身与根会话（见 subagentIdsOf）
  const subagentIds = createMemo<string[]>(() => {
    const id = sessionID()
    if (!id) return []
    return subagentIdsOf(id, data().session.family(id) ?? [], (other) => data().session.get(other)?.parentID)
  })

  // 运行中的 id 集合：perfTargets 与 rows 共用，避免同一轮为同一个 id 查两次 status
  const runningIds = createMemo<string[]>(
    () => {
      void subTick()
      return subagentIds().filter((id) => data().session.status(id) === "running")
    },
    [],
    { equals: sameIDs },
  )
  const runningSet = createMemo(() => new Set(runningIds()))

  // TUI 逐条展开，桌面汇报可见的已结束条目，两者都保留运行中性能。
  // 逐秒重算，但内容相等时复用上一轮数组引用，避免下游 perf/effect 每秒重跑一边。
  const perfTargets = createMemo<string[]>(
    () => {
      const state = expanded()
      const running = runningSet()
      const visible = new Set(visibleDetails())
      return subagentIds().filter((id) => state[id] === true || running.has(id) || visible.has(id))
    },
    [],
    { equals: sameIDs },
  )

  // 只对需要展示性能的条目读子会话消息：其余条目（未展开且已结束）不产生任何请求。
  // 不读 subTick —— 性能只在步结束写回 store 时变，不跟 1s 耗时心跳重算。
  const subagentPerf = createMemo<Record<string, { ttftMs?: number; tps?: number }>>(() => {
    const out: Record<string, { ttftMs?: number; tps?: number }> = {}
    for (const id of perfTargets()) {
      out[id] = latestPerf((data().session.message.list(id) ?? []) as PerfMessage[])
    }
    return out
  })

  // 展开 / 运行中时补一次子会话消息（宿主只给当前会话/标签页自动同步消息）。
  // 桌面：队列按当前可见目标重建，收历史、切会话时尚未发出的条目直接作废。
  // TUI：保持原来的逐目标直接补一次。sync.run 成功后同 key 短路；失败静默。
  // dedup 只覆盖一次连续可见期：目标离开可见集合后清掉，重新展开/重新挂载再交给宿主去重。
  const startedSync = new Set<string>()
  const inFlightSync = new Set<string>()
  let desiredSync = new Set<string>()
  let waitingRunning: string[] = []
  let waitingHistory: string[] = []
  let alive = true

  const launchSync = (id: string, release: () => void) => {
    if (startedSync.has(id) || inFlightSync.has(id)) {
      release()
      return
    }
    startedSync.add(id)
    inFlightSync.add(id)
    let result: Promise<unknown>
    try {
      result = Promise.resolve(data().session.message.sync(id))
    } catch (error) {
      result = Promise.reject(error)
    }
    result
      .then(() => {
        if (!desiredSync.has(id)) startedSync.delete(id)
      })
      .catch(() => {
        startedSync.delete(id)
      })
      .finally(() => {
        inFlightSync.delete(id)
        release()
      })
  }

  const pumpSync = () => {
    if (!alive) return
    while (waitingRunning.length > 0) {
      const release = budget.acquire("running")
      if (!release) break
      launchSync(waitingRunning.shift()!, release)
    }
    while (waitingHistory.length > 0) {
      const release = budget.acquire("history")
      if (!release) break
      launchSync(waitingHistory.shift()!, release)
    }
  }

  const unsubscribeAvailable = desktop ? budget.onAvailable(pumpSync) : undefined

  createEffect(() => {
    const targets = perfTargets()
    if (!desktop) {
      // TUI 保持原有取数：逐条展开，目标变化时直接补一次
      for (const id of targets) void data().session.message.sync(id).catch(() => {})
      return
    }
    const runningNow = runningSet()
    if (!alive) return
    desiredSync = new Set(targets)
    for (const id of startedSync) {
      if (!desiredSync.has(id) && !inFlightSync.has(id)) startedSync.delete(id)
    }
    waitingRunning = []
    waitingHistory = []
    for (const id of targets) {
      if (startedSync.has(id) || inFlightSync.has(id)) continue
      if (runningNow.has(id)) waitingRunning.push(id)
      else waitingHistory.push(id)
    }
    pumpSync()
  })

  onCleanup(() => {
    alive = false
    desiredSync = new Set()
    waitingRunning = []
    waitingHistory = []
    unsubscribeAvailable?.()
  })

  // 耗时高水位：跨 memo 重算保留，按本轮运行起点键控（起点变了即丢弃，见 model/subagent.ts）
  const elapsedHigh = new Map<string, ElapsedMemo>()

  // 模型/供应商目录：子代理与父会话同一 location，显示名按宿主导出解析
  const location = createMemo(() => {
    const id = sessionID()
    if (!id) return undefined
    return (data().session.get(id) as { location?: { directory: string; workspaceID?: string } } | undefined)
      ?.location
  })
  const models = createMemo(() => (location() ? (data().location.model.list(location()) ?? []) : []))
  const providers = createMemo(() => (location() ? (data().location.provider.list(location()) ?? []) : []))
  const agents = createMemo(() => (location() ? (data().location.agent.list(location()) ?? []) : []))

  const rows = createMemo<SubagentRow[]>(() => {
    void subTick() // 运行中条目靠它刷新耗时
    const now = Date.now()
    const state = expanded()
    const perf = subagentPerf()
    const running = runningSet()
    const catalog = { models: models(), providers: providers(), agents: agents() }
    const list: SubagentRow[] = []
    for (const id of subagentIds()) {
      const info = data().session.get(id) as SubagentInfo | undefined
      if (!info) continue
      list.push(
        buildRow(info, {
          running: running.has(id),
          expanded: state[id] === true,
          now,
          prevElapsed: elapsedHigh.get(id),
          perf: perf[id],
          labels: subagentLabels(info.model, catalog.models, catalog.providers, catalog.agents, info.agent),
        }),
      )
    }
    // 记录本轮高水位，供下一次重算钳位
    for (const row of list) {
      if (row.elapsedMs !== undefined && row.runStart !== undefined)
        elapsedHigh.set(row.id, { start: row.runStart, elapsedMs: row.elapsedMs })
    }
    return sortRows(list)
  })

  const anyRunning = createMemo(() => rows().some((row) => row.running))

  // 动画帧：只驱动行首字形，不参与 rows 重算（否则每 80ms 重建全部行对象）
  const [spinnerFrame, setSpinnerFrame] = createSignal(0)

  createEffect(() => {
    if (!anyRunning()) return
    const frameTimer = desktop ? undefined : setInterval(() => setSpinnerFrame((v) => v + 1), SPINNER_INTERVAL_MS)
    const tickTimer = setInterval(() => setSubTick((v) => v + 1), 1000)
    onCleanup(() => {
      if (frameTimer !== undefined) clearInterval(frameTimer)
      clearInterval(tickTimer)
    })
  })

  const toggle = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: prev[id] !== true }))
  }

  // 一键收起：清空展开表（内存态，不影响卡片自身的折叠）
  const collapseAll = () => setExpanded({})

  // 运行中子代理在用供应商：直接吃已组装的行，避免重复 session.get/status。
  // 逐秒重算的 rows 会产出新数组，这里按内容比较压掉无变化的通知，
  // 否则额度 ViewModel 会跟着这枚 1s 心跳整块重算。
  const activeProviderIDs = createMemo(() => runningProviderIDs(rows()), [], {
    equals: (a, b) => a.length === b.length && a.every((v, i) => v === b[i]),
  })

  return {
    rows,
    frame: spinnerFrame,
    toggle,
    collapseAll,
    setVisibleDetails,
    activeProviderIDs,
  }
}
