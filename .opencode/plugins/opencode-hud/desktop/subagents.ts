import {
  createMemo,
  createSignal,
  type Accessor,
  type JSX,
} from "solid-js"
import {
  headingOf,
  subagentCounts,
  totalTokensText,
  visibleRows,
  type SubagentRow,
  type SubagentState,
} from "../model/subagent.ts"
import {
  fmtElapsed,
  fmtPct,
  fmtSec,
  fmtTokens,
  fmtTpsText,
} from "../shared/format.ts"
import { SECTION_SUBAGENT_TITLE } from "../view/theme.ts"
import {
  append,
  bindAttr,
  bindHidden,
  bindText,
  button,
  card,
  div,
  icon,
  index,
  show,
  span,
} from "./dom.ts"

const STATUS_TEXT: Record<SubagentState, string> = {
  running: "运行中",
  succeeded: "完成",
  failed: "失败",
  interrupted: "中断",
  stopped: "已停止",
}

type Read<T> = () => T

function stat(label: string, value: Read<string>, valueClass?: string): HTMLElement {
  const cell = span("oc-hud-agent__stat")
  const caption = span("oc-hud-agent__stat-label", label)
  const number = span(valueClass ? `oc-hud-agent__stat-value ${valueClass}` : "oc-hud-agent__stat-value")
  bindText(number, value)
  bindHidden(cell, () => !value())
  append(cell, caption, number)
  return cell
}

function cacheStat(row: Accessor<SubagentRow>): HTMLElement {
  return stat(
    "缓存",
    () => (row().cacheRate === undefined ? "" : fmtPct(row().cacheRate)),
    "oc-hud-agent__stat-value--cache",
  )
}

function perfRow(row: Accessor<SubagentRow>): HTMLElement {
  const perf = div("oc-hud-agent__perf")
  const ttft = () => fmtSec(row().ttftMs)
  const tps = () => fmtTpsText(row().tps)
  const rate = span("oc-hud-agent__rate")
  const dot = span("oc-hud-agent__perf-sep", "·")
  dot.setAttribute("aria-hidden", "true")
  bindHidden(dot, () => !ttft())
  const value = span("oc-hud-agent__stat-value")
  bindText(value, tps)
  bindHidden(rate, () => !tps())
  append(rate, dot, value)
  append(perf, stat("TTFT", ttft), rate)
  bindHidden(perf, () => !ttft() && !tps())
  return perf
}

function metaLine(left: Read<string>, right?: Read<string | undefined>): HTMLElement {
  const line = div("oc-hud-agent__meta")
  const main = span("oc-hud-agent__meta-main")
  bindText(main, left)
  if (!right) {
    append(line, main)
    bindAttr(line, "title", left)
    return line
  }
  const sep = span("oc-hud-agent__meta-sep", "·")
  bindHidden(sep, () => !right())
  const sub = span("oc-hud-agent__meta-sub")
  bindText(sub, () => right() ?? "")
  append(line, main, sep, sub)
  bindAttr(line, "title", () => [left(), right()].filter(Boolean).join(" · "))
  return line
}

function taskTitle(row: Accessor<SubagentRow>, collapsible: boolean): HTMLElement {
  const title = span("oc-hud-agent__title")
  const dot = span("oc-hud-agent__state-dot")
  dot.setAttribute("aria-hidden", "true")
  const heading = span("oc-hud-agent__heading")
  bindText(heading, () => headingOf(row()))
  bindAttr(heading, "title", () => headingOf(row()))
  const state = span("oc-hud-agent__state")
  const label = span()
  bindText(label, () => STATUS_TEXT[row().state])
  append(state, collapsible && icon("chevron", "oc-hud-agent__chevron"), label)
  append(title, dot, heading, state)
  return title
}

function taskToggle(row: Accessor<SubagentRow>, onToggle: () => void): HTMLElement {
  const head = button("oc-hud-agent__toggle")
  bindAttr(head, "aria-expanded", () => row().expanded)
  const summary = taskStats(row, false)
  bindHidden(summary, () => row().expanded)
  append(head, taskTitle(row, true), summary)
  head.addEventListener("click", onToggle)
  return head
}

function taskStats(row: Accessor<SubagentRow>, showCache: boolean): HTMLElement {
  const stats = span("oc-hud-agent__stats")
  append(
    stats,
    stat("耗时", () => fmtElapsed(row().elapsedMs)),
    stat("消耗", () => fmtTokens(row().tokens)),
    showCache && cacheStat(row),
  )
  return stats
}

function taskDetails(row: Accessor<SubagentRow>): HTMLElement {
  const box = div("oc-hud-agent__details")
  const model = metaLine(() => (row().modelName ?? row().modelID) ?? "", () => row().variant)
  bindHidden(model, () => !(row().modelName ?? row().modelID))
  append(
    box,
    metaLine(() => row().agentName ?? row().agent, () => row().providerName),
    model,
    taskStats(row, true),
    perfRow(row),
  )
  return box
}

function agentRow(row: Accessor<SubagentRow>, onToggle: () => void): HTMLElement {
  const card = div("oc-hud-agent__row")
  bindAttr(card, "data-state", () => row().state)
  const head = div()
  show(head, () => row().running, () => taskTitle(row, false), () => taskToggle(row, onToggle))
  const details = div()
  const showDetails = () => row().running || row().expanded
  bindHidden(details, () => !showDetails())
  show(details, showDetails, () => taskDetails(row))
  append(card, head, details)
  return card
}

function capsule(state: "running" | "stopped" | "failed", label: string, value: Read<number>): HTMLSpanElement {
  const node = span("oc-hud-agents__count")
  node.setAttribute("data-state", state)
  const dot = span("oc-hud-agents__dot")
  dot.setAttribute("aria-hidden", "true")
  const text = span("oc-hud-agents__count-label", label)
  const amount = span("oc-hud-agents__count-value")
  bindText(amount, () => String(value()))
  bindAttr(node, "title", () => `${label} ${value()}`)
  append(node, dot, text, amount)
  return node
}

function countsRow(props: {
  counts: Read<{ running: number; stopped: number; failed: number }>
  total: Read<string | undefined>
  canCollapse: Read<boolean>
  onCollapse: () => void
}): HTMLElement {
  const head = div("oc-hud-agents__head")
  const caps = div("oc-hud-agents__counts")
  caps.setAttribute("role", "group")
  caps.setAttribute("aria-label", "子代理统计")
  const failed = capsule("failed", "失败", () => props.counts().failed)
  bindHidden(failed, () => props.counts().failed <= 0)
  append(
    caps,
    capsule("running", "运行中", () => props.counts().running),
    capsule("stopped", "已停止", () => props.counts().stopped),
    failed,
  )

  const collapse = button("oc-hud-agents__collapse")
  collapse.setAttribute("aria-label", "收起全部子代理详情")
  collapse.addEventListener("click", props.onCollapse)
  bindHidden(collapse, () => !props.canCollapse())
  append(collapse, icon("minus", "oc-hud-agents__collapse-icon"), span("oc-hud-agents__collapse-text", "收起"))

  const total = div("oc-hud-agents__total")
  const label = span("oc-hud-agents__total-label", "合计")
  const value = span("oc-hud-agents__total-value")
  bindText(value, () => props.total() ?? "")
  append(total, label, value)
  bindHidden(total, () => !props.total())

  const actions = div("oc-hud-agents__actions")
  append(actions, total, collapse)
  bindHidden(actions, () => !props.total() && !props.canCollapse())
  append(head, caps, actions)
  return head
}

function tailBody(rows: Read<readonly SubagentRow[]>, onToggle: (id: string) => void): HTMLElement {
  const list = div("oc-hud-agent__list")
  index(list, rows, (row) => agentRow(row, () => onToggle(row().id)))
  return list
}

function subagentCard(props: SubagentSectionProps): HTMLElement {
  const [showAllDone, setShowAllDone] = createSignal(false)
  const parts = createMemo(() => visibleRows(props.rows()))
  const anyExpanded = () => props.rows().some((row) => !row.running && row.expanded)
  const anythingExpanded = () => anyExpanded() || showAllDone()
  const counts = createMemo(() => subagentCounts(props.rows()))
  const total = createMemo(() => totalTokensText(props.rows()))

  const { root, body } = card(SECTION_SUBAGENT_TITLE, "agents")
  append(
    body,
    countsRow({
      counts,
      total,
      canCollapse: anythingExpanded,
      onCollapse: () => {
        setShowAllDone(false)
        props.onCollapseAll()
      },
    }),
  )

  const list = div("oc-hud-agent__list")
  index(list, () => parts().head, (row) => agentRow(row, () => props.onToggle(row().id)))
  append(body, list)

  const tail = div("oc-hud-agent__tail")
  bindHidden(tail, () => parts().tail.length === 0)
  const more = button("oc-hud-agent__more")
  bindAttr(more, "aria-expanded", () => showAllDone())
  const moreText = span("oc-hud-agent__more-text")
  bindText(moreText, () => `还有 ${parts().tail.length} 条已完成`)
  append(more, icon("chevron", "oc-hud-agent__chevron"), moreText)
  more.addEventListener("click", () => setShowAllDone((value) => !value))
  const tailHost = div()
  bindHidden(tailHost, () => !showAllDone())
  show(tailHost, () => showAllDone(), () => tailBody(() => parts().tail, props.onToggle))
  append(tail, more, tailHost)
  append(body, tail)
  return root
}

export type SubagentSectionProps = {
  rows: () => readonly SubagentRow[]
  onToggle: (id: string) => void
  onCollapseAll: () => void
}

export function SubagentSection(props: SubagentSectionProps): JSX.Element {
  const host = div("oc-hud__section")
  show(host, () => props.rows().length > 0, () => subagentCard(props))
  return host
}
