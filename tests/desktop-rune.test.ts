// ─── Rune 桌面插件：清单一致性、数据适配、额度快照与更新检查（离线） ───
import assert from "node:assert/strict"
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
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
} from "../.opencode/plugins/opencode-hud/desktop/data.ts"
import {
  createEpochGuard,
  createQuotaMirror,
  quotaRouteKeyOf,
  unwrapQuotaSnapshot,
} from "../.opencode/plugins/opencode-hud/desktop/quota.ts"
import { openHudForSession } from "../.opencode/plugins/opencode-hud/desktop/auto-open.ts"
import {
  checkDesktopUpdateFor,
  installCommandFor,
  parseLatestTagFromApi,
  parseVersionFromSource,
  releaseUrlForVersion,
} from "../.opencode/plugins/opencode-hud/desktop/update.ts"
import { QUOTA_RPC_ID, type QuotaSnapshot } from "../.opencode/plugins/opencode-hud/quota/contract.ts"
import { VERSION } from "../.opencode/plugins/opencode-hud/update/version.ts"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const PLUGIN_DIR = join(ROOT, ".opencode", "plugins", "opencode-hud")

function manifest(): Record<string, string | string[]> {
  const text = readFileSync(join(PLUGIN_DIR, "plugin.toml"), "utf8")
  const out: Record<string, string | string[]> = {}
  for (const line of text.split(/\r?\n/)) {
    const stringField = /^(\w+) = "([^"]*)"$/.exec(line.trim())
    if (stringField) {
      out[stringField[1]] = stringField[2]
      continue
    }
    const arrayField = /^(\w+) = \[(.*)\]$/.exec(line.trim())
    if (arrayField) {
      out[arrayField[1]] = [...arrayField[2].matchAll(/"([^"]*)"/g)].map((m) => m[1])
    }
  }
  return out
}

test("plugin.toml：id/contract/entry/能力符合 Rune 契约，版本与 VERSION 一致", () => {
  const m = manifest()
  assert.equal(m.id, "opencode-hud")
  assert.equal(m.contract, "1.22")
  assert.equal(m.version, VERSION)
  assert.equal(m.entry, "desktop/init.ts")
  assert.ok(existsSync(join(PLUGIN_DIR, String(m.entry))), "entry 必须存在")
  assert.deepEqual([...(m.capabilities as string[])].sort(), ["network", "server-rpc"])
})

test("Rune 入口可达模块图不引入 Electron/Solid/Node 内置模块，相对导入都带扩展名", () => {
  const forbidden = [
    /from\s+["']electron["']/,
    /from\s+["']solid-js(?:\/[^"']*)?["']/,
    /from\s+["']node:/,
    /from\s+["'](?:fs|path|os|crypto|child_process|http|https)["']/,
    /from\s+["']@opencode\/plugin\/gui["']/,
    /from\s+["']@opencode\/client/,
    /from\s+["']@opentui\//,
  ]
  const seen = new Set<string>()
  const missing: string[] = []
  const badRelative: string[] = []
  const forbiddenApi: string[] = []
  const visit = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    const text = readFileSync(file, "utf8")
    for (const pattern of forbidden) {
      assert.equal(pattern.test(text), false, `${relative(PLUGIN_DIR, file)} 命中禁止导入 ${pattern}`)
    }
    const code = text
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*\/\/.*$/, ""))
      .join("\n")
    if (/\.findLast(?:Index)?\s*\(/.test(code)) {
      forbiddenApi.push(`${relative(PLUGIN_DIR, file)} 使用 findLast/findLastIndex`)
    }
    for (const match of text.matchAll(/from\s+["']([^"']+)["']/g)) {
      const spec = match[1]
      if (!spec.startsWith(".")) continue
      if (!/\.(?:ts|tsx|js|jsx)$/.test(spec)) {
        badRelative.push(`${relative(PLUGIN_DIR, file)} -> ${spec}`)
        continue
      }
      const target = join(dirname(file), spec)
      if (!target.startsWith(PLUGIN_DIR) || !existsSync(target) || !statSync(target).isFile()) {
        missing.push(`${relative(PLUGIN_DIR, file)} -> ${spec}`)
        continue
      }
      if (/shared\/http\.ts$/.test(spec) || relative(PLUGIN_DIR, target).replace(/\\/g, "/") === "shared/http.ts") {
        forbiddenApi.push(`${relative(PLUGIN_DIR, file)} -> ${spec} 不应进入窗口模块图`)
      }
      visit(target)
    }
  }
  visit(join(PLUGIN_DIR, "desktop", "init.ts"))
  assert.deepEqual(badRelative, [])
  assert.deepEqual(missing, [])
  assert.deepEqual(forbiddenApi, [])
  assert.ok(seen.size > 5)
})

test("Rune 兼容：插件目录全部脚本不含 import.meta 或顶层 await（桌面端会编译整个目录）", () => {
  const files: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.(?:ts|tsx|js|jsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) files.push(full)
    }
  }
  walk(PLUGIN_DIR)
  assert.ok(files.length > 10)
  for (const file of files) {
    const rel = relative(PLUGIN_DIR, file)
    const text = readFileSync(file, "utf8")
    const code = text
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*\/\/.*$/, ""))
      .join("\n")
    assert.doesNotMatch(code, /\bimport\.meta\b/, `${rel} 含 import.meta，Rune Psychoscript 编译会失败`)
    const lines = code.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      assert.doesNotMatch(
        line,
        /^(?:await\b|for\s+await\b|(?:const|let|var)\s+[^=\n]+=\s*await\b|export\s+const\s+[^=\n]+=\s*await\b)/,
        `${rel}:${i + 1} 顶层 await 不被 Rune Psychoscript 支持`,
      )
    }
  }
})

test("数据适配：Session.Info / 消息倒序 / 累计 tokens 与上下文上限", () => {
  const info = sessionInfoOf({
    data: {
      id: "ses_1",
      tokens: { input: 100, output: 20, reasoning: 5, cache: { read: 300, write: 40 } },
      revert: { messageID: "msg_revert" },
    },
  })
  assert.equal(info?.id, "ses_1")

  const messages = messagesAscOf({
    data: [
      {
        id: "msg_new",
        type: "assistant",
        model: { id: "gpt-a", providerID: "openai" },
        tokens: { input: 1000, output: 900, cache: { read: 98, write: 0 } },
      },
      { id: "msg_revert", type: "user" },
      {
        id: "msg_old",
        type: "assistant",
        model: { id: "gpt-a", providerID: "openai" },
        tokens: { input: 10, output: 5, cache: { read: 100, write: 0 } },
      },
    ],
  })
  assert.deepEqual(
    messages.map((m) => m.id),
    ["msg_old", "msg_revert", "msg_new"],
    "接口按 desc 返回，适配后必须是时间正序",
  )

  const stats = sessionStatsOf(info, messages, {
    contextLimitOf: (ref) => (ref.providerID === "openai" && ref.id === "gpt-a" ? 1000 : undefined),
    providerOfModel: (id) => (id === "gpt-a" ? "openai" : undefined),
  })
  assert.equal(stats.usage?.total, 465, "累计用量来自 SessionInfo.tokens 聚合列")
  assert.equal(stats.cacheRate, 68.2)
  assert.equal(stats.ctxUsage, 115, "上下文取 revert 边界前的最后一条合资格 assistant")
  assert.equal(stats.limit, 1000)
  assert.equal(stats.ctxPct, 11.5)
  assert.equal(stats.providerID, "openai")
  const noRevert = sessionStatsOf({ ...info, revert: undefined }, messages, {
    contextLimitOf: () => 1000,
  })
  assert.equal(noRevert.ctxUsage, 1998, "无 revert 边界时取最后一条 assistant")
})

test("会话列表解析：列表、下一页 cursor、活跃会话与 agent 名称", () => {
  const page = {
    data: [{ id: "child", parentID: "root", tokens: { input: 1 } }],
    cursor: { next: "cursor-2" },
  }
  assert.deepEqual(
    sessionListOf(page).map((item) => item.id),
    ["child"],
  )
  assert.equal(sessionListNextCursor(page), "cursor-2")
  assert.equal(sessionListNextCursor({ data: [], cursor: {} }), undefined)
  assert.deepEqual(activeSessionIDsOf({ data: { a: { type: "running" }, b: { type: "idle" } } }), ["a"])
  assert.deepEqual(
    [...agentNamesOf({ data: [{ id: "build", name: "Build" }, { id: "plan" }] })],
    [["build", "Build"]],
  )
})

test("子代理列表：排除自身与根、运行中优先、常驻最近 5 条已完成并只对可见项读性能", () => {
  const infos = [
    { id: "root", title: "root" },
    { id: "self", parentID: "root", title: "self" },
    { id: "run", parentID: "root", title: "running", time: { created: 1000 } },
    ...Array.from({ length: 7 }, (_, i) => ({
      id: `done-${i}`,
      parentID: "root",
      title: `done ${i}`,
      outcome: "succeeded" as const,
      time: { created: 1000 + i, idle: 2000 + i },
      tokens: { input: 10, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    })),
  ]
  const base = subagentListOf({
    sessionId: "self",
    infos,
    runningIds: ["run"],
    now: 5000,
    showAllDone: false,
  })
  assert.deepEqual(
    base.rows.map((row) => row.id),
    ["run", "done-6", "done-5", "done-4", "done-3", "done-2", "done-1", "done-0"],
  )
  assert.equal(base.head.length, 6, "运行中 + 最近 5 条已完成常驻")
  assert.deepEqual(
    base.tail.map((row) => row.id),
    ["done-1", "done-0"],
  )
  assert.deepEqual(base.counts, { running: 1, stopped: 7, failed: 0 })
  assert.equal(base.total, "70")

  const collapsedTargets = new Set(base.perfTargetIds)
  assert.deepEqual([...collapsedTargets].sort(), ["done-2", "done-3", "done-4", "done-5", "done-6", "run"])

  const expanded = subagentListOf({
    sessionId: "self",
    infos,
    runningIds: ["run"],
    now: 5000,
    showAllDone: true,
    perfOf: (id) => (id === "run" ? { ttftMs: 1200, tps: 42 } : undefined),
  })
  assert.equal(expanded.perfTargetIds.length, 8, "展开历史后可见条目补读性能")
  assert.equal(expanded.rows.find((row) => row.id === "run")?.ttftMs, 1200)
  assert.equal(expanded.rows.find((row) => row.id === "run")?.tps, 42)
})

test("会话性能：沿用守卫，只算已完成 assistant 步", () => {
  const messages = messagesAscOf({
    data: [
      {
        id: "m",
        type: "assistant",
        time: { created: 1000, streamed: 2000, completed: 2600 },
        tokens: { output: 100 },
        content: [{ type: "text" }],
      },
    ],
  })
  const perf = sessionPerfOf(messages)
  assert.equal(perf.ttftMs, undefined, "缺首个内容 part 时间时不猜")
  const withReasoning = messagesAscOf({
    data: [
      {
        id: "m",
        type: "assistant",
        time: { created: 1000, streamed: 2000, completed: 2600 },
        tokens: { output: 100 },
        content: [{ type: "reasoning", time: { created: 1400 } }],
      },
    ],
  })
  const sample = sessionPerfOf(withReasoning)
  assert.equal(sample.ttftMs, 400)
  assert.ok(sample.tps !== undefined && sample.tps > 0)
})

function snapshot(overrides: Partial<QuotaSnapshot> = {}): QuotaSnapshot {
  return {
    boot: "boot-a",
    revision: 1,
    now: 1000,
    providers: [{ id: "openai", name: "OpenAI" }],
    available: ["openai"],
    entries: [
      {
        pid: "openai",
        data: { items: [{ label: "5h", percent: 12 }] },
        status: { phase: "ready", hasData: true, fetching: false, stale: false, updatedAt: 1000 },
      },
    ],
    ...overrides,
  }
}

test("资源读取版本：正常态沿用基础版本，失败态叠加轮询代次", () => {
  const base = resourceReadVersions("12:3", 1)
  assert.equal(base.primary, "12:3")
  assert.notEqual(base.retry, base.primary)
  assert.equal(resourceReadVersions("12:3", 1).retry, base.retry)
  assert.notEqual(resourceReadVersions("12:3", 2).retry, base.retry)
  assert.equal(resourceReadVersions("", 0).primary, "")
})

test("模型索引：modelId → providerId 一次查表且同名取首次命中", () => {
  const index = modelProviderIndex([
    { providerId: "openai", modelId: "gpt-a" },
    { providerId: "other", modelId: "gpt-a" },
    { providerId: "go", modelId: "qwen" },
    { providerId: 1, modelId: "bad" },
  ])
  assert.equal(index.get("gpt-a"), "openai")
  assert.equal(index.get("qwen"), "go")
  assert.equal(index.has("bad"), false)
})

test("额度快照：解包 ServerResponse/RPC output/事件包裹", () => {
  const snap = snapshot()
  assert.equal(unwrapQuotaSnapshot({ ok: true, status: 200, json: { output: snap } })?.revision, 1)
  assert.equal(unwrapQuotaSnapshot({ json: { data: { output: snap } } })?.boot, "boot-a")
  assert.equal(unwrapQuotaSnapshot({ data: snap })?.revision, 1)
  assert.equal(unwrapQuotaSnapshot({ ok: true, json: { output: { bad: true } } }), undefined)
  assert.equal(QUOTA_RPC_ID, "opencode-hud.quota")
})

test("额度镜像：boot/revision 去重、离线屏蔽刷新时刻与老化状态", () => {
  const mirror = createQuotaMirror()
  assert.equal(mirror.apply(snapshot({ revision: 2 })), true)
  assert.equal(mirror.apply(snapshot({ revision: 2 })), false, "同 revision 丢弃")
  assert.equal(mirror.apply(snapshot({ revision: 1 })), false, "旧 revision 丢弃")
  assert.equal(mirror.get("OpenAI")?.items[0].label, "5h")
  assert.equal(mirror.isQuotaProvider("OpenAI"), true)
  assert.equal(mirror.providerName("openai"), "OpenAI")

  // 未在线：不暴露 nextRefreshAt，也不说正在更新
  mirror.markOnline()
  const withRefresh = snapshot({
    revision: 3,
    entries: [
      {
        pid: "openai",
        data: { items: [{ label: "5h", percent: 12 }] },
        status: {
          phase: "ready",
          hasData: true,
          fetching: true,
          stale: false,
          updatedAt: 1000,
          nextRefreshAt: 5000,
        },
      },
    ],
  })
  assert.equal(mirror.apply(withRefresh), true)
  assert.equal(mirror.status("openai", 2000).fetching, true)
  assert.equal(mirror.status("openai", 2000).nextRefreshAt, 5000)
  mirror.markOffline()
  const offline = mirror.status("openai", 2000)
  assert.equal(offline.fetching, false)
  assert.equal(offline.nextRefreshAt, undefined)
  assert.equal(offline.hasData, true)
  assert.equal(mirror.nextCheckAt("openai"), undefined)
  // 超过 QUOTA_STALE_MS（2×5min）后变 stale
  assert.equal(mirror.status("openai", 1000 + 11 * 60_000).phase, "stale")

  // 换服务端实例后旧 boot 的迟到快照不再采纳
  assert.equal(mirror.apply(snapshot({ boot: "boot-b", revision: 1 })), true)
  assert.equal(mirror.apply(snapshot({ boot: "boot-a", revision: 99 })), false)
})

test("额度镜像 reset：清空状态与 boot/retired，保留订阅者", () => {
  const mirror = createQuotaMirror()
  let notified = 0
  mirror.subscribe(() => {
    notified++
  })
  mirror.apply(snapshot({ revision: 5 }))
  mirror.markOnline()
  mirror.apply(snapshot({ boot: "boot-b", revision: 1 }))
  assert.equal(mirror.apply(snapshot({ boot: "boot-a", revision: 99 })), false, "旧 boot 已被 retired")
  const before = notified
  mirror.reset()
  assert.ok(notified > before, "reset 通知订阅者")
  assert.equal(mirror.online(), false)
  assert.deepEqual(mirror.available(), [])
  assert.deepEqual(mirror.listProviders(), [])
  assert.deepEqual(mirror.entryPids(), [])
  assert.equal(mirror.get("openai"), undefined)
  assert.equal(mirror.apply(snapshot({ boot: "boot-a", revision: 0 })), true, "reset 后 retired/revision 归零")
  assert.equal(mirror.isQuotaProvider("openai"), true)
  const afterReset = notified
  mirror.reset()
  assert.equal(notified, afterReset + 1, "listeners 在 reset 后仍保留")
})

test("路由键与请求代次：server/directory 切换判定与旧响应丢弃", () => {
  const route = { serverId: "local", directory: "/w/a" }
  assert.equal(quotaRouteKeyOf(route), quotaRouteKeyOf({ serverId: "local", directory: "/w/a" }))
  assert.notEqual(quotaRouteKeyOf(route), quotaRouteKeyOf({ serverId: "remote", directory: "/w/a" }))
  assert.notEqual(quotaRouteKeyOf(route), quotaRouteKeyOf({ serverId: "local", directory: "/w/b" }))
  assert.equal(quotaRouteKeyOf(null), quotaRouteKeyOf(undefined))

  const guard = createEpochGuard()
  const first = guard.current()
  assert.equal(guard.stale(first), false)
  const next = guard.bump()
  assert.equal(next, first + 1)
  assert.equal(guard.stale(first), true, "切换路由后旧请求代次必须被丢弃")
  assert.equal(guard.stale(guard.current()), false)

  // 断连推进 epoch：旧 epoch 在途请求转为 stale，重连后的新 epoch 刷新不被旧进行中标记挡住
  const inflight = guard.current()
  let refreshingEpoch: number | undefined = inflight
  guard.bump()
  assert.equal(guard.stale(inflight), true, "断连后旧 epoch 请求必须被丢弃")
  const reconnectEpoch = guard.current()
  assert.notEqual(refreshingEpoch, reconnectEpoch, "旧进行中标记不阻塞新 epoch 刷新")
  refreshingEpoch = reconnectEpoch
  if (refreshingEpoch === inflight) refreshingEpoch = undefined
  assert.equal(refreshingEpoch, reconnectEpoch, "旧 epoch 的 finally 不会清掉新 epoch 锁")
})

test("路由会话没有 HUD 时自动打开，其余面板状态不动，且不记忆关闭", () => {
  const opened: Array<{ panelId: string; options: unknown }> = []
  let state: string = "closed"
  const layout = {
    PanelState(panelId: string, sessionId?: string) {
      assert.equal(panelId, "hud")
      assert.ok(sessionId)
      return state
    },
    OpenPanel(panelId: string, options?: unknown) {
      opened.push({ panelId, options })
      state = "visible"
    },
  }

  assert.equal(openHudForSession("ses_1", layout), true)
  assert.deepEqual(opened, [{ panelId: "hud", options: { sessionId: "ses_1", transition: "none" } }])

  for (const settled of ["listed", "selected", "visible"]) {
    state = settled
    const before = opened.length
    assert.equal(openHudForSession("ses_1", layout), false, `${settled} 不应重复打开`)
    assert.equal(opened.length, before)
  }

  state = "closed"
  assert.equal(openHudForSession("ses_1", layout), true, "再次进入已关闭 HUD 的会话仍会打开")
  assert.equal(opened.length, 2)

  assert.equal(openHudForSession("", layout), false)
  assert.equal(openHudForSession(undefined, layout), false)
  assert.equal(opened.length, 2)

  const withTabs: Array<{ panelId: string; options: unknown }> = []
  const busyLayout = {
    PanelState: () => "closed",
    StoredPanels: () => ["terminal:1"],
    OpenPanel(panelId: string, options?: unknown) {
      withTabs.push({ panelId, options })
    },
  }
  assert.equal(openHudForSession("ses_1", busyLayout), true)
  assert.deepEqual(withTabs, [
    { panelId: "hud", options: { sessionId: "ses_1", background: true, transition: "none" } },
  ])
})

test("自动打开 HUD：宿主调用异常时静默放弃", () => {
  const throwingState = {
    PanelState() {
      throw new Error("layout unavailable")
    },
    OpenPanel() {
      throw new Error("should not be called")
    },
  }
  assert.equal(openHudForSession("ses_1", throwingState), false)

  let calls = 0
  const throwingOpen = {
    PanelState: () => "closed",
    OpenPanel() {
      calls++
      throw new Error("open rejected")
    },
  }
  assert.equal(openHudForSession("ses_1", throwingOpen), false)
  assert.equal(calls, 1)
})

test("桌面更新检查：Rune 走 API tag、缓存节流与失败保留旧版本", async () => {
  assert.equal(parseLatestTagFromApi({ tag_name: "v9.9.9" }), "v9.9.9")
  assert.equal(parseLatestTagFromApi({ tag_name: "v9.9.9-rc.1" }), undefined)
  assert.equal(parseLatestTagFromApi({}), undefined)
  assert.equal(parseVersionFromSource('// header\nexport const VERSION = "6.0.1"\n'), "v6.0.1")
  assert.equal(parseVersionFromSource('export const VERSION = "6.0.1-rc.1"'), undefined)
  assert.equal(parseVersionFromSource("not source"), undefined)
  assert.equal(parseVersionFromSource(undefined), undefined)

  const now = 1_000_000
  let fetched = 0
  let written: string | undefined
  const fresh = await checkDesktopUpdateFor({
    fetchTag: async () => {
      fetched++
      return undefined
    },
    readCacheText: async () => JSON.stringify({ lastAttemptAt: now - 1000, lastSuccessAt: now - 1000, latest: "v99.0.0" }),
    writeCacheText: async (text) => {
      written = text
    },
    now,
  })
  assert.equal(fresh?.latestVersion, "99.0.0")
  assert.equal(fetched, 0, "成功缓存 24h 内不联网")
  assert.equal(written, undefined)

  let staleText: string | null = null
  const beyondCurrent = await checkDesktopUpdateFor({
    fetchTag: async () => {
      fetched++
      return "v999.0.0"
    },
    readCacheText: async () => staleText,
    writeCacheText: async (text) => {
      written = text
    },
    now,
  })
  assert.equal(beyondCurrent?.latestVersion, "999.0.0")
  assert.equal(fetched, 1)
  assert.match(written ?? "", /v999\.0\.0/)

  // 失败：保留上次成功的最新版本，只推进失败冷却
  const failed = await checkDesktopUpdateFor({
    fetchTag: async () => undefined,
    readCacheText: async () =>
      JSON.stringify({
        lastAttemptAt: now - 2 * 60 * 60_000,
        lastSuccessAt: now - 25 * 60 * 60_000,
        latest: "v999.0.0",
      }),
    writeCacheText: async (text) => {
      written = text
    },
    now,
  })
  assert.equal(failed?.latestVersion, "999.0.0")
  assert.deepEqual(JSON.parse(written ?? "{}"), {
    lastAttemptAt: now,
    lastSuccessAt: now - 25 * 60 * 60_000,
    latest: "v999.0.0",
  })
  assert.equal(releaseUrlForVersion("9.9.9"), "https://github.com/Just-Silver/opencode-hud/releases/tag/v9.9.9")
  assert.equal(releaseUrlForVersion("bad"), undefined)
  assert.match(installCommandFor("windows"), /install\.ps1/)
  assert.match(installCommandFor("linux"), /install\.sh/)
})
