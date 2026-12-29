// ─── Rune 桌面入口：HUD 面板、输入框胶囊与子代理标题行性能 ───
// 数据全部经 Server.Resource 读取服务和会话 API，口径复用 model/*；额度走 Server RPC，
// 凭据与供应商 HTTP 仍留在 Server 进程（index.ts）。
import plugin from "@opencode/plugin"
import { VERSION } from "../update/version.ts"
import { QUOTA_RPC_ID } from "../quota/contract.ts"
import { QUOTA_TICK_MS, nextWakeAt, orderQuotaProviders } from "../model/quota-policy.ts"
import type { QuotaRow, SubagentInfo } from "../model/types.ts"
import type { ElapsedMemo } from "../model/subagent.ts"
import { normID } from "../shared/id.ts"
import { fmtSec, fmtTpsText } from "../shared/format.ts"
import {
  activeSessionIDsOf,
  agentNamesOf,
  messagesAscOf,
  modelProviderIndex,
  resourceReadVersions,
  sessionInfoOf,
  sessionListNextCursor,
  sessionListOf,
  sessionPerfOf,
  sessionStatsOf,
  subagentListOf,
  subagentsFromInfos,
  type SessionInfoLike,
} from "./data.ts"
import { createEpochGuard, createQuotaMirror, quotaRouteKeyOf, unwrapQuotaSnapshot } from "./quota.ts"
import { openHudForSession } from "./auto-open.ts"
import {
  DESKTOP_UPDATE_API_URL,
  DESKTOP_UPDATE_CACHE_FILE,
  DESKTOP_UPDATE_VERSION_URL,
  checkDesktopUpdateFor,
  installCommandFor,
  parseLatestTagFromApi,
  parseVersionFromSource,
  releaseUrlForVersion,
} from "./update.ts"
import { renderHud, renderPerfSlot, renderUpdateDialog, type HudActions, type HudViewData } from "./view.ts"

const PANEL_ID = "hud"
const MESSAGE_LIMIT = 50
const PERF_MESSAGE_LIMIT = 20
const ACTIVE_PATH = "/api/session/active"
const QUOTA_EVENT = "rpc.opencode-hud.quota.changed"

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

export default plugin.defineWindow((ctx: any) => {
  const Sessions = ctx.GetService("Sessions")
  const Models = ctx.GetService("Models")
  const Server = ctx.GetService("Server")
  const Theme = ctx.GetService("Theme")
  const Layout = ctx.GetService("Layout")
  const Dialog = ctx.GetService("Dialog")
  const Toast = ctx.GetService("Toast")
  const Http = ctx.GetService("Http")
  const App = ctx.GetService("App")
  const System = ctx.GetService("System")

  // changed：交互状态/数据变化；clock：秒级耗时与倒计时；live：活跃状态轮询(2s)；slow：家族列表轮询(5s)
  const changed = ctx.CreateSignal()
  const clock = ctx.CreateSignal()
  const live = ctx.CreateSignal()
  const slow = ctx.CreateSignal()

  let disposed = false

  // ── 更新提示（Rune 窗口无法自行覆盖安装目录：提示 + 安装命令/发布页） ──
  let updateInfo: { latestVersion: string } | undefined
  let updateDismissed = false
  let updateStarted = false

  function startUpdateCheck() {
    if (updateStarted) return
    updateStarted = true
    task.spawn(async () => {
      const info = await checkDesktopUpdateFor({
        fetchTag: async () => {
          try {
            const res = await Http.FetchAsync({
              url: DESKTOP_UPDATE_VERSION_URL,
              method: "GET",
              headers: { "User-Agent": "opencode-hud" },
              timeout: 8,
            })
            if (res && res.ok) {
              const tag = parseVersionFromSource(res.text)
              if (tag) return tag
            }
          } catch {
            // 回退 API
          }
          try {
            const res = await Http.FetchAsync({
              url: DESKTOP_UPDATE_API_URL,
              method: "GET",
              headers: { "User-Agent": "opencode-hud", Accept: "application/vnd.github+json" },
              timeout: 8,
            })
            if (!res || !res.ok) return undefined
            return parseLatestTagFromApi(res.json)
          } catch {
            return undefined
          }
        },
        readCacheText: () => App.ReadDataFileAsync(DESKTOP_UPDATE_CACHE_FILE),
        writeCacheText: async (text: string) => {
          await App.WriteDataFileAsync(DESKTOP_UPDATE_CACHE_FILE, text)
        },
        now: System.Now(),
      })
      if (disposed) return
      updateInfo = info
      changed.Fire()
    })
  }

  function openUpdate(version: string) {
    const platform = String(App.Platform ?? "")
    Dialog.Open("update", {
      version,
      current: VERSION,
      command: installCommandFor(platform),
      releaseUrl: releaseUrlForVersion(version),
    })
  }

  ctx.AddDialog({
    id: "update",
    title: "更新 opencode-hud",
    size: "normal",
    render: (view: any, props: any) => {
      const data = record(props?.data) ?? {}
      const version = typeof data.version === "string" ? data.version : ""
      const current = typeof data.current === "string" ? data.current : VERSION
      const command = typeof data.command === "string" ? data.command : ""
      const releaseUrl = typeof data.releaseUrl === "string" ? data.releaseUrl : undefined
      return renderUpdateDialog(view, {
        version,
        current,
        command,
        releaseUrl,
        onCopy: () => {
          System.CopyText(command)
          Toast.Success("已复制安装命令")
        },
        onOpenRelease: () => {
          if (releaseUrl) System.OpenExternal(releaseUrl)
        },
        onClose: () => Dialog.Close(),
      })
    },
  })

  // ── 额度镜像与 RPC 排程 ──
  const mirror = createQuotaMirror()
  mirror.subscribe(() => {
    if (!disposed) changed.Fire()
  })
  const quotaEpoch = createEpochGuard()
  let quotaBoot: string | undefined
  let quotaWake: any = undefined
  let quotaRefreshingEpoch: number | undefined
  let quotaOfflineReported = false
  let quotaLastRefreshAt = 0
  let quotaRouteKey = quotaRouteKeyOf(Sessions.Routed())

  function clearQuotaWake() {
    if (quotaWake !== undefined) {
      try {
        task.cancel(quotaWake)
      } catch {
        // 已落定
      }
      quotaWake = undefined
    }
  }

  function quotaRpcOptions(): { directory?: string } | undefined {
    const routed = Sessions.Routed()
    const directory = routed?.directory
    return typeof directory === "string" && directory.length > 0 ? { directory } : undefined
  }

  function scheduleQuotaWake() {
    clearQuotaWake()
    if (disposed || !isPanelVisible()) return
    const pids = mirror.available().filter((pid: string) => mirror.isQuotaProvider(pid))
    const next = nextWakeAt(pids.map((pid: string) => mirror.nextCheckAt(pid)))
    if (next === undefined) return
    const delayMs = Math.max(250, next - System.Now())
    quotaWake = task.delay(delayMs / 1000, () => {
      quotaWake = undefined
      void quotaRefresh()
    })
  }

  async function quotaCall(
    method: "snapshot" | "probe" | "load",
    input: any,
    epoch: number,
  ): Promise<boolean> {
    let res: any
    try {
      res = await Server.RpcAsync(QUOTA_RPC_ID, method, input, quotaRpcOptions())
    } catch (error) {
      if (quotaEpoch.stale(epoch)) return false
      quotaFailed(error)
      return false
    }
    // 路由已切换：旧 server 的迟到响应直接丢弃，不碰 boot/镜像/离线状态
    if (quotaEpoch.stale(epoch)) return false
    if (!res || !res.ok) {
      quotaFailed(res?.error ?? `HTTP ${res?.status ?? 0}`)
      return false
    }
    const snapshot = unwrapQuotaSnapshot(res)
    if (!snapshot) {
      quotaFailed("invalid quota snapshot")
      return false
    }
    quotaBoot = snapshot.boot
    mirror.apply(snapshot)
    mirror.markOnline()
    quotaOfflineReported = false
    return true
  }

  function quotaFailed(error: unknown) {
    mirror.markOffline()
    if (quotaOfflineReported) return
    quotaOfflineReported = true
    console.warn("[opencode-hud] 无法连接本机额度服务，将在下次检查时重试。", error ?? "")
  }

  async function quotaRefresh() {
    if (disposed || !isPanelVisible()) return
    const epoch = quotaEpoch.current()
    if (quotaRefreshingEpoch === epoch) return
    quotaRefreshingEpoch = epoch
    quotaLastRefreshAt = System.Now()
    try {
      const ok = await quotaCall("probe", {}, epoch)
      if (!ok || quotaEpoch.stale(epoch)) return
      const wanted = new Set<string>(
        mirror.available().filter((pid: string) => mirror.isQuotaProvider(pid)),
      )
      const routedProvider = Sessions.Routed()?.providerId
      if (typeof routedProvider === "string" && mirror.isQuotaProvider(routedProvider)) {
        wanted.add(routedProvider)
      }
      const pids = [...wanted]
      if (pids.length > 0) await quotaCall("load", { pids }, epoch)
    } finally {
      if (quotaRefreshingEpoch === epoch) quotaRefreshingEpoch = undefined
      if (!quotaEpoch.stale(epoch)) scheduleQuotaWake()
    }
  }

  Server.OnEvent(QUOTA_EVENT).Connect((event: any) => {
    if (disposed) return
    const snapshot = unwrapQuotaSnapshot(event?.data)
    if (!snapshot) return
    // 事件流覆盖所有项目；仅采纳已由直接响应确认的服务端实例
    if (quotaBoot === undefined || snapshot.boot !== quotaBoot) return
    mirror.apply(snapshot)
    scheduleQuotaWake()
  })

  Server.Connected.Connect((connected: boolean) => {
    if (disposed) return
    if (!connected) {
      // 推进代次使断线前的在途 RPC 失效，重连时新 epoch 的刷新不被旧进行中标记挡住
      quotaEpoch.bump()
      mirror.markOffline()
      return
    }
    // 重连后缓存读取（含失败态）必须重抓；刷新信号不依赖面板可见性
    Server.Invalidate("/api/")
    slow.Fire()
    changed.Fire()
    if (isPanelVisible()) void quotaRefresh()
  })

  Sessions.RoutedChanged.Connect((session: any) => {
    if (disposed) return
    ensureHudForRouted(session)
    changed.Fire()
    const nextKey = quotaRouteKeyOf(session ?? Sessions.Routed())
    if (nextKey === quotaRouteKey) return
    quotaRouteKey = nextKey
    quotaEpoch.bump()
    quotaBoot = undefined
    quotaOfflineReported = false
    mirror.reset()
    clearQuotaWake()
    Server.Invalidate("/api/")
    slow.Fire()
    if (isPanelVisible()) void quotaRefresh()
  })

  Models.Changed.Connect(() => {
    if (!disposed) changed.Fire()
  })
  Theme.Changed.Connect(() => {
    if (!disposed) changed.Fire()
  })

  ctx.Disposing.Connect(() => {
    disposed = true
    clearQuotaWake()
  })

  function isPanelVisible(): boolean {
    try {
      return Layout.PanelState(PANEL_ID) === "visible"
    } catch {
      return false
    }
  }

  function ensureHudForRouted(session?: any) {
    if (disposed) return
    const sid = session?.id ?? Sessions.Routed()?.id
    openHudForSession(sid, Layout, PANEL_ID)
  }

  // ── 路径与版本 ──
  function enc(value: string): string {
    return Server.EncodeUri(value)
  }
  function sessionPath(id: string): string {
    return `/api/session/${enc(id)}`
  }
  function messagesPath(id: string, limit: number): string {
    return `/api/session/${enc(id)}/message?limit=${limit}&order=desc`
  }
  function childrenPath(parentID: string, cursor?: string): string {
    return `/api/session?parentID=${enc(parentID)}&order=desc&limit=100${cursor ? `&cursor=${enc(cursor)}` : ""}`
  }
  function agentsPath(directory: string): string {
    return `/api/agent?location%5Bdirectory%5D=${enc(directory)}`
  }
  function sessionVersionOf(id: string): string {
    const session = Sessions.Get(id)
    return session ? `${session.version}:${session.messagesVersion}` : "0"
  }

  // 失败态重试版本按路径记忆：失败后改用叠加 slow 代次的重试版本并保持到基础版本变化，
  // 避免正常/成功态在基础版本与重试版本间来回切换引发重复抓取。
  const resourceVersionStates = new Map<string, { base: string; version: string }>()
  function rememberResourceVersion(path: string, base: string, version: string) {
    if (!resourceVersionStates.has(path) && resourceVersionStates.size >= 128) {
      const oldest = resourceVersionStates.keys().next().value
      if (oldest !== undefined) resourceVersionStates.delete(oldest)
    }
    resourceVersionStates.set(path, { base, version })
  }

  function readResource(path: string, baseVersion: string): any {
    const versions = resourceReadVersions(baseVersion, slow.Version())
    const state = resourceVersionStates.get(path)
    if (state && state.base === baseVersion) {
      const res = Server.Resource(path, state.version)
      if (res?.status !== "error") return res
      if (versions.retry === state.version) return res
      rememberResourceVersion(path, baseVersion, versions.retry)
      return Server.Resource(path, versions.retry)
    }
    if (state) resourceVersionStates.delete(path)
    const res = Server.Resource(path, versions.primary)
    if (res?.status !== "error") return res
    rememberResourceVersion(path, baseVersion, versions.retry)
    return Server.Resource(path, versions.retry)
  }

  // ── 面板状态 ──
  let quotaRowOpen = new Map<string, boolean>()
  let showAllDone = false
  const elapsedHigh = new Map<string, ElapsedMemo>()

  function computeQuotaRows(currentPid: string | undefined, subagentPids: string[], now: number): QuotaRow[] {
    const available = mirror.available()
    const targets = orderQuotaProviders({ current: currentPid, subagentPids, available })
    const base: QuotaRow[] = []
    for (const pid of targets) {
      const data = mirror.get(pid)
      if (!data || data.items.length === 0) continue
      base.push({
        pid,
        name: mirror.providerName(pid) ?? pid,
        renderer: mirror.providerRenderer(pid),
        data,
        current: currentPid !== undefined && normID(pid) === normID(currentPid),
        open: false,
        status: mirror.status(pid, now),
      })
    }
    // 只有当前会话供应商在行集合里时才默认展开它；否则全部折叠
    const defaultPid = base.find((row) => row.current)?.pid
    return base.map((row) => ({ ...row, open: quotaRowOpen.get(row.pid) ?? row.pid === defaultPid }))
  }

  function modelLimitOf(ref: { id: string; providerID?: string }, modelIndex: Map<string, string>): number | undefined {
    const providerID = ref.providerID || modelIndex.get(ref.id)
    if (!providerID) return undefined
    return Models.Get(providerID, ref.id)?.contextLimit
  }

  function providerOfModel(modelID: string, modelIndex: Map<string, string>): string | undefined {
    return modelIndex.get(modelID)
  }

  function labelsFor(
    sub: SubagentInfo,
    agentNames: Map<string, string>,
    modelIndex: Map<string, string>,
  ): { modelName?: string; providerName?: string; agentName?: string } {
    const modelID = sub.model?.id
    let providerID = sub.model?.providerID
    if (modelID && !providerID) providerID = providerOfModel(modelID, modelIndex)
    const modelInfo = modelID && providerID ? Models.Get(providerID, modelID) : undefined
    return {
      ...(modelInfo?.modelName ? { modelName: modelInfo.modelName } : {}),
      ...(modelInfo?.providerName ? { providerName: modelInfo.providerName } : {}),
      ...(sub.agent ? { agentName: agentNames.get(sub.agent) ?? sub.agent } : {}),
    }
  }

  // 从当前会话回溯根会话，再逐层列直接子会话（含分页），得到整棵家族。
  // 父会话的 parentID 不可变，它的详情资源用稳定版本；家族列表用 slow+changes 版本驱动刷新。
  function readFamily(
    sid: string,
    info: SessionInfoLike | undefined,
    sessionVersion: string,
    listVersion: string,
  ): { infos: SubagentInfo[]; gens: number[]; loading: boolean } {
    const gens: number[] = []
    let rootId = sid
    let cursorId = sid
    let cursorInfo: SessionInfoLike | undefined = info
    let loading = false
    const visited = new Set<string>([sid])
    for (let depth = 0; depth < 8; depth++) {
      const parentId = Sessions.Get(cursorId)?.parentId ?? cursorInfo?.parentID
      if (!parentId) {
        rootId = cursorId
        break
      }
      if (visited.has(parentId)) {
        rootId = cursorId
        break
      }
      visited.add(parentId)
      const res = readResource(sessionPath(parentId), sessionVersionOf(parentId))
      gens.push(res.generation)
      const json = res.json
      if (json === undefined) {
        if (res.status !== "error") loading = true
        break
      }
      const parentInfo = sessionInfoOf(json)
      if (!parentInfo) {
        rootId = cursorId
        break
      }
      cursorId = parentId
      cursorInfo = parentInfo
      rootId = parentId
    }
    if (loading) return { infos: [], gens, loading: true }

    const byId = new Map<string, SessionInfoLike>()
    const queue: string[] = [rootId]
    const expanded = new Set<string>()
    let guard = 0
    while (queue.length > 0 && expanded.size < 64 && guard < 256) {
      guard++
      const parent = queue.shift()!
      if (expanded.has(parent)) continue
      expanded.add(parent)
      let cursor: string | undefined
      for (let page = 0; page < 4; page++) {
        const res = readResource(childrenPath(parent, cursor), listVersion)
        gens.push(res.generation)
        const json = res.json
        if (json === undefined) {
          if (res.status !== "error") loading = true
          break
        }
        const list = sessionListOf(json)
        for (const child of list) {
          if (!byId.has(child.id)) byId.set(child.id, child)
          if (child.id !== parent && !expanded.has(child.id)) queue.push(child.id)
        }
        const next = sessionListNextCursor(json)
        if (!next) break
        cursor = next
      }
    }
    return { infos: subagentsFromInfos(Array.from(byId.values())), gens, loading }
  }

  function buildHudData(
    sid: string,
    directoryHint: string | undefined,
  ): { model: HudViewData; version: string } {
    const now = System.Now()
    const modelIndex = modelProviderIndex(Models.List())
    const session = Sessions.Get(sid)
    const sessionVersion = sessionVersionOf(sid)
    const infoRes = readResource(sessionPath(sid), sessionVersion)
    const msgRes = readResource(messagesPath(sid, MESSAGE_LIMIT), sessionVersion)
    const info = sessionInfoOf(infoRes.json)
    const messages = messagesAscOf(msgRes.json)
    const stats = sessionStatsOf(info, messages, {
      contextLimitOf: (ref: { id: string; providerID?: string }) => modelLimitOf(ref, modelIndex),
      providerOfModel: (id: string) => providerOfModel(id, modelIndex),
    })
    const hasUsage = stats.usage !== undefined

    const listVersion = `${sessionVersion}:${slow.Version()}`
    const family = readFamily(sid, info, sessionVersion, listVersion)

    const activeRes = readResource(ACTIVE_PATH, `${live.Version()}`)
    const runningIds = activeSessionIDsOf(activeRes.json)
    const runningSet = new Set(runningIds)

    const directory =
      (session && session.directory) || directoryHint || info?.location?.directory || ""
    const agentsRes = directory ? readResource(agentsPath(directory), `${slow.Version()}`) : undefined
    const agentNames = agentNamesOf(agentsRes?.json)

    const baseAgents = subagentListOf({
      sessionId: sid,
      infos: family.infos,
      runningIds,
      now,
      showAllDone,
      labelsOf: (sub) => labelsFor(sub, agentNames, modelIndex),
      prevElapsedOf: (id) => elapsedHigh.get(id),
    })
    const infoById = new Map(family.infos.map((item) => [item.id, item]))
    const perfMap: Record<string, { ttftMs?: number; tps?: number }> = {}
    const perfGens: number[] = []
    for (const id of baseAgents.perfTargetIds) {
      const child = infoById.get(id)
      const running = runningSet.has(id)
      const updated = child?.time?.updated ?? 0
      const idle = child?.time?.idle ?? 0
      const version = running ? `${id}:${updated}:${live.Version()}` : `${id}:${updated}:${idle}`
      const res = readResource(messagesPath(id, PERF_MESSAGE_LIMIT), version)
      perfGens.push(res.generation)
      if (res.json !== undefined) perfMap[id] = sessionPerfOf(messagesAscOf(res.json))
    }
    const agents = subagentListOf({
      sessionId: sid,
      infos: family.infos,
      runningIds,
      now,
      showAllDone,
      labelsOf: (sub) => labelsFor(sub, agentNames, modelIndex),
      prevElapsedOf: (id) => elapsedHigh.get(id),
      perfOf: (id) => perfMap[id],
    })
    // 宿主契约没有渲染后更新钩子；高水位仅在渲染内按本轮运行起点写入，不驱动重绘
    for (const row of agents.rows) {
      if (row.elapsedMs !== undefined && row.runStart !== undefined)
        elapsedHigh.set(row.id, { start: row.runStart, elapsedMs: row.elapsedMs })
    }

    const quotaRows = computeQuotaRows(stats.providerID, agents.activeProviderIDs, now)
    const hasQuota = quotaRows.length > 0
    const updateVisible = !updateDismissed && updateInfo !== undefined
    const loading = info === undefined && infoRes.status !== "error"
    const error =
      info === undefined && infoRes.status === "error"
        ? "无法读取会话数据，请确认 OpenCode 服务已连接。"
        : undefined

    const model: HudViewData = {
      version: VERSION,
      now,
      stats,
      hasUsage,
      hasQuota,
      quotaRows,
      agents: {
        rows: agents.rows,
        head: agents.head,
        tail: agents.tail,
        counts: agents.counts,
        total: agents.total,
        showAllDone,
      },
      ...(updateVisible && updateInfo ? { update: updateInfo } : {}),
      loading,
      ...(error ? { error } : {}),
    }
    const themeKey = `${Theme.Current().id}:${Theme.IsDark()}`
    const version = [
      sid,
      sessionVersion,
      infoRes.generation ?? 0,
      msgRes.generation ?? 0,
      `${infoRes.status}:${msgRes.status}`,
      family.gens.join(","),
      activeRes.generation ?? 0,
      agentsRes?.generation ?? 0,
      perfGens.join(","),
      clock.Version(),
      changed.Version(),
      themeKey,
      showAllDone ? 1 : 0,
      updateVisible && updateInfo ? updateInfo.latestVersion : "",
    ].join("|")
    return { model, version }
  }

  const actions: HudActions = {
    toggleQuota(pid: string, visibleOpen: boolean) {
      quotaRowOpen = new Map(quotaRowOpen)
      quotaRowOpen.set(pid, !visibleOpen)
      changed.Fire()
    },
    toggleHistory() {
      showAllDone = !showAllDone
      changed.Fire()
    },
    dismissUpdate() {
      updateDismissed = true
      changed.Fire()
    },
    openUpdate(version: string) {
      openUpdate(version)
    },
  }

  // ── 贡献点 ──
  ctx.AddPanel({
    id: PANEL_ID,
    title: "HUD",
    icon: "window-analytics",
    order: 50,
    width: 350,
    first: true,
    fallback: true,
    closedTab: () => null,
    mobile: { title: "HUD", order: 50, kind: "menu", icon: "window-analytics" },
    onFocus: () => {
      if (!disposed) void quotaRefresh()
    },
    // 宿主关闭页签（用户点关闭、布局恢复或清理）后，只要仍在当前路由会话就补开；不记关闭状态，等同旧版 pinned。
    onClose: () => {
      if (disposed) return
      task.defer(() => ensureHudForRouted(Sessions.Routed()))
    },
    render: (view: any, props: any) => {
      const sid = typeof props?.sessionId === "string" ? props.sessionId : ""
      if (!sid) return null
      const directory = typeof props?.directory === "string" ? props.directory : undefined
      const { model, version } = buildHudData(sid, directory)
      return view.Memo("hud", version, () => renderHud(model, actions))
    },
  })
  task.defer(() => ensureHudForRouted(Sessions.Routed()))

  ctx.AddComposerPill({
    id: "performance",
    show: (props: any) => {
      const sid = typeof props?.sessionId === "string" ? props.sessionId : ""
      if (!sid) return undefined
      const session = Sessions.Get(sid)
      const version = sessionVersionOf(sid)
      const infoRes = readResource(sessionPath(sid), version)
      const info = sessionInfoOf(infoRes.json)
      const parentID = session?.parentId ?? info?.parentID
      if (parentID) return undefined
      const msgRes = readResource(messagesPath(sid, MESSAGE_LIMIT), version)
      const perf = sessionPerfOf(messagesAscOf(msgRes.json))
      const ttft = fmtSec(perf.ttftMs)
      const label = [ttft ? `TTFT ${ttft}` : "", fmtTpsText(perf.tps)].filter(Boolean).join(" · ")
      return label ? { label } : undefined
    },
  })

  ctx.AddSlot({
    id: "subagent-performance",
    at: "session.header",
    render: (view: any, props: any) => {
      const sid = typeof props?.sessionId === "string" ? props.sessionId : ""
      if (!sid || props?.active !== true) return null
      const session = Sessions.Get(sid)
      const version = sessionVersionOf(sid)
      const infoRes = readResource(sessionPath(sid), version)
      const info = sessionInfoOf(infoRes.json)
      const parentID = session?.parentId ?? info?.parentID
      if (!parentID) return null
      const msgRes = readResource(messagesPath(sid, MESSAGE_LIMIT), version)
      const perf = sessionPerfOf(messagesAscOf(msgRes.json))
      const compact = props?.compact === true
      const themeKey = `${Theme.Current().id}:${Theme.IsDark()}`
      const memoVersion = [
        sid,
        version,
        infoRes.generation ?? 0,
        msgRes.generation ?? 0,
        perf.ttftMs ?? "",
        perf.tps ?? "",
        compact ? 1 : 0,
        themeKey,
      ].join("|")
      return view.Memo("slot-perf", memoVersion, () => renderPerfSlot(perf, compact))
    },
  })

  // ── 周期任务：面板可见时才驱动重绘与轮询 ──
  task.spawn(async () => {
    let n = 0
    while (!disposed) {
      await task.wait(1)
      if (disposed) break
      n++
      if (!isPanelVisible()) continue
      clock.Fire()
      if (n % 2 === 0) live.Fire()
      if (n % 5 === 0) slow.Fire()
      if (System.Now() - quotaLastRefreshAt >= QUOTA_TICK_MS) void quotaRefresh()
    }
  })

  startUpdateCheck()
})
