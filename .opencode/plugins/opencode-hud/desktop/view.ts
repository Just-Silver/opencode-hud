// ─── Rune 桌面视图：声明式 ui.* 节点（语义 token 跟随主题） ───
// 只负责把已整理好的数据画出来；取数、状态与事件都在 desktop/init.ts。
import ui from "@opencode/ui"
import type { QuotaItem, QuotaRow, UsageData } from "../model/types.ts"
import type { SubagentRow, SubagentState } from "../model/subagent.ts"
import { quotaStatusTrail, representativeItem, type QuotaTrailTone } from "../model/quota-policy.ts"
import {
  fmtElapsed,
  fmtPct,
  fmtPctInt,
  fmtPerf,
  fmtSec,
  fmtTokens,
  fmtTpsText,
  quotaPct,
  quotaSummaryText,
  sharePct,
} from "../shared/format.ts"
import {
  PCT_ERROR_THRESHOLD,
  PCT_WARN_THRESHOLD,
  SECTION_CONTEXT_TITLE,
  SECTION_QUOTA_TITLE,
  SECTION_SUBAGENT_TITLE,
} from "../view/theme.ts"
import type { SessionStats } from "./data.ts"

const EMPTY_USAGE: UsageData = { input: 0, output: 0, reasoning: 0, read: 0, write: 0, total: 0 }

type Tone = "accent" | "success" | "warning" | "danger" | "neutral"

const STATUS_TEXT: Record<SubagentState, string> = {
  running: "运行中",
  succeeded: "完成",
  failed: "失败",
  interrupted: "中断",
  stopped: "已停止",
}

function clampPct(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

function toneColor(tone: Tone): string {
  switch (tone) {
    case "accent":
      return "accent"
    case "success":
      return "status-success"
    case "warning":
      return "status-warning"
    case "danger":
      return "status-danger"
    default:
      return "text-weaker"
  }
}

function contextTone(pct: number | undefined): Tone {
  if (pct === undefined) return "neutral"
  if (pct >= PCT_ERROR_THRESHOLD) return "danger"
  if (pct >= PCT_WARN_THRESHOLD) return "warning"
  return "accent"
}

function usageTone(pct: number | undefined): Tone {
  if (pct === undefined) return "neutral"
  if (pct >= PCT_ERROR_THRESHOLD) return "danger"
  if (pct >= PCT_WARN_THRESHOLD) return "warning"
  return "success"
}

function stateTone(state: SubagentState): Tone {
  switch (state) {
    case "running":
      return "success"
    case "failed":
      return "danger"
    default:
      return "warning"
  }
}

function count(value: number | undefined): string {
  return value === undefined || !Number.isFinite(value) ? "—" : fmtTokens(value)
}

function resetText(hint: string): string {
  return hint.replace(/^↻\s*/, "重置 ")
}

function card(
  key: string,
  title: string,
  icon: string,
  body: UiNode[],
  version?: string,
): UiNode {
  const heading: UiNode[] = [
    ui.icon(icon as never, { key: `${key}-icon`, size: 13, color: "accent" }),
    ui.text(title, { key: `${key}-title`, size: 13, weight: "semibold", color: "text-strong" }),
  ]
  if (version) {
    heading.push(ui.spacer({ key: `${key}-spacer` }))
    heading.push(ui.text(version, { key: `${key}-version`, size: 11, color: "text-weak", noWrap: true }))
  }
  return ui.col(
    { key, w: "full", fill: "surface-1", border: "border-weak", radius: 8, pad: 12, gap: 10 },
    [ui.row({ key: `${key}-head`, w: "full", align: "center", gap: 6 }, heading), ...body],
  )
}

function metricTile(
  key: string,
  label: string,
  value: number,
  text: string,
  opts?: { note?: string; tone?: Tone; dot?: boolean },
): UiNode {
  const color = opts?.tone ? toneColor(opts.tone) : "text-strong"
  const labelChildren: (UiNode | string)[] = []
  if (opts?.dot && opts.tone) {
    labelChildren.push(ui.box({ key: `${key}-dot`, w: 6, h: 6, radius: 3, fill: toneColor(opts.tone) }))
  }
  labelChildren.push(ui.text(label, { key: `${key}-label`, size: 11, color: "text-weak" }))
  const children: UiNode[] = [
    ui.row({ key: `${key}-head`, w: "full", align: "center", gap: 5 }, labelChildren),
    ui.metric({
      key: `${key}-value`,
      value,
      text,
      size: 15,
      weight: "semibold",
      animate: false,
      tabular: true,
      color: color as never,
    }),
  ]
  if (opts?.note) {
    children.push(ui.text(opts.note, { key: `${key}-note`, size: 10, color: "text-weaker", noWrap: true }))
  }
  return ui.col(
    { key, grow: 1, minW: 0, gap: 3, pad: 8, radius: 6, fill: "surface-2" },
    children,
  )
}

function contextCard(stats: SessionStats, version: string | undefined): UiNode {
  const pct = stats.ctxPct
  const capacity = stats.limit !== undefined && Number.isFinite(stats.limit) && stats.limit > 0 ? stats.limit : undefined
  const remaining =
    capacity === undefined || stats.ctxUsage === undefined ? undefined : Math.max(0, capacity - stats.ctxUsage)
  const tone = contextTone(pct)
  const meter: UiNode[] = [
    ui.row(
      { key: "ctx-hero", w: "full", gap: 12, align: "start", justify: "between" },
      [
        ui.col({ key: "ctx-main", grow: 1, minW: 0, gap: 2 }, [
          ui.text("上下文使用率", { key: "ctx-main-label", size: 11, color: "text-weak" }),
          ui.metric({
            key: "ctx-pct",
            value: pct ?? 0,
            text: fmtPct(pct) || "—",
            size: 30,
            weight: "bold",
            lineHeight: 32,
            tracking: -0.6,
            animate: false,
            color: toneColor(tone) as never,
          }),
        ]),
        ui.col({ key: "ctx-avail", align: "end", gap: 2 }, [
          ui.text("剩余空间", { key: "ctx-avail-label", size: 11, color: "text-weak" }),
          ui.text(count(remaining), {
            key: "ctx-avail-value",
            size: 17,
            weight: "semibold",
            tabular: true,
            color: "text-strong",
          }),
        ]),
      ],
    ),
  ]
  if (pct !== undefined) {
    meter.push(
      ui.progressBar({
        key: "ctx-bar",
        w: "full",
        value: clampPct(pct),
        max: 100,
        tone: tone === "neutral" ? "accent" : tone,
        height: 6,
        label: "上下文使用率",
      }),
    )
  }
  meter.push(
    ui.text(`已用 ${count(stats.ctxUsage)} / 容量 ${count(capacity)}`, {
      key: "ctx-capacity",
      size: 11,
      color: "text-weak",
      wrap: true,
    }),
  )
  const usageTotal = (stats.usage ?? EMPTY_USAGE).total
  return card("hud-context", SECTION_CONTEXT_TITLE, "brain", [
    ui.col({ key: "ctx-body", w: "full", gap: 9 }, [
      ...meter,
      ui.divider({ key: "ctx-divider" }),
      ui.row({ key: "ctx-metrics", w: "full", gap: 7 }, [
        metricTile("ctx-total", "Token 总量", usageTotal, fmtTokens(usageTotal)),
        metricTile(
          "ctx-cache",
          "缓存命中",
          stats.cacheRate ?? 0,
          fmtPct(stats.cacheRate) || "—",
        ),
      ]),
    ]),
  ], version)
}

function tokenCard(stats: SessionStats): UiNode {
  const usage = stats.usage ?? EMPTY_USAGE
  const tile = (
    key: string,
    label: string,
    value: number,
    tone: Tone,
  ) =>
    metricTile(key, label, value, fmtTokens(value), {
      dot: true,
      tone,
      ...(usage.total > 0 ? { note: sharePct(value, usage.total) } : {}),
    })
  const tiles: UiNode[] = [
    tile("tok-input", "输入", usage.input, "accent"),
    tile("tok-output", "输出", usage.output, "success"),
    tile("tok-read", "缓存读", usage.read, "success"),
  ]
  if (usage.reasoning > 0) tiles.push(tile("tok-reasoning", "推理", usage.reasoning, "warning"))
  if (usage.write > 0) tiles.push(tile("tok-write", "缓存写", usage.write, "success"))
  const rows: UiNode[] = []
  for (let i = 0; i < tiles.length; i += 2) {
    const pair = tiles.slice(i, i + 2)
    if (pair.length === 1) pair.push(ui.spacer({ key: `tok-spacer-${i}` }))
    rows.push(ui.row({ key: `tok-row-${i}`, w: "full", gap: 7 }, pair))
  }
  return card("hud-tokens", "Token 明细", "window-analytics", [
    ui.col({ key: "tok-grid", w: "full", gap: 7 }, rows),
  ])
}

function trailLabel(trail: { text: string; tone: QuotaTrailTone }, fetching: boolean): { text: string; color: string } {
  let text = trail.text
  if (text === "失败") text = "查询失败"
  else if (text === "旧" || text.startsWith("旧 ")) text = `数据过期${text.slice(1)}`
  else text = text.replace(/^↻\s*/, fetching ? "" : "刷新 ")
  const color = trail.tone === "danger" ? "status-danger" : trail.tone === "accent" ? "status-warning" : "text-weaker"
  return { text, color }
}

function quotaBarRow(item: QuotaItem, index: number): UiNode {
  const pct = quotaPct(item)
  const valueText = pct === undefined ? (item.text ?? "") : fmtPctInt(pct)
  const tone = usageTone(pct)
  const children: UiNode[] = [
    ui.row({ key: `bar-head-${index}`, w: "full", align: "center", justify: "between", gap: 8 }, [
      ui.text(item.label, { key: `bar-label-${index}`, size: 12, color: "text-base", truncate: true, shrink: true }),
      valueText
        ? ui.text(valueText, {
            key: `bar-value-${index}`,
            size: 12,
            weight: "semibold",
            tabular: true,
            noWrap: true,
            color: (pct === undefined ? "text-strong" : toneColor(tone)) as never,
          })
        : null,
    ]),
  ]
  if (pct !== undefined) {
    children.push(
      ui.progressBar({
        key: `bar-track-${index}`,
        w: "full",
        value: clampPct(pct),
        max: 100,
        tone: tone === "neutral" ? "success" : tone,
        height: 5,
        label: `${item.label} 已用比例`,
      }),
    )
  }
  if (item.hint) {
    const isReset = item.hint.startsWith("↻")
    children.push(
      ui.row({ key: `bar-hint-${index}`, w: "full", align: "center", gap: 4 }, [
        isReset ? ui.icon("refresh", { key: `bar-hint-icon-${index}`, size: 11, color: "text-weak" }) : null,
        ui.text(isReset ? resetText(item.hint) : item.hint, {
          key: `bar-hint-text-${index}`,
          size: 11,
          color: "text-weak",
          wrap: true,
        }),
      ]),
    )
  }
  return ui.col({ key: `bar-${index}`, w: "full", minW: 0, gap: 4 }, children)
}

function quotaGroup(
  row: QuotaRow,
  now: number,
  onToggle: (pid: string, visibleOpen: boolean) => void,
): UiNode {
  const item = representativeItem(row.data.items)
  const trail = quotaStatusTrail(row.status, row.open, now)
  const summary = quotaSummaryText(item).replace(/↻\s*/, "重置 ")
  const summaryTone = usageTone(quotaPct(item))
  const trailInfo = trail ? trailLabel(trail, row.status.fetching) : undefined
  const titleRow: (UiNode | null)[] = [
    ui.text(row.name, {
      key: `q-name-${row.pid}`,
      size: 12,
      weight: "semibold",
      truncate: true,
      shrink: true,
      color: row.current ? "accent" : "text-strong",
      help: row.name,
    }),
    trailInfo
      ? ui.text(trailInfo.text, {
          key: `q-trail-${row.pid}`,
          size: 11,
          noWrap: true,
          color: trailInfo.color as never,
        })
      : null,
    ui.spacer({ key: `q-gap-${row.pid}` }),
    ui.icon(row.open ? "chevron-down" : "chevron-right", {
      key: `q-arrow-${row.pid}`,
      size: 12,
      color: "icon-weak",
    }),
  ]
  const headerChildren: UiNode[] = [
    ui.row({ key: `q-title-${row.pid}`, w: "full", align: "center", gap: 6 }, titleRow),
  ]
  if (!row.open && summary) {
    headerChildren.push(
      ui.text(summary, {
        key: `q-summary-${row.pid}`,
        size: 11,
        wrap: true,
        color: (summaryTone === "neutral" ? "text-weak" : toneColor(summaryTone)) as never,
        help: summary,
      }),
    )
  }
  const children: UiNode[] = [
    ui.col(
      {
        key: `q-head-${row.pid}`,
        role: "button",
        w: "full",
        minW: 0,
        gap: 2,
        px: 6,
        py: 5,
        radius: 4,
        hover: "surface-hover",
        press: "surface-press",
        label: `${row.name} 额度${row.open ? "，点击收起" : "，点击展开"}`,
        onPress: () => onToggle(row.pid, row.open),
      },
      headerChildren,
    ),
  ]
  if (row.open) {
    children.push(
      ui.col(
        { key: `q-panel-${row.pid}`, w: "full", gap: 9, pt: 2, px: 8, pb: 6 },
        row.data.items.map((entry, index) => quotaBarRow(entry, index)),
      ),
    )
  }
  return ui.col({ key: `quota-${row.pid}`, w: "full", minW: 0, gap: 2 }, children)
}

function quotaCard(
  rows: QuotaRow[],
  now: number,
  onToggle: (pid: string, visibleOpen: boolean) => void,
  version: string | undefined,
): UiNode | undefined {
  if (rows.length === 0) return undefined
  return card(
    "hud-quota",
    SECTION_QUOTA_TITLE,
    "status",
    [ui.col({ key: "quota-list", w: "full", gap: 4 }, rows.map((row) => quotaGroup(row, now, onToggle)))],
    version,
  )
}

function statCell(key: string, label: string, value: string, color?: string): UiNode | null {
  if (!value) return null
  return ui.row({ key, align: "center", gap: 4, shrink: true }, [
    ui.text(label, { key: `${key}-label`, size: 10, color: "text-weaker", noWrap: true }),
    ui.text(value, {
      key: `${key}-value`,
      size: 11,
      weight: "medium",
      tabular: true,
      noWrap: true,
      color: (color ?? "text-strong") as never,
    }),
  ])
}

function metaLine(key: string, main: string, sub?: string): UiNode | null {
  if (!main) return null
  const children: (UiNode | null)[] = [
    ui.text(main, {
      key: `${key}-main`,
      size: 11,
      color: "text-weak",
      truncate: true,
      shrink: true,
      help: main,
    }),
  ]
  if (sub) {
    children.push(ui.text("·", { key: `${key}-sep`, size: 11, color: "border-base", noWrap: true }))
    children.push(
      ui.text(sub, {
        key: `${key}-sub`,
        size: 11,
        color: "text-base",
        truncate: true,
        shrink: true,
        help: sub,
      }),
    )
  }
  return ui.row({ key, w: "full", minW: 0, align: "center", gap: 4 }, children)
}

function agentRow(row: SubagentRow): UiNode {
  const tone = stateTone(row.state)
  const heading = row.title || row.agent
  const modelText = row.modelName ?? row.modelID ?? ""
  const details: (UiNode | null)[] = [
    metaLine(`agent-meta-${row.id}`, row.agentName ?? row.agent, row.providerName),
    modelText ? metaLine(`agent-model-${row.id}`, modelText, row.variant) : null,
  ]
  const stats: (UiNode | null)[] = [
    statCell(`agent-elapsed-${row.id}`, "耗时", fmtElapsed(row.elapsedMs)),
    statCell(`agent-tokens-${row.id}`, "消耗", fmtTokens(row.tokens)),
    statCell(
      `agent-cache-${row.id}`,
      "缓存",
      row.cacheRate === undefined ? "" : fmtPct(row.cacheRate),
      "status-success",
    ),
  ]
  const perfText = fmtPerf(row.ttftMs, row.tps)
  return ui.col(
    { key: `agent-${row.id}`, w: "full", minW: 0, gap: 3, pad: 8, radius: 6, fill: "surface-2" },
    [
      ui.row({ key: `agent-title-${row.id}`, w: "full", align: "center", gap: 6 }, [
        ui.box({ key: `agent-dot-${row.id}`, w: 6, h: 6, radius: 3, fill: toneColor(tone) as never }),
        ui.text(heading, {
          key: `agent-heading-${row.id}`,
          size: 12,
          weight: "semibold",
          color: "text-strong",
          truncate: true,
          shrink: true,
          grow: 1,
          help: heading,
        }),
        ui.text(STATUS_TEXT[row.state], {
          key: `agent-state-${row.id}`,
          size: 10,
          weight: "medium",
          noWrap: true,
          color: toneColor(tone) as never,
        }),
      ]),
      ...details,
      ui.row({ key: `agent-stats-${row.id}`, w: "full", gap: 8, wrap: true, align: "center" }, stats),
      perfText
        ? ui.row({ key: `agent-perf-${row.id}`, w: "full", align: "center", gap: 6 }, [
            row.ttftMs !== undefined
              ? ui.row({ key: `agent-ttft-${row.id}`, align: "center", gap: 4 }, [
                  ui.text("TTFT", { key: `agent-ttft-label-${row.id}`, size: 10, color: "text-weaker" }),
                  ui.text(fmtSec(row.ttftMs), {
                    key: `agent-ttft-value-${row.id}`,
                    size: 11,
                    weight: "medium",
                    tabular: true,
                    color: "text-base",
                  }),
                ])
              : null,
            row.ttftMs !== undefined && row.tps !== undefined
              ? ui.text("·", { key: `agent-perf-sep-${row.id}`, size: 11, color: "text-weaker" })
              : null,
            row.tps !== undefined
              ? ui.text(fmtTpsText(row.tps), {
                  key: `agent-tps-${row.id}`,
                  size: 11,
                  weight: "medium",
                  tabular: true,
                  color: "text-base",
                })
              : null,
          ])
        : null,
    ],
  )
}

function capsule(
  key: string,
  state: "running" | "stopped" | "failed",
  label: string,
  value: number,
): UiNode {
  const tone = state === "running" ? "success" : state === "failed" ? "danger" : "warning"
  const bg = state === "running" ? "status-success-bg" : state === "failed" ? "status-danger-bg" : "status-warning-bg"
  return ui.row(
    {
      key,
      align: "center",
      gap: 4,
      px: 5,
      py: 2,
      radius: 4,
      fill: bg,
      help: `${label} ${value}`,
    },
    [
      ui.box({ key: `${key}-dot`, w: 5, h: 5, radius: 3, fill: toneColor(tone) as never }),
      ui.text(label, { key: `${key}-label`, size: 10, color: "text-weak", noWrap: true }),
      ui.text(String(value), {
        key: `${key}-value`,
        size: 11,
        weight: "semibold",
        tabular: true,
        noWrap: true,
        color: toneColor(tone) as never,
      }),
    ],
  )
}

function subagentCard(data: HudViewData, actions: HudActions): UiNode | undefined {
  const { agents } = data
  if (agents.rows.length === 0) return undefined
  const head: UiNode[] = [
    capsule("cap-running", "running", "运行中", agents.counts.running),
    capsule("cap-stopped", "stopped", "已停止", agents.counts.stopped),
  ]
  if (agents.counts.failed > 0) head.push(capsule("cap-failed", "failed", "失败", agents.counts.failed))
  head.push(ui.spacer({ key: "counts-gap" }))
  if (agents.total) {
    head.push(ui.text("合计", { key: "total-label", size: 11, color: "text-weaker", noWrap: true }))
    head.push(
      ui.text(agents.total, {
        key: "total-value",
        size: 11,
        weight: "semibold",
        tabular: true,
        noWrap: true,
        color: "text-strong",
      }),
    )
  }
  const body: UiNode[] = [
    ui.row({ key: "agents-counts", w: "full", align: "center", gap: 5, wrap: true }, head),
    ui.col({ key: "agents-head-list", w: "full", gap: 6 }, agents.head.map(agentRow)),
  ]
  if (agents.tail.length > 0) {
    body.push(
      ui.row(
        {
          key: "agents-more",
          role: "button",
          w: "full",
          px: 6,
          py: 4,
          radius: 4,
          hover: "surface-hover",
          press: "surface-press",
          align: "center",
          gap: 5,
          onPress: () => actions.toggleHistory(),
        },
        [
          ui.icon(agents.showAllDone ? "chevron-down" : "chevron-right", {
            key: "agents-more-icon",
            size: 12,
            color: "icon-weak",
          }),
          ui.text(agents.showAllDone ? "收起历史" : `更早的 ${agents.tail.length} 条`, {
            key: "agents-more-text",
            size: 11,
            color: "text-weak",
          }),
        ],
      ),
    )
    if (agents.showAllDone) {
      body.push(ui.col({ key: "agents-tail-list", w: "full", gap: 6 }, agents.tail.map(agentRow)))
    }
  }
  const version = !data.hasUsage && !data.hasQuota ? `v${data.version}` : undefined
  return card("hud-agents", SECTION_SUBAGENT_TITLE, "task", body, version)
}

function updateBanner(update: { latestVersion: string }, actions: HudActions): UiNode {
  return ui.row(
    {
      key: "hud-update",
      w: "full",
      fill: "surface-2",
      border: "border-weak",
      radius: 6,
      px: 6,
      py: 4,
      gap: 4,
      align: "center",
    },
    [
      ui.row(
        {
          key: "hud-update-open",
          role: "button",
          grow: 1,
          minW: 0,
          align: "center",
          gap: 6,
          px: 4,
          py: 4,
          radius: 4,
          hover: "surface-hover",
          press: "surface-press",
          label: "更新 opencode-hud",
          onPress: () => actions.openUpdate(update.latestVersion),
        },
        [
          ui.icon("refresh", { key: "hud-update-icon", size: 13, color: "accent" }),
          ui.text(`v${update.latestVersion} 可用 · 查看更新`, {
            key: "hud-update-text",
            size: 12,
            color: "text-strong",
            truncate: true,
            shrink: true,
            help: `v${update.latestVersion} 可用 · 查看更新`,
          }),
        ],
      ),
      ui.iconButton({
        key: "hud-update-close",
        icon: "close",
        label: "关闭更新提示",
        size: "small",
        variant: "ghost",
        onPress: () => actions.dismissUpdate(),
      }),
    ],
  )
}

export type HudViewData = {
  version: string
  now: number
  stats: SessionStats
  hasUsage: boolean
  hasQuota: boolean
  quotaRows: QuotaRow[]
  agents: {
    rows: SubagentRow[]
    head: SubagentRow[]
    tail: SubagentRow[]
    counts: { running: number; stopped: number; failed: number }
    total?: string
    showAllDone: boolean
  }
  update?: { latestVersion: string }
  loading: boolean
  error?: string
}

export type HudActions = {
  toggleQuota(pid: string, visibleOpen: boolean): void
  toggleHistory(): void
  dismissUpdate(): void
  openUpdate(version: string): void
}

export function renderHud(data: HudViewData, actions: HudActions): UiNode | null {
  const hasContent = data.hasUsage || data.hasQuota || data.agents.rows.length > 0 || data.update !== undefined
  if (!hasContent) {
    if (data.error) {
      return ui.col({ key: "hud-empty", w: "full", pad: 12 }, [
        ui.text(data.error, { key: "hud-empty-text", size: 12, color: "text-weak", wrap: true }),
      ])
    }
    if (data.loading) {
      return ui.col({ key: "hud-loading", w: "full", pad: 12 }, [
        ui.text("加载中…", { key: "hud-loading-text", size: 12, color: "text-weaker" }),
      ])
    }
    return null
  }
  const stack: UiNode[] = []
  if (data.update) stack.push(updateBanner(data.update, actions))
  if (data.hasUsage) {
    stack.push(
      ui.col({ key: "hud-usage", w: "full", gap: 10 }, [
        contextCard(data.stats, `v${data.version}`),
        tokenCard(data.stats),
      ]),
    )
  }
  const quota = quotaCard(
    data.quotaRows,
    data.now,
    (pid, visibleOpen) => actions.toggleQuota(pid, visibleOpen),
    !data.hasUsage ? `v${data.version}` : undefined,
  )
  if (quota) stack.push(quota)
  const agents = subagentCard(data, actions)
  if (agents) stack.push(agents)
  return ui.col(
    { key: "hud", w: "full", h: "full", fill: "bg-base", scrollY: true, pad: 12, gap: 10 },
    stack,
  )
}

export function renderPerfSlot(perf: { ttftMs?: number; tps?: number }, compact: boolean): UiNode | null {
  const ttft = fmtSec(perf.ttftMs)
  const tps = fmtTpsText(perf.tps)
  if (!ttft && !tps) return null
  const children: (UiNode | null)[] = []
  if (!compact) children.push(ui.box({ key: "perf-left", w: 18, h: 1, fill: "border-weak" }))
  if (ttft) {
    if (!compact) {
      children.push(
        ui.text("TTFT ", { key: "perf-ttft-label", size: 11, color: "text-weaker", noWrap: true }),
      )
    }
    children.push(
      ui.text(ttft, {
        key: "perf-ttft-value",
        size: 11,
        weight: "medium",
        tabular: true,
        color: "text-base",
        noWrap: true,
        help: `TTFT ${ttft}`,
      }),
    )
  }
  if (ttft && tps) children.push(ui.text(" · ", { key: "perf-sep", size: 11, color: "text-weaker", noWrap: true }))
  if (tps) {
    children.push(
      ui.text(tps, {
        key: "perf-tps-value",
        size: 11,
        weight: "medium",
        tabular: true,
        color: "text-base",
        noWrap: true,
      }),
    )
  }
  if (!compact) children.push(ui.box({ key: "perf-right", w: "full", h: 1, fill: "border-weak", grow: 1, minW: 8 }))
  return ui.row(
    { key: "hud-perf", align: "center", gap: 3, shrink: true, label: `TTFT ${ttft} ${tps}`.trim() },
    children,
  )
}

export type UpdateDialogProps = {
  version: string
  current: string
  command: string
  releaseUrl?: string
  onCopy(): void
  onOpenRelease(): void
  onClose(): void
}

export function renderUpdateDialog(view: View, props: UpdateDialogProps): UiNode {
  const buttons: UiNode[] = [
    ui.button({
      key: "update-close",
      text: "关闭",
      size: "small",
      variant: "neutral",
      onPress: view.Handler(() => props.onClose()),
    }),
  ]
  if (props.releaseUrl) {
    buttons.push(
      ui.button({
        key: "update-release",
        text: "打开发布页",
        size: "small",
        variant: "neutral",
        onPress: view.Handler(() => props.onOpenRelease()),
      }),
    )
  }
  buttons.push(
    ui.button({
      key: "update-copy",
      text: "复制安装命令",
      size: "small",
      variant: "primary",
      autofocus: true,
      onPress: view.Handler(() => props.onCopy()),
    }),
  )
  return ui.frame({ key: "update-dialog", w: "full", gap: 12, pad: 16 }, [
    ui.dialogHeader({ key: "update-header", title: "更新 opencode-hud" }),
    ui.text(`发现新版本 v${props.version}（当前 v${props.current}）。`, {
      key: "update-lead",
      size: 13,
      color: "text-base",
      wrap: true,
    }),
    ui.text("Rune 桌面插件不能自行覆盖安装目录。请在终端运行安装脚本完成更新：", {
      key: "update-guide",
      size: 12,
      color: "text-weak",
      wrap: true,
    }),
    ui.row(
      {
        key: "update-restart-note",
        w: "full",
        fill: "status-warning-bg",
        border: "status-warning",
        radius: 6,
        px: 10,
        py: 8,
        gap: 8,
        align: "center",
        role: "alert",
      },
      [
        ui.icon("warning", { key: "update-restart-icon", size: 16, color: "status-warning" }),
        ui.text("安装完成后必须重启 OpenCode Desktop 才会生效", {
          key: "update-restart-text",
          size: 13,
          weight: "semibold",
          color: "text-strong",
          wrap: true,
          grow: 1,
          minW: 0,
        }),
      ],
    ),
    ui.code({
      key: "update-command",
      w: "full",
      content: props.command,
      wrap: true,
    }),
    ui.row({ key: "update-actions", w: "full", justify: "end", gap: 8 }, buttons),
  ])
}
