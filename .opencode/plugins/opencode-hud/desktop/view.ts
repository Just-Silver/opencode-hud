// ─── 桌面 HUD 视图：上下文 / 额度 / 子代理 / 更新 / 性能行 ───
// 纯 DOM + Solid 响应式；数据口径与 TUI 共用 model/、shared/format.ts、view/theme.ts。
// 不 import 任何 TUI 运行时（只有 type import 的 ViewModel），宿主同一 CJS 也会在 main 求值。
import {
  createComponent,
  createMemo,
  type JSX,
} from "solid-js"
import type { QuotaItem, QuotaRow, UsageData } from "../model/types.ts"
import { quotaStatusTrail, representativeItem } from "../model/quota.ts"
import {
  fmtPct,
  fmtPctInt,
  fmtSec,
  fmtTokens,
  fmtTps,
  quotaPct,
  quotaSummaryText,
  sharePct,
} from "../shared/format.ts"
import type { useSessionStats } from "../view/hooks/useSessionStats.ts"
import type { useSubagents } from "../view/hooks/useSubagents.ts"
import { useSecondClock } from "../view/hooks/useClock.ts"
import {
  ACCENT_COLOR,
  BORDER_COLOR,
  CACHE_COLOR,
  CARD_COLOR,
  ERROR_COLOR,
  INPUT_COLOR,
  MUTED_COLOR,
  OUTPUT_COLOR,
  RAISED_COLOR,
  SECONDARY_COLOR,
  SECTION_CONTEXT_TITLE,
  SECTION_QUOTA_TITLE,
  SUCCESS_COLOR,
  TEXT_COLOR,
  TRACK_COLOR,
  WARNING_COLOR,
  contextColor,
  usageColor,
} from "../view/theme.ts"
import { SubagentSection } from "./subagents.ts"
import {
  append,
  bindAttr,
  bindClass,
  bindHidden,
  bindStyle,
  bindText,
  button,
  card,
  div,
  forEach,
  index,
  progress,
  show,
  spacer,
  span,
} from "./dom.ts"

type SessionStats = ReturnType<typeof useSessionStats>
type Subagents = ReturnType<typeof useSubagents>

type UpdateInfo = { latestVersion: string }

export type HudViewProps = {
  stats: SessionStats
  agents: Subagents
  quota: {
    rows: () => QuotaRow[]
    toggle(pid: string): void
  }
  update: {
    update: () => UpdateInfo | undefined
    show: () => boolean
    dismiss(): void
  }
  onOpenUpdate(version: string): void
}

const EMPTY_USAGE: UsageData = { input: 0, output: 0, reasoning: 0, read: 0, write: 0, total: 0 }

function metricTile(label: string, value: () => string, tone?: () => string): HTMLElement {
  const tile = div("oc-hud-metric")
  const caption = span("oc-hud-metric__label", label)
  const number = span("oc-hud-metric__value")
  bindText(number, value)
  if (tone) bindStyle(number, "color", tone)
  append(tile, caption, number)
  return tile
}

function tokenRow(
  label: string,
  color: string,
  value: () => number,
  total: () => number,
): HTMLElement {
  const row = div("oc-hud-token")
  const name = span("oc-hud-token__label", label)
  name.style.color = color
  const amount = span("oc-hud-token__value")
  bindText(amount, () => fmtTokens(value()))
  const share = span("oc-hud-token__share")
  bindText(share, () => sharePct(value(), total()))
  append(row, name, spacer(), amount, share)
  return row
}

function contextCard(stats: SessionStats): HTMLElement {
  const usage = () => stats.usage() ?? EMPTY_USAGE
  const pct = () => stats.ctxPct()
  const pctText = () => (pct() === undefined ? "—" : fmtPct(pct()))
  const contextText = () => {
    const used = stats.ctxUsage()
    if (used === undefined) return "—"
    const limit = stats.limit()
    return limit === undefined ? fmtTokens(used) : `${fmtTokens(used)} / ${fmtTokens(limit)}`
  }

  const { root, body } = card(SECTION_CONTEXT_TITLE)
  const head = div("oc-hud-context__head")
  const value = span("oc-hud-context__pct")
  bindText(value, pctText)
  bindStyle(value, "color", () => contextColor(pct()))
  const right = span("oc-hud-context__limit")
  bindText(right, contextText)
  append(head, value, spacer(), right)

  const metrics = div("oc-hud-metrics")
  append(
    metrics,
    metricTile("总量", () => fmtTokens(usage().total)),
    metricTile(
      "缓存命中",
      () => (stats.cacheRate() === undefined ? "—" : fmtPct(stats.cacheRate())),
      () => (stats.cacheRate() === undefined ? MUTED_COLOR : TEXT_COLOR),
    ),
  )

  const rows = div("oc-hud-token-list")
  const write = tokenRow("缓存写", CACHE_COLOR, () => usage().write, () => usage().total)
  bindHidden(write, () => usage().write <= 0)
  const reasoning = tokenRow("推理", WARNING_COLOR, () => usage().reasoning, () => usage().total)
  bindHidden(reasoning, () => usage().reasoning <= 0)
  append(
    rows,
    tokenRow("输入", INPUT_COLOR, () => usage().input, () => usage().total),
    tokenRow("输出", OUTPUT_COLOR, () => usage().output, () => usage().total),
    tokenRow("缓存读", CACHE_COLOR, () => usage().read, () => usage().total),
    write,
    reasoning,
  )

  append(body, head, progress(pct, () => contextColor(pct())), metrics, rows)
  return root
}

function barRow(item: QuotaItem): HTMLElement {
  const row = div("oc-hud-bar-row")
  const pct = () => quotaPct(item)
  const label = span("oc-hud-bar__label")
  bindText(label, () => item.label)
  const bar = progress(pct, () => usageColor(pct()), "oc-hud-bar oc-hud-bar--quota")
  const value = span("oc-hud-bar__value")
  bindText(value, () => (pct() === undefined ? (item.text ?? "") : fmtPctInt(pct())))
  bindStyle(value, "color", () => (pct() === undefined ? SECONDARY_COLOR : usageColor(pct())))
  const hint = span("oc-hud-bar__hint")
  bindText(hint, () => item.hint ?? "")
  bindHidden(hint, () => !item.hint)
  append(row, label, bar, value, hint)
  return row
}

function quotaBars(items: () => QuotaItem[]): HTMLElement {
  const node = div("oc-hud-bars")
  forEach(node, items, (item) => barRow(item))
  return node
}

function quotaGroup(row: () => QuotaRow, onToggle: (pid: string) => void): HTMLElement {
  // 只有组头读秒级时钟：秒级变化不重建行，也不重跑 bars 渲染。
  const now = useSecondClock()
  const item = createMemo(() => representativeItem(row().data.items))
  const pct = createMemo(() => quotaPct(item()))
  const trail = createMemo(() => quotaStatusTrail(row().status, row().open, now()))
  const trailText = createMemo(() => trail()?.text ?? "")
  const trailTone = createMemo(() => trail()?.tone ?? "muted")
  const summary = createMemo(() => quotaSummaryText(item()))
  const panelId = () => `oc-hud-quota-${row().pid.replace(/[^a-zA-Z0-9_-]/g, "-")}`

  const host = div("oc-hud-quota__group-host")
  const head = button("oc-hud-quota__group")
  bindAttr(head, "aria-expanded", () => row().open)
  bindAttr(head, "aria-controls", () => (row().open ? panelId() : null))
  const arrow = span("oc-hud-quota__arrow")
  bindText(arrow, () => (row().open ? "▾ " : "▸ "))
  const name = span("oc-hud-quota__name")
  bindText(name, () => row().name)
  bindClass(name, "is-current", () => row().current)
  const trailNode = span("oc-hud-quota__trail")
  bindText(trailNode, trailText)
  bindHidden(trailNode, () => !trailText())
  bindStyle(trailNode, "color", () => {
    if (trailTone() === "danger") return ERROR_COLOR
    if (trailTone() === "accent") return WARNING_COLOR
    return MUTED_COLOR
  })
  const summaryNode = span("oc-hud-quota__summary")
  bindText(summaryNode, summary)
  bindHidden(summaryNode, () => row().open || !summary())
  bindStyle(summaryNode, "color", () => usageColor(pct()))
  head.addEventListener("click", () => onToggle(row().pid))
  append(head, arrow, name, spacer(), trailNode, summaryNode)

  const panelHost = div()
  show(panelHost, () => row().open, () => {
    const panel = div("oc-hud-quota__panel")
    bindAttr(panel, "id", panelId)
    panel.append(quotaBars(() => row().data.items))
    return panel
  })

  append(host, head, panelHost)
  return host
}

function quotaSection(props: { rows: () => QuotaRow[]; onToggle: (pid: string) => void }): HTMLElement {
  const host = div("oc-hud__section")
  show(host, () => props.rows().length > 0, () => {
    const { root, body } = card(SECTION_QUOTA_TITLE)
    const list = div("oc-hud-quota")
    index(list, props.rows, (row) => quotaGroup(() => row(), props.onToggle))
    body.append(list)
    return root
  })
  return host
}

function updateBanner(props: HudViewProps["update"], onOpen: (version: string) => void): HTMLElement {
  const host = div("oc-hud__section")
  show(host, () => props.show() && props.update() !== undefined, () => {
    const row = div("oc-hud-update")
    const open = button("oc-hud-update__body")
    open.setAttribute("aria-label", "更新 opencode-hud")
    const prefix = span("oc-hud-update__prefix", "▍更新 ")
    const message = span("oc-hud-update__message")
    bindText(message, () => `v${props.update()?.latestVersion ?? ""} 可用 · 点击安装`)
    open.addEventListener("click", () => {
      const info = props.update()
      if (info) onOpen(info.latestVersion)
    })
    append(open, prefix, message)
    const close = button("oc-hud-update__dismiss", "✕")
    close.setAttribute("aria-label", "关闭更新提示")
    close.addEventListener("click", props.dismiss)
    append(row, open, spacer(), close)
    return row
  })
  return host
}

export function HudView(props: HudViewProps): JSX.Element {
  const root = div("oc-hud")
  root.setAttribute("data-scrollable", "")
  const hasContent = createMemo(
    () =>
      props.stats.usage() !== undefined ||
      props.quota.rows().length > 0 ||
      props.agents.rows().length > 0 ||
      props.update.show(),
  )
  // 无内容时整个根节点退出布局（padding 也不能占位）
  bindHidden(root, () => !hasContent())

  show(root, hasContent, () => {
    const stack = div("oc-hud__stack")
    const context = div("oc-hud__section")
    show(context, () => props.stats.usage() !== undefined, () => contextCard(props.stats))
    const agents = createComponent(SubagentSection, {
      rows: () => props.agents.rows(),
      frame: () => props.agents.frame(),
      onToggle: (id) => props.agents.toggle(id),
      onCollapseAll: () => props.agents.collapseAll(),
    }) as unknown as Node
    append(
      stack,
      context,
      quotaSection({
        rows: props.quota.rows,
        onToggle: (pid) => props.quota.toggle(pid),
      }),
      agents,
      updateBanner(props.update, (version) => props.onOpenUpdate(version)),
    )
    return stack
  })
  return root
}

export function PerformanceView(props: { ttftMs?: number; tps?: number; compact?: boolean }): JSX.Element {
  const root = div("oc-hud-perf")
  const ttft = createMemo(() => fmtSec(props.ttftMs))
  const tps = createMemo(() => fmtTps(props.tps))
  const empty = createMemo(() => !ttft() && !tps())

  const leftRule = span("oc-hud-perf__rule")
  const ttftLabel = span("oc-hud-perf__label", "TTFT ")
  const ttftValue = span("oc-hud-perf__value")
  bindText(ttftValue, ttft)
  bindAttr(ttftValue, "title", () => ttft() ? `TTFT ${ttft()}` : undefined)
  const dot = span("oc-hud-perf__sep", " · ")
  const tpsValue = span("oc-hud-perf__value")
  bindText(tpsValue, tps)
  const unit = span("oc-hud-perf__label", " tok/s")
  const rightRule = span("oc-hud-perf__rule oc-hud-perf__rule--grow")
  append(root, leftRule, ttftLabel, ttftValue, dot, tpsValue, unit, rightRule)

  bindClass(root, "oc-hud-perf--compact", () => props.compact === true)
  bindHidden(ttftLabel, () => !ttft() || props.compact === true)
  bindHidden(ttftValue, () => !ttft())
  bindHidden(dot, () => !(ttft() && tps()))
  bindHidden(tpsValue, () => !tps())
  bindHidden(unit, () => !tps())
  bindHidden(root, empty)
  return root
}

// 只注入 HUD 自己的类；所有选择器都挂在 .oc-hud / .oc-hud-perf 下，避免影响宿主界面。
export const hudStyles = `
.oc-hud, .oc-hud-perf {
  --oc-card: ${CARD_COLOR};
  --oc-raised: ${RAISED_COLOR};
  --oc-track: ${TRACK_COLOR};
  --oc-border: ${BORDER_COLOR};
  --oc-accent: ${ACCENT_COLOR};
  --oc-text: ${TEXT_COLOR};
  --oc-secondary: ${SECONDARY_COLOR};
  --oc-muted: ${MUTED_COLOR};
  --oc-warning: ${WARNING_COLOR};
  --oc-error: ${ERROR_COLOR};
  box-sizing: border-box;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  line-height: 1.5;
  color: var(--oc-text);
}
.oc-hud-perf {
  --oc-text: var(--v2-text-text-base, ${TEXT_COLOR});
  --oc-secondary: var(--v2-text-text-muted, ${SECONDARY_COLOR});
  --oc-muted: var(--v2-text-text-faint, ${MUTED_COLOR});
  --oc-border: var(--v2-border-border-base, ${BORDER_COLOR});
}
.oc-hud, .oc-hud-perf {
  background: transparent;
}
.oc-hud[hidden], .oc-hud-perf[hidden] {
  display: none !important;
}
.oc-hud *, .oc-hud *::before, .oc-hud *::after,
.oc-hud-perf *, .oc-hud-perf *::before, .oc-hud-perf *::after {
  box-sizing: border-box;
}
.oc-hud :is([hidden], [hidden] *), .oc-hud-perf :is([hidden], [hidden] *) {
  display: none !important;
}
.oc-hud {
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  padding: 8px;
}
.oc-hud__stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.oc-hud__section {
  display: block;
}
.oc-hud-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  padding: 7px 9px 9px;
  border: 1px solid var(--oc-border);
  border-radius: 8px;
  background: var(--oc-card);
}
.oc-hud-card__title {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--oc-accent);
  letter-spacing: 0.02em;
}
.oc-hud-card__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.oc-hud-spacer {
  flex: 1 1 0;
  min-width: 0;
}
.oc-hud-gap {
  flex: 0 0 auto;
  white-space: pre;
}
.oc-hud button {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.oc-hud button:focus-visible {
  outline: 1px solid var(--oc-accent);
  outline-offset: 2px;
  border-radius: 3px;
}
.oc-hud button:hover {
  color: var(--oc-text);
}
.oc-hud-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.oc-hud-context__head {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.oc-hud-context__pct {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.oc-hud-context__limit {
  color: var(--oc-secondary);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.oc-hud-bar {
  display: flex;
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: var(--oc-track);
  overflow: hidden;
}
.oc-hud-bar--quota {
  height: 4px;
  border-radius: 2px;
}
.oc-hud-bar__fill {
  display: block;
  height: 100%;
  min-width: 0;
}
.oc-hud-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  padding-top: 2px;
}
.oc-hud-metric {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--oc-raised);
}
.oc-hud-metric__label {
  color: var(--oc-muted);
  font-size: 11px;
  white-space: nowrap;
}
.oc-hud-metric__value {
  color: var(--oc-text);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.oc-hud-token-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding-top: 2px;
}
.oc-hud-token {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.oc-hud-token__label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-hud-token__value {
  flex: 0 0 auto;
  color: var(--oc-text);
  white-space: nowrap;
}
.oc-hud-token__share {
  flex: 0 0 auto;
  min-width: 4ch;
  color: var(--oc-muted);
  text-align: right;
  white-space: nowrap;
}
.oc-hud-quota {
  display: flex;
  flex-direction: column;
}
.oc-hud-quota__group-host {
  display: flex;
  flex-direction: column;
}
.oc-hud-quota__group {
  display: flex;
  align-items: baseline;
  gap: 2px;
  width: 100%;
  min-width: 0;
  padding: 1px 0;
  color: var(--oc-secondary);
  white-space: pre;
}
.oc-hud-quota__arrow {
  color: var(--oc-muted);
  flex: 0 0 auto;
}
.oc-hud-quota__name {
  color: var(--oc-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-hud-quota__name.is-current {
  color: var(--oc-accent);
  font-weight: 600;
}
.oc-hud-quota__trail {
  flex: 0 0 auto;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.oc-hud-quota__summary {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
}
.oc-hud-quota__panel {
  margin: 2px 0 4px 7px;
  padding-left: 8px;
  border-left: 2px solid var(--oc-border);
}
.oc-hud-bars {
  display: grid;
  grid-template-columns: fit-content(6rem) minmax(0, 1fr) max-content max-content;
  gap: 1px 6px;
}
.oc-hud-bars:not(:has(.oc-hud-bar__hint:not([hidden]))) {
  grid-template-columns: fit-content(6rem) minmax(0, 1fr) max-content;
}
.oc-hud-bar-row {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.oc-hud-bar__label {
  grid-column: 1;
  color: var(--oc-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-hud-bar-row > .oc-hud-bar {
  grid-column: 2;
}
.oc-hud-bar__value {
  grid-column: 3;
  white-space: nowrap;
  text-align: right;
}
.oc-hud-bar__hint {
  grid-column: 4;
  color: var(--oc-muted);
  white-space: nowrap;
  text-align: right;
}
.oc-hud-agent {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.oc-hud-agent__head {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.oc-hud-agent__caps {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  overflow: hidden;
}
.oc-hud-agent__capsule {
  display: inline-block;
  flex: 0 0 auto;
  min-width: 4.5ch;
  padding: 0 3px;
  border-radius: 3px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.oc-hud-agent__collapse {
  flex: 0 0 auto;
  color: var(--oc-text);
}
.oc-hud-agent__total {
  display: flex;
  align-items: baseline;
  flex: 0 0 auto;
  white-space: pre;
  font-variant-numeric: tabular-nums;
}
.oc-hud-total-label {
  color: var(--oc-muted);
}
.oc-hud-total-value {
  min-width: 5ch;
  color: var(--oc-secondary);
  text-align: right;
  white-space: nowrap;
}
.oc-hud-agent__list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.oc-hud-agent__row {
  display: block;
}
.oc-hud-agent__running {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 4px 7px;
  border-left: 2px solid ${SUCCESS_COLOR};
  border-radius: 4px;
  background: var(--oc-raised);
}
.oc-hud-agent__running:hover {
  background: #2a2a2a;
}
.oc-hud-agent__title {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  width: 100%;
  min-width: 0;
  color: var(--oc-text);
  font-weight: 600;
}
.oc-hud-agent__glyph {
  flex: 0 0 auto;
}
.oc-hud-agent__heading {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-hud-agent__title:hover .oc-hud-agent__heading {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  overflow-wrap: anywhere;
}
.oc-hud-agent__arrow {
  flex: 0 0 auto;
  color: var(--oc-muted);
  white-space: pre;
}
.oc-hud-agent__two {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
}
.oc-hud-agent__two-left {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-hud-agent__two-label,
.oc-hud-agent__two-right {
  flex: 0 0 auto;
  white-space: pre;
  font-variant-numeric: tabular-nums;
}
.oc-hud-agent__two-label {
  color: var(--oc-muted);
}
.oc-hud-agent__stopped-wrap {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.oc-hud-agent__stopped {
  display: flex;
  align-items: baseline;
  gap: 4px;
  width: 100%;
  min-width: 0;
  color: var(--oc-secondary);
}
.oc-hud-agent__stopped .oc-hud-agent__heading {
  flex: 1 1 auto;
}
.oc-hud-agent__dot {
  flex: 0 0 auto;
  white-space: pre;
}
.oc-hud-agent__elapsed {
  flex: 0 0 auto;
  min-width: 4ch;
  color: var(--oc-muted);
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.oc-hud-agent__tokens {
  flex: 0 0 auto;
  min-width: 4ch;
  color: var(--oc-secondary);
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.oc-hud-agent__detail-host {
  display: block;
}
.oc-hud-inspector {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 2px 0 2px 8px;
  padding: 4px 8px 4px 10px;
  border-radius: 4px;
  background: var(--oc-raised);
}
.oc-hud-inspector__title {
  color: var(--oc-secondary);
  overflow-wrap: anywhere;
}
.oc-hud-inspector__two {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
}
.oc-hud-agent__tail {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.oc-hud-agent__more {
  color: var(--oc-muted);
}
.oc-hud-update {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 7px;
  border-radius: 4px;
  background: var(--oc-raised);
}
.oc-hud-update__body {
  display: flex;
  align-items: baseline;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 0;
  white-space: pre;
}
.oc-hud-update__prefix {
  color: var(--oc-warning);
  font-weight: 600;
  white-space: pre;
}
.oc-hud-update__message {
  color: var(--oc-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-hud-update__dismiss {
  flex: 0 0 auto;
  color: var(--oc-muted);
  padding: 0 2px;
}
.oc-hud-perf {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-width: 0;
  padding: 2px 0;
  color: var(--oc-text);
  font-size: 11px;
  white-space: pre;
  font-variant-numeric: tabular-nums;
}
.oc-hud-perf__rule {
  flex: 0 0 14px;
  height: 1px;
  border-bottom: 1px solid var(--oc-border);
}
.oc-hud-perf__rule--grow {
  flex: 1 1 0;
  min-width: 0;
}
.oc-hud-perf__label {
  color: var(--oc-secondary);
  white-space: pre;
}
.oc-hud-perf__value {
  color: var(--oc-text);
  white-space: pre;
}
.oc-hud-perf__sep {
  color: var(--oc-secondary);
  white-space: pre;
}
.oc-hud-perf--compact {
  gap: 2px;
}
.oc-hud-perf--compact .oc-hud-perf__rule {
  display: none;
}
`
