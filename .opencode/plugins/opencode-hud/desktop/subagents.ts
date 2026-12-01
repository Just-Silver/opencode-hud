// ─── 桌面子代理区块：运行中任务卡 + 已停止紧凑行 + 展开详情 ───
// 数据与计数口径全部复用 model/subagent.ts；这里只负责 DOM 结构与交互。
// 与 TUI 一致：运行中绿、已停止黄、失败红；收起按钮固定在卡片头。
import {
  createMemo,
  createSignal,
  type Accessor,
  type JSX,
} from "solid-js"
import {
  headingOf,
  statusGlyph,
  subagentCounts,
  totalTokensText,
  visibleRows,
  type SubagentRow,
  type SubagentState,
} from "../model/subagent.ts"
import {
  fmtElapsed,
  fmtPct,
  fmtPerf,
  fmtSec,
  fmtTokens,
  fmtTpsText,
} from "../shared/format.ts"
import {
  CACHE_COLOR,
  ERROR_COLOR,
  ERROR_WASH_COLOR,
  MUTED_COLOR,
  SECONDARY_COLOR,
  SECTION_SUBAGENT_TITLE,
  SUCCESS_COLOR,
  SUCCESS_WASH_COLOR,
  WARNING_COLOR,
  WARNING_WASH_COLOR,
} from "../view/theme.ts"
import {
  append,
  bindAttr,
  bindHidden,
  bindStyle,
  bindText,
  button,
  card,
  div,
  index,
  show,
  spacer,
  span,
} from "./dom.ts"

const ROW_FRAME = "oc-hud-agent__row"

function stateColor(state: SubagentState): string {
  switch (state) {
    case "running":
      return SUCCESS_COLOR
    case "failed":
      return ERROR_COLOR
    case "succeeded":
    case "interrupted":
    case "stopped":
      return WARNING_COLOR
  }
}

type Read<T> = () => T

function twoCol(props: {
  left: Read<string>
  leftColor: string
  right?: Read<string | undefined>
  rightColor?: string
  rightLabel?: Read<string | undefined>
  className?: string
}): HTMLElement {
  const row = div(props.className ?? "oc-hud-agent__two")
  const left = span("oc-hud-agent__two-left")
  left.style.color = props.leftColor
  bindText(left, props.left)

  const rightLabel = span("oc-hud-agent__two-label")
  const right = span("oc-hud-agent__two-right")
  if (props.rightColor) right.style.color = props.rightColor
  if (props.rightLabel) {
    bindText(rightLabel, () => {
      const label = props.rightLabel?.()
      return label ? `${label} ` : ""
    })
    bindHidden(rightLabel, () => !props.rightLabel?.())
  } else {
    rightLabel.hidden = true
  }
  if (props.right) {
    bindText(right, () => props.right?.() ?? "")
    bindHidden(right, () => !props.right?.())
  } else {
    right.hidden = true
  }

  append(row, left, spacer(), rightLabel, right)
  return row
}

function runningRow(row: Accessor<SubagentRow>, frame: Read<number>, onToggle: () => void): HTMLElement {
  const block = div("oc-hud-agent__running")
  const title = button("oc-hud-agent__title")
  const glyph = span("oc-hud-agent__glyph")
  glyph.style.color = SUCCESS_COLOR
  bindText(glyph, () => statusGlyph(true, frame()))
  const heading = span("oc-hud-agent__heading")
  bindText(heading, () => headingOf(row()))
  const arrow = span("oc-hud-agent__arrow")
  bindText(arrow, () => (row().expanded ? "▾" : "▸"))
  bindAttr(title, "aria-expanded", () => row().expanded)
  title.addEventListener("click", onToggle)
  append(title, glyph, heading, arrow)

  const agent = twoCol({
    left: () => row().agentName ?? row().agent,
    leftColor: MUTED_COLOR,
    right: () => row().providerName,
    rightColor: SECONDARY_COLOR,
  })

  const model = twoCol({
    left: () => (row().modelName ?? row().modelID) ?? "",
    leftColor: SECONDARY_COLOR,
    right: () => row().variant,
    rightColor: SECONDARY_COLOR,
  })
  bindHidden(model, () => !(row().modelName ?? row().modelID))

  const stats = twoCol({
    left: () => `${fmtElapsed(row().elapsedMs)} · ${fmtTokens(row().tokens)}`,
    leftColor: SECONDARY_COLOR,
    rightLabel: () => (row().cacheRate === undefined ? undefined : "缓存"),
    right: () => (row().cacheRate === undefined ? undefined : fmtPct(row().cacheRate)),
    rightColor: CACHE_COLOR,
  })

  const perf = twoCol({
    left: () => fmtSec(row().ttftMs),
    leftColor: SECONDARY_COLOR,
    right: () => fmtTpsText(row().tps) || undefined,
    rightColor: SECONDARY_COLOR,
  })
  bindHidden(perf, () => !fmtPerf(row().ttftMs, row().tps))

  append(block, title, agent, model, stats, perf)
  return block
}

function stoppedRow(row: Accessor<SubagentRow>, onToggle: () => void): HTMLElement {
  const hold = div("oc-hud-agent__stopped-wrap")
  const head = button("oc-hud-agent__stopped")
  const arrow = span("oc-hud-agent__arrow")
  bindText(arrow, () => (row().expanded ? "▼ " : "▶ "))
  const dot = span("oc-hud-agent__dot")
  dot.textContent = `${statusGlyph(false, 0)} `
  bindStyle(dot, "color", () => stateColor(row().state))
  const heading = span("oc-hud-agent__heading")
  bindText(heading, () => headingOf(row()))
  const elapsed = span("oc-hud-agent__elapsed")
  bindText(elapsed, () => fmtElapsed(row().elapsedMs))
  const tokens = span("oc-hud-agent__tokens")
  bindText(tokens, () => fmtTokens(row().tokens))
  bindAttr(head, "aria-expanded", () => row().expanded)
  head.addEventListener("click", onToggle)
  append(head, arrow, dot, heading, spacer(), elapsed, span("oc-hud-gap"), tokens)
  append(hold, head)

  const detail = div("oc-hud-agent__detail-host")
  show(detail, () => row().expanded, () => taskInspector(row))
  append(hold, detail)
  return hold
}

function taskInspector(row: Accessor<SubagentRow>): HTMLElement {
  const box = div("oc-hud-inspector")
  const title = span("oc-hud-inspector__title")
  bindText(title, () => row().title ?? "")
  bindHidden(title, () => !row().title)

  const model = twoCol({
    left: () => (row().modelName ?? row().modelID) ?? "",
    leftColor: SECONDARY_COLOR,
    right: () => row().variant,
    rightColor: SECONDARY_COLOR,
    className: "oc-hud-inspector__two",
  })
  bindHidden(model, () => !(row().modelName ?? row().modelID))

  const cache = () => (row().cacheRate === undefined ? undefined : fmtPct(row().cacheRate))
  const perf = twoCol({
    left: () => fmtSec(row().ttftMs),
    leftColor: SECONDARY_COLOR,
    right: () => fmtTpsText(row().tps) || undefined,
    rightColor: SECONDARY_COLOR,
    className: "oc-hud-inspector__two",
  })
  bindHidden(perf, () => !fmtPerf(row().ttftMs, row().tps))

  append(
    box,
    title,
    twoCol({
      left: () => row().agentName ?? row().agent,
      leftColor: MUTED_COLOR,
      right: () => row().providerName,
      rightColor: SECONDARY_COLOR,
      className: "oc-hud-inspector__two",
    }),
    model,
    twoCol({
      left: () => `${fmtElapsed(row().elapsedMs)} · ${fmtTokens(row().tokens)}`,
      leftColor: SECONDARY_COLOR,
      rightLabel: () => (cache() ? "缓存" : undefined),
      right: () => cache() || undefined,
      rightColor: CACHE_COLOR,
      className: "oc-hud-inspector__two",
    }),
    perf,
  )
  return box
}

function agentRow(row: Accessor<SubagentRow>, frame: Read<number>, onToggle: () => void): HTMLElement {
  const hold = div(ROW_FRAME)
  show(
    hold,
    () => row().running,
    () => runningRow(row, frame, onToggle),
    () => stoppedRow(row, onToggle),
  )
  return hold
}

function capsule(
  state: "running" | "stopped" | "failed",
  value: Read<number>,
): HTMLSpanElement {
  const node = span("oc-hud-agent__capsule")
  const tone = state === "running"
    ? { fg: SUCCESS_COLOR, bg: SUCCESS_WASH_COLOR }
    : state === "failed"
      ? { fg: ERROR_COLOR, bg: ERROR_WASH_COLOR }
      : { fg: WARNING_COLOR, bg: WARNING_WASH_COLOR }
  node.style.color = tone.fg
  node.style.background = tone.bg
  bindText(node, () => `● ${value()}`)
  return node
}

function countsRow(props: {
  counts: Read<{ running: number; stopped: number; failed: number }>
  total: Read<string | undefined>
  canCollapse: Read<boolean>
  onCollapse: () => void
}): HTMLElement {
  const head = div("oc-hud-agent__head")
  const caps = div("oc-hud-agent__caps")
  const failed = capsule("failed", () => props.counts().failed)
  bindHidden(failed, () => props.counts().failed <= 0)
  append(
    caps,
    capsule("running", () => props.counts().running),
    capsule("stopped", () => props.counts().stopped),
    failed,
  )

  const collapse = button("oc-hud-agent__collapse", "收起")
  collapse.setAttribute("aria-label", "收起全部子代理详情")
  collapse.addEventListener("click", props.onCollapse)
  bindHidden(collapse, () => !props.canCollapse())

  const total = div("oc-hud-agent__total")
  const label = span("oc-hud-total-label", "合计")
  const value = span("oc-hud-total-value")
  bindText(value, () => props.total() ?? "")
  append(total, label, span("oc-hud-gap"), value)
  bindHidden(total, () => props.canCollapse() || !props.total())

  append(head, caps, spacer(), collapse, total)
  return head
}

function tailBody(
  rows: Read<readonly SubagentRow[]>,
  frame: Read<number>,
  onToggle: (id: string) => void,
): HTMLElement {
  const list = div("oc-hud-agent__list")
  index(list, rows, (row) => agentRow(row, frame, () => onToggle(row().id)))
  return list
}

function subagentCard(props: SubagentSectionProps): HTMLElement {
  const [showAllDone, setShowAllDone] = createSignal(false)
  const parts = createMemo(() => visibleRows(props.rows()))
  const anyExpanded = () => props.rows().some((row) => row.expanded)
  const anythingExpanded = () => anyExpanded() || showAllDone()
  const counts = createMemo(() => subagentCounts(props.rows()))
  const total = createMemo(() => totalTokensText(props.rows()))

  const { root, body } = card(SECTION_SUBAGENT_TITLE)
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
  index(list, () => parts().head, (row) => agentRow(row, props.frame, () => props.onToggle(row().id)))
  append(body, list)

  const tail = div("oc-hud-agent__tail")
  const more = button("oc-hud-agent__more")
  bindText(more, () => `${showAllDone() ? "▼ " : "▶ "}还有 ${parts().tail.length} 条已完成`)
  bindAttr(more, "aria-expanded", () => showAllDone())
  bindHidden(more, () => parts().tail.length === 0)
  more.addEventListener("click", () => setShowAllDone((value) => !value))
  const tailHost = div()
  show(tailHost, () => showAllDone(), () => tailBody(() => parts().tail, props.frame, props.onToggle))
  append(tail, more, tailHost)
  append(body, tail)
  return root
}

export type SubagentSectionProps = {
  rows: () => readonly SubagentRow[]
  frame: () => number
  onToggle: (id: string) => void
  onCollapseAll: () => void
}

export function SubagentSection(props: SubagentSectionProps): JSX.Element {
  const host = div("oc-hud__section")
  show(host, () => props.rows().length > 0, () => subagentCard(props))
  return host
}
