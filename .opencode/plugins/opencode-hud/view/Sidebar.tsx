// ─── UI 层：侧边栏根组件（只做编排：取数 → 卡片） ───
// ViewModel 拆分在 view/hooks/：会话用量 / 子代理 / 额度 / 更新各管一块，
// 本组件只决定「有哪些区块、以什么顺序出现」。
// 全部 Solid 信号/memo/副作用在 hooks 内创建（owner 上下文正确）。
/** @jsxImportSource @opentui/solid */
import { createMemo, Show, type JSX } from "solid-js"
import { usePlugin } from "@opencode/plugin/tui"
import { checkForUpdate } from "../update/index.ts"
import type { QuotaBackend } from "../quota/contract.ts"
import { Canvas } from "./Canvas.tsx"
import { ContextSection } from "./ContextSection.tsx"
import { QuotaSection } from "./QuotaSection.tsx"
import { SubagentSection } from "./SubagentSection.tsx"
import { UpdateBanner } from "./UpdateBanner.tsx"
import { useQuota } from "./hooks/useQuota.ts"
import { useSessionStats } from "./hooks/useSessionStats.ts"
import { useSubagents } from "./hooks/useSubagents.ts"
import { createUpdateNotice } from "./hooks/useUpdate.ts"

const useUpdate = createUpdateNotice(checkForUpdate)

export function Sidebar(props: { sessionID?: string; quotaBackend: QuotaBackend }): JSX.Element {
  const ctx = usePlugin()
  // 传 getter 而不是值：组件体只执行一次，快照会把 ViewModel 钉在首帧的会话上
  const stats = useSessionStats(() => props.sessionID, () => ctx.data)
  const agents = useSubagents(() => props.sessionID, () => ctx.data)
  const quota = useQuota({
    currentPid: stats.providerID,
    subagentPids: agents.activeProviderIDs,
  }, props.quotaBackend)
  const update = useUpdate()
  const hasUsage = () => stats.usage() !== undefined
  const hasQuota = () => quota.rows().length > 0

  // 面板内容：会话用量 / 额度 / 子代理 / 更新提示；全无 → 整块不渲染（会话初始零占位）
  const hasContent = createMemo(
    () => hasUsage() || hasQuota() || agents.rows().length > 0 || update.show(),
  )

  return (
    <Show when={hasContent()}>
      <Canvas>
        {/* 更新提示：不依赖会话数据，置于内容最上方；子代理多时在底部会被滚出视野 */}
        <UpdateBanner update={update.update()} onDismiss={update.dismiss} />
        <Show when={stats.usage()}>
          {(usage) => (
            <ContextSection
              showVersion
              usage={usage()}
              ctxUsage={stats.ctxUsage()}
              ctxPct={stats.ctxPct()}
              limit={stats.limit()}
              cacheRate={stats.cacheRate()}
            />
          )}
        </Show>
        {/* 额度不依赖会话用量：新会话还没有 token 时，已登录订阅照样要能看 */}
        <QuotaSection rows={quota.rows()} onToggle={quota.toggle} showVersion={!hasUsage()} />
        <SubagentSection
          showVersion={!hasUsage() && !hasQuota()}
          rows={agents.rows()}
          frame={agents.frame()}
          onToggle={agents.toggle}
          onCollapseAll={agents.collapseAll}
        />
      </Canvas>
    </Show>
  )
}
