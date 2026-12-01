import { ComposerPill, Panel, Plugin, Slot, Style } from "@opencode/plugin/gui"
import { createComponent, onCleanup, Show } from "solid-js"
import { createRemoteQuotaBackend } from "../quota/remote.ts"
import { fmtSec, fmtTpsText } from "../shared/format.ts"
import { useQuota } from "../view/hooks/useQuota.ts"
import { sessionPerformance, useSessionPerformance } from "../view/hooks/useSessionPerformance.ts"
import { useSessionStats } from "../view/hooks/useSessionStats.ts"
import { useSubagents, createSubagentSyncBudget } from "../view/hooks/useSubagents.ts"
import { createUpdateNotice } from "../view/hooks/useUpdate.ts"
import { checkDesktopUpdate, openDesktopUpdate, setupDesktopUpdate } from "./update.ts"
import { HudView, hudStyles, PerformanceView } from "./view.ts"

const tab = { id: "hud", title: "HUD", pinned: true, fallback: true }

export default Plugin.define({
  main: setupDesktopUpdate,
  setup(ctx) {
    const quotaBackend = createRemoteQuotaBackend({
      client: () => ctx.client,
      onError: () => console.warn("[opencode-hud] 无法连接本机额度服务，将在下次检查时重试。"),
    })
    onCleanup(() => quotaBackend.dispose())
    const useUpdate = createUpdateNotice(() => checkDesktopUpdate(ctx))
    // 整个桌面窗口共用一份同步预算：切会话时旧面板发出的请求未落定，新面板也不能超发。
    const subagentSync = createSubagentSyncBudget()

    ctx.add(Style, hudStyles)
    ctx.add(Panel, {
      id: tab.id,
      region: "side",
      width: 350,
      mobile: { title: tab.title, order: 50, kind: "menu" },
      list: () => [tab],
      render: (props) => createComponent(Show, {
        get when() { return props.session.key },
        keyed: true,
        children: (_key: unknown) => {
          const sessionID = () => props.session.id
          const data = () => props.session.server.data
          const stats = useSessionStats(sessionID, data)
          const agents = useSubagents(sessionID, data, { desktop: true, syncBudget: subagentSync })
          const quota = useQuota({ currentPid: stats.providerID, subagentPids: agents.activeProviderIDs }, quotaBackend)
          const update = useUpdate()
          return createComponent(HudView, {
            stats, agents, quota, update,
            onOpenUpdate: (version) => openDesktopUpdate(ctx, version, update.dismiss),
          })
        },
      }),
    })

    ctx.add(ComposerPill, {
      id: "performance",
      show(input) {
        const { ttftMs, tps } = sessionPerformance(input.session.id, input.session.server.data)
        const ttft = fmtSec(ttftMs)
        const label = [ttft ? `TTFT ${ttft}` : "", fmtTpsText(tps)].filter(Boolean).join(" · ")
        return label ? { label } : undefined
      },
    })

    ctx.add(Slot, {
      at: "session.header",
      render: (input) => createComponent(Show, {
        // 宿主不在子代理的会话渲染输入框上方胶囊。
        get when() { return input.active && input.session.server.data.session.get(input.session.id)?.parentID },
        keyed: true,
        children: (_active: unknown) => {
          const perf = useSessionPerformance(() => input.session.id, () => input.session.server.data)
          return createComponent(PerformanceView, {
            get ttftMs() { return perf().ttftMs },
            get tps() { return perf().tps },
            get compact() { return input.compact },
          })
        },
      }),
    })
  },
})
