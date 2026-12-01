import { createComponent, createMemo, createUniqueId, type JSX } from "solid-js"
import type { QuotaItem, QuotaRow, UsageData } from "../model/types.ts"
import { quotaStatusTrail, representativeItem } from "../model/quota.ts"
import {
  fmtPct, fmtPctInt, fmtSec, fmtTokens, fmtTps, quotaPct, quotaSummaryText, sharePct,
} from "../shared/format.ts"
import type { useSessionStats } from "../view/hooks/useSessionStats.ts"
import type { useSubagents } from "../view/hooks/useSubagents.ts"
import { useSecondClock } from "../view/hooks/useClock.ts"
import {
  PCT_ERROR_THRESHOLD, PCT_WARN_THRESHOLD, SECTION_CONTEXT_TITLE, SECTION_QUOTA_TITLE,
} from "../view/theme.ts"
import {
  append, bindAttr, bindClass, bindHidden, bindText, button, card, div, forEach,
  icon, index, progress, show, span,
} from "./dom.ts"
import { SubagentSection } from "./subagents.ts"

export { hudStyles } from "./styles.ts"

type SessionStats = ReturnType<typeof useSessionStats>
type Subagents = ReturnType<typeof useSubagents>

export type HudViewProps = {
  stats: SessionStats
  agents: Subagents
  quota: { rows: () => QuotaRow[]; toggle(pid: string): void }
  update: {
    update: () => { latestVersion: string } | undefined
    show: () => boolean
    dismiss(): void
  }
  onOpenUpdate(version: string): void
}

const EMPTY_USAGE: UsageData = { input: 0, output: 0, reasoning: 0, read: 0, write: 0, total: 0 }

function usageTone(pct: number | undefined, low: "accent" | "success") {
  if (pct === undefined) return "muted"
  if (pct >= PCT_ERROR_THRESHOLD) return "error"
  if (pct >= PCT_WARN_THRESHOLD) return "warning"
  return low
}

function metric(label: string, value: () => string, extra?: () => string): HTMLElement {
  const tile = div("oc-hud-metric")
  const number = span("oc-hud-metric__value")
  bindText(number, value)
  append(tile, span("oc-hud-metric__label", label), number)
  if (extra) {
    const note = span("oc-hud-metric__note")
    bindText(note, extra)
    bindHidden(note, () => !extra())
    tile.append(note)
  }
  return tile
}

function contextCard(stats: SessionStats): HTMLElement {
  const pct = stats.ctxPct
  const tone = () => usageTone(pct(), "accent")
  const count = (value: number | undefined) =>
    value === undefined || !Number.isFinite(value) ? "—" : fmtTokens(value)
  const limit = () => {
    const value = stats.limit()
    return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined
  }
  const remaining = () => {
    const capacity = limit()
    const used = stats.ctxUsage()
    return capacity === undefined || used === undefined ? undefined : Math.max(0, capacity - used)
  }

  const { root, body } = card(SECTION_CONTEXT_TITLE, "context")
  const meter = div("oc-hud-context")
  bindAttr(meter, "data-tone", tone)
  const hero = div("oc-hud-context__hero")
  const main = div("oc-hud-context__headline")
  const value = span("oc-hud-context__pct")
  bindText(value, () => fmtPct(pct()) || "—")
  const state = span("oc-hud-context__state")
  const stateText = createMemo(() => {
    const used = pct()
    if (used !== undefined && used > 100) return "超过上限"
    if (used === 100) return "达到上限"
    if (tone() === "error") return "接近上限"
    if (tone() === "warning") return "占用偏高"
    if (tone() === "accent") return ""
    return "占用比例未知"
  })
  bindText(state, stateText)
  bindHidden(state, () => !stateText())
  append(main, span("oc-hud-context__label", "上下文使用率"), value)
  const remainingValue = span("oc-hud-context__remaining")
  bindText(remainingValue, () => count(remaining()))
  const available = div("oc-hud-context__available")
  append(available, span("oc-hud-context__label", "剩余空间"), remainingValue)
  append(hero, main, available)
  const capacity = div("oc-hud-context__capacity")
  const used = span()
  bindText(used, () => `已用 ${count(stats.ctxUsage())} / 容量 ${count(limit())}`)
  append(capacity, used, state)
  append(meter, hero, progress(pct, () => "var(--oc-tone)", "oc-hud-bar oc-hud-bar--context", () => "上下文使用率"), capacity)

  const metrics = div("oc-hud-metrics")
  append(metrics, metric("Token 总量", () => fmtTokens((stats.usage() ?? EMPTY_USAGE).total)),
    metric("缓存命中", () => fmtPct(stats.cacheRate()) || "—"))
  append(body, meter, metrics)
  return root
}

function tokenCard(stats: SessionStats): HTMLElement {
  const usage = () => stats.usage() ?? EMPTY_USAGE
  const { root, body } = card("Token 明细", "tokens")
  const grid = div("oc-hud-token-grid")
  const tile = (label: string, tone: string, key: "input" | "output" | "read" | "write" | "reasoning") => {
    const node = metric(label, () => fmtTokens(usage()[key]), () => sharePct(usage()[key], usage().total))
    node.classList.add("oc-hud-token")
    node.dataset.tone = tone
    return node
  }
  const write = tile("缓存写", "cache", "write")
  bindHidden(write, () => usage().write <= 0)
  const reasoning = tile("推理", "warning", "reasoning")
  bindHidden(reasoning, () => usage().reasoning <= 0)
  append(grid, tile("输入", "info", "input"), tile("输出", "output", "output"),
    tile("缓存读", "cache", "read"), reasoning, write)
  body.append(grid)
  return root
}

function titledText(className: string, read: () => string): HTMLSpanElement {
  const label = span(className)
  bindText(label, read)
  bindAttr(label, "title", read)
  return label
}

function resetText(hint: string) {
  return hint.replace(/^↻\s*/, "重置 ")
}

function barRow(item: QuotaItem): HTMLElement {
  const row = div("oc-hud-bar-row")
  const pct = () => quotaPct(item)
  const value = () => pct() === undefined ? (item.text ?? "") : fmtPctInt(pct())
  const label = titledText("oc-hud-bar__label", () => item.label)
  const amount = titledText("oc-hud-bar__value", value)
  bindHidden(amount, () => !value())
  amount.dataset.tone = usageTone(pct(), "success")
  const header = div("oc-hud-bar__head")
  append(header, label, amount)
  const bar = progress(pct, () => "var(--oc-tone)", "oc-hud-bar oc-hud-bar--quota", () => `${item.label} 已用比例`)
  bar.dataset.tone = usageTone(pct(), "success")
  append(row, header, bar)
  if (item.hint) {
    const hint = div("oc-hud-bar__hint")
    append(hint, item.hint.startsWith("↻") && icon("refresh"), span(undefined, resetText(item.hint)))
    row.append(hint)
  }
  return row
}

function quotaGroup(row: () => QuotaRow, onToggle: (pid: string) => void): HTMLElement {
  // 秒级时钟只给状态文字，额度周期仍只随数据刷新。
  const now = useSecondClock()
  const item = createMemo(() => representativeItem(row().data.items))
  const trail = createMemo(() => quotaStatusTrail(row().status, true, now()))
  const hasTrail = createMemo(() => trail() !== undefined)
  const trailTone = createMemo(() => trail()?.tone ?? "muted")
  const summary = createMemo(() => quotaSummaryText(item()).replace(/↻\s*/, "重置 "))
  const panelId = `oc-hud-quota-${createUniqueId()}`

  const host = div("oc-hud-quota__group-host")
  bindAttr(host, "data-current", () => row().current ? "true" : undefined)
  const head = button("oc-hud-quota__group")
  bindAttr(head, "aria-expanded", () => row().open)
  bindAttr(head, "aria-controls", () => row().open ? panelId : undefined)
  bindAttr(head, "aria-current", () => row().current ? "true" : undefined)
  const name = titledText("oc-hud-quota__name", () => row().name)
  const titleRow = div("oc-hud-quota__title-row")
  const trailNode = span("oc-hud-quota__trail")
  const trailLabel = createMemo(() => {
    const text = trail()?.text ?? ""
    if (text === "失败") return "查询失败"
    if (text === "旧" || text.startsWith("旧 ")) return `数据过期${text.slice(1)}`
    return text.replace(/^↻\s*/, row().status.fetching ? "" : "刷新 ")
  })
  bindText(trailNode, trailLabel)
  bindHidden(trailNode, () => !hasTrail())
  bindAttr(trailNode, "data-tone", () => trailTone() === "danger" ? "error" : trailTone() === "accent" ? "warning" : "muted")
  const summaryNode = titledText("oc-hud-quota__summary", summary)
  bindHidden(summaryNode, () => row().open || !summary())
  bindAttr(summaryNode, "data-tone", () => usageTone(quotaPct(item()), "success"))
  append(titleRow, name, trailNode, icon("chevron", "oc-hud-quota__arrow"))
  append(head, titleRow, summaryNode)
  head.addEventListener("click", () => onToggle(row().pid))

  const panelHost = div("oc-hud-quota__panel-host")
  show(panelHost, () => row().open, () => {
    const panel = div("oc-hud-quota__panel")
    panel.id = panelId
    forEach(panel, () => row().data.items, barRow)
    return panel
  })
  append(host, head, panelHost)
  return host
}

function quotaSection(props: HudViewProps["quota"]): HTMLElement {
  const host = div("oc-hud__section")
  show(host, () => props.rows().length > 0, () => {
    const { root, body } = card(SECTION_QUOTA_TITLE, "quota")
    const list = div("oc-hud-quota")
    index(list, props.rows, (row) => quotaGroup(row, (pid) => props.toggle(pid)))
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
    const message = titledText("oc-hud-update__message", () => `v${props.update()?.latestVersion ?? ""} 可用 · 点击安装`)
    append(open, icon("refresh"), message)
    open.addEventListener("click", () => {
      const info = props.update()
      if (info) onOpen(info.latestVersion)
    })
    const close = button("oc-hud-update__dismiss")
    close.append(icon("close"))
    close.setAttribute("aria-label", "关闭更新提示")
    close.addEventListener("click", props.dismiss)
    append(row, open, close)
    return row
  })
  return host
}

export function HudView(props: HudViewProps): JSX.Element {
  const root = div("oc-hud")
  root.setAttribute("data-scrollable", "")
  const hasUsage = () => props.stats.usage() !== undefined
  const hasContent = createMemo(() =>
    hasUsage() || props.quota.rows().length > 0 || props.agents.rows().length > 0 || props.update.show())
  bindHidden(root, () => !hasContent())
  show(root, hasContent, () => {
    const stack = div("oc-hud__stack")
    const usage = div("oc-hud__section")
    show(usage, hasUsage, () => {
      const group = div("oc-hud-usage")
      append(group, contextCard(props.stats), tokenCard(props.stats))
      return group
    })
    const agents = createComponent(SubagentSection, {
      rows: () => props.agents.rows(),
      onVisibleDetails: (ids) => props.agents.setVisibleDetails(ids),
    }) as unknown as Node
    append(stack, usage, quotaSection(props.quota), agents,
      updateBanner(props.update, (version) => props.onOpenUpdate(version)))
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
