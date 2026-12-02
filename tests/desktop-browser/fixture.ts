// 浏览器回归入口：只替换宿主的 session/location 数据接口，其余全部走生产代码
// （真实 HudView + useSubagents 桌面模式）。不读真实安装、会话或网络凭据。
import { createComponent, createSignal, Show } from "solid-js"
import { render } from "solid-js/web"
import { HudView, hudStyles } from "../../.opencode/plugins/opencode-hud/desktop/view.ts"
import type { HudData } from "../../.opencode/plugins/opencode-hud/view/hooks/data.ts"
import { useSubagents, createSubagentSyncBudget } from "../../.opencode/plugins/opencode-hud/view/hooks/useSubagents.ts"
import type { PerfMessage, QuotaRow, SubagentInfo } from "../../.opencode/plugins/opencode-hud/model/types.ts"

const NOW = Date.now()
const params = new URLSearchParams(location.search)
const initialSession = params.get("session") ?? "root-default"

type AgentSpec = {
  id: string
  title: string
  running?: boolean
  endedAgoMs?: number
  outcome?: "succeeded" | "failed" | "interrupted"
}

function done(id: string, title: string, endedAgoMs: number): AgentSpec {
  return { id, title, endedAgoMs, outcome: "succeeded" }
}

const scenarios: Record<string, AgentSpec[]> = {
  "root-context": [],
  "root-default": [
    { id: "default-running-a", title: "默认运行任务 A", running: true },
    { id: "default-running-b", title: "默认运行任务 B", running: true },
    done("default-done-1", "默认完成 1", 1_000),
    done("default-done-2", "默认完成 2", 2_000),
    done("default-done-3", "默认完成 3", 3_000),
    done("default-done-4", "默认完成 4", 4_000),
    done("default-done-5", "默认完成 5", 5_000),
    done("default-done-6", "默认完成 6（折叠）", 6_000),
    done("default-done-7", "默认完成 7（折叠）", 7_000),
    done("default-done-8", "默认完成 8（折叠）", 8_000),
  ],
  "root-long": [
    ...Array.from({ length: 4 }, (_, index) => ({
      id: `long-running-${index + 1}`, title: `长历史运行任务 ${index + 1}`, running: true,
    })),
    ...Array.from({ length: 30 }, (_, index) =>
      done(`long-done-${index + 1}`, `长历史完成 ${index + 1}`, (index + 1) * 1_000),
    ),
  ],
  "root-empty": [],
}

const agentsById = new Map<string, AgentSpec>()
for (const list of Object.values(scenarios)) for (const agent of list) agentsById.set(agent.id, agent)

const [session, setSessionSignal] = createSignal(initialSession)
const [revision, bumpRevision] = createSignal(0)
const running = new Set<string>(
  Object.values(scenarios).flat().filter((agent) => agent.running).map((agent) => agent.id),
)

function infoOf(agent: AgentSpec): SubagentInfo {
  const elapsed = agent.running ? 132_000 : agent.endedAgoMs! + 60_000
  const created = NOW - elapsed
  return {
    id: agent.id,
    parentID: "root",
    agent: "build",
    title: agent.title,
    tokens: { input: 1_200, output: 400, reasoning: 20, cache: { read: 3_000, write: 100 } },
    model: { id: "model-a", providerID: "provider-a" },
    time: agent.running ? { created, updated: NOW } : { created, idle: NOW - agent.endedAgoMs! },
    ...(agent.outcome ? { outcome: agent.outcome } : {}),
  }
}

type SyncCall = { id: string; lane: "running" | "history" }

const syncCalls: SyncCall[] = []
const pendingSyncs: Array<{ id: string; lane: "running" | "history"; resolve: () => void }> = []
const inFlight = new Set<string>()
let runningInFlight = 0
let historyInFlight = 0
let maxRunningInFlight = 0
let maxHistoryInFlight = 0
let maxTotalInFlight = 0
let markIndex = 0

function fakeSync(id: string): Promise<void> {
  const lane = running.has(id) ? "running" : "history"
  syncCalls.push({ id, lane })
  inFlight.add(id)
  if (lane === "running") {
    runningInFlight++
    maxRunningInFlight = Math.max(maxRunningInFlight, runningInFlight)
  } else {
    historyInFlight++
    maxHistoryInFlight = Math.max(maxHistoryInFlight, historyInFlight)
  }
  maxTotalInFlight = Math.max(maxTotalInFlight, inFlight.size)
  return new Promise<void>((resolve) => {
    pendingSyncs.push({ id, lane, resolve })
  })
}

function releaseAll(): void {
  const pending = pendingSyncs.splice(0)
  for (const { id, lane, resolve } of pending) {
    if (!inFlight.delete(id)) continue
    if (lane === "running") runningInFlight--
    else historyInFlight--
    resolve()
  }
}

function syncStats() {
  return {
    calls: syncCalls.map((call, index) => ({ ...call, index })),
    inFlight: inFlight.size,
    runningInFlight,
    historyInFlight,
    maxRunningInFlight,
    maxHistoryInFlight,
    maxTotalInFlight,
    mark: markIndex,
  }
}

function familyOf(id: string): string[] {
  const agents = scenarios[id]
  if (!agents) return []
  return [id, ...agents.map((agent) => agent.id)]
}

function getSession(id: string): Record<string, unknown> | undefined {
  if (id in scenarios) {
    return { id, location: { directory: "/hud-browser-fixture", workspaceID: "workspace" } }
  }
  const agent = agentsById.get(id)
  return agent ? infoOf(agent) : undefined
}

const data = (() => {
  const hudData = {
    session: {
      get: (id: string) => {
        revision()
        return getSession(id)
      },
      family: (id: string) => {
        revision()
        return familyOf(id)
      },
      status: (id: string) => {
        revision()
        return running.has(id) ? "running" : "idle"
      },
      message: {
        list: (id: string): PerfMessage[] => {
          revision()
          void id
          return []
        },
        sync: (id: string) => fakeSync(id),
      },
    },
    location: {
      model: { list: () => [] },
      provider: { list: () => [] },
      agent: { list: () => [] },
    },
  }
  return () => hudData as unknown as HudData
})()

const contextPct = 31.9
const contextCapacity = 628_000
const [contextVisible, setContextVisible] = createSignal(initialSession === "root-context")
const hasContext = () => session() !== "root-empty" && contextVisible()
const stats = {
  usage: () => hasContext() ? { input: 100, output: 20, reasoning: 0, read: 0, write: 0, total: 120 } : undefined,
  cacheRate: () => undefined,
  ctxUsage: () => hasContext() ? Math.round(contextCapacity * contextPct / 100) : undefined,
  limit: () => hasContext() ? contextCapacity : undefined,
  ctxPct: () => hasContext() ? contextPct : undefined,
  providerID: () => undefined,
}

const [quotaVisible, setQuotaVisible] = createSignal(false)
const quotaRows: QuotaRow[] = [{
  pid: "fixture", name: "测试订阅", current: false, open: false,
  data: { items: [{ label: "每周", percent: 25 }] },
  status: { phase: "ready", hasData: true, fetching: false, stale: false },
}]
const quota = {
  rows: () => quotaVisible() ? quotaRows : [],
  toggle: (_pid: string) => {},
}

const [updateVersion, setUpdateVersion] = createSignal<string | undefined>(undefined)
const update = {
  update: () => {
    const version = updateVersion()
    return version ? { latestVersion: version } : undefined
  },
  show: () => updateVersion() !== undefined,
  dismiss: () => setUpdateVersion(undefined),
}

// 模拟桌面 setup 的窗口级预算：Panel 随会话重建，但预算跨 owner 共用。
const syncBudget = createSubagentSyncBudget()

function Panel(props: { sessionID: string }) {
  const agents = useSubagents(() => props.sessionID, data, { desktop: true, syncBudget })
  return HudView({
    stats,
    agents,
    quota,
    update,
    onOpenUpdate: () => {},
  })
}

const style = document.createElement("style")
style.textContent = hudStyles
document.head.append(style)

const root = document.getElementById("hud-root")!
render(
  () =>
    createComponent(Show, {
      get when() {
        return session()
      },
      keyed: true,
      children: (id: string) => createComponent(Panel, { sessionID: id }),
    }),
  root,
)

const errors: string[] = []
window.addEventListener("error", (event) => errors.push(String(event.message)))
window.addEventListener("unhandledrejection", (event) => errors.push(String(event.reason)))

const hudTest = {
  ready: true,
  setContextVisible,
  setQuotaVisible,
  setUpdate(version: string | undefined) {
    setUpdateVersion(version)
  },
  setSession(id: string) {
    if (!(id in scenarios)) throw new Error(`未知会话：${id}`)
    setSessionSignal(id)
  },
  setRunning(id: string) {
    if (!agentsById.has(id)) throw new Error(`未知子代理：${id}`)
    running.add(id)
    bumpRevision((value) => value + 1)
  },
  sync: {
    stats: syncStats,
    releaseAll,
    mark() {
      markIndex = syncCalls.length
      return markIndex
    },
  },
  errors: () => errors.slice(),
}

;(window as unknown as { hudTest: typeof hudTest }).hudTest = hudTest
