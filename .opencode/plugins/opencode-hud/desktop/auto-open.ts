// Rune 1.22 的 PanelSpec 没有 pinned：路由到没有 HUD 页签的会话时由插件主动打开，
// 不记忆用户关闭过的会话，下次进入仍会打开。
export type HudAutoOpenLayout = {
  PanelState(panelId: string, sessionId?: string): string
  StoredPanels?(sessionId?: string): string[]
  OpenPanel(
    panelId: string,
    options?: { sessionId?: string; background?: boolean; transition?: "default" | "none" },
  ): void
}

export function openHudForSession(sessionId: unknown, layout: HudAutoOpenLayout, panelId = "hud"): boolean {
  if (typeof sessionId !== "string" || sessionId.length === 0) return false
  let state: string
  try {
    state = layout.PanelState(panelId, sessionId)
  } catch {
    return false
  }
  if (state !== "closed") return false
  // 会话已有其它页签时后台加入页签，不抢当前选中的页签；空会话/新会话才前台展开。
  let hasStoredTabs = false
  if (typeof layout.StoredPanels === "function") {
    try {
      const stored = layout.StoredPanels(sessionId)
      hasStoredTabs = Array.isArray(stored) && stored.length > 0
    } catch {
      hasStoredTabs = false
    }
  }
  try {
    layout.OpenPanel(panelId, {
      sessionId,
      ...(hasStoredTabs ? { background: true } : {}),
      transition: "none",
    })
    return true
  } catch {
    return false
  }
}
