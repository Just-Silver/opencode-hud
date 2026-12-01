// ─── quota/backend.ts：本机额度后端（TUI / Server 共用）的业务行为 ───
// 只验收对外可观察结果：探测缓存、状态机委托、快照内容与脱敏；不触碰内部字段。
import { test } from "node:test"
import assert from "node:assert/strict"
import { createRegistry, type ProviderRegistration } from "../.opencode/plugins/opencode-hud/quota/registry.ts"
import { createQuotaBackend } from "../.opencode/plugins/opencode-hud/quota/backend.ts"
import { mapOpencodeGo } from "../.opencode/plugins/opencode-hud/quota/providers/opencode-go.ts"
import { QUOTA_REFRESH_MS, orderQuotaProviders } from "../.opencode/plugins/opencode-hud/model/quota.ts"
import type { QuotaData } from "../.opencode/plugins/opencode-hud/model/types.ts"
import { QuotaRequestError } from "../.opencode/plugins/opencode-hud/shared/http.ts"

const NOW = 1_000_000_000

const HOST = {
  providerIntegrationID: () => undefined,
  directory: () => "/work/hud",
}

function provider(id: string, fetch: ProviderRegistration["fetch"], extra: Partial<ProviderRegistration> = {}) {
  return { id, name: id.toUpperCase(), apiUrl: `https://${id}.test/usage`, fetch, ...extra }
}

test("probe：只返回有凭据的供应商，5 分钟内复用结果", async () => {
  let clock = NOW
  let resolved = 0
  const backend = createQuotaBackend({
    registry: createRegistry([
      provider("alpha", async () => ({ items: [] })),
      provider("beta", async () => ({ items: [] })),
      provider("gamma", async () => ({ items: [] })),
    ]),
    resolveKey: async (pid) => {
      resolved++
      if (pid === "alpha") return { key: "k-alpha", identity: "id-alpha" }
      if (pid === "beta") return null // 有意跳过（状态不明 / 非公共端点）
      return undefined // 没有任何来源
    },
    host: HOST,
    now: () => clock,
    log: () => {},
  })

  assert.deepEqual(await backend.probe(), ["alpha"])
  assert.deepEqual(backend.available(), ["alpha"])

  const afterFirst = resolved
  assert.deepEqual(await backend.probe(), ["alpha"])
  assert.equal(resolved, afterFirst, "5 分钟内不再重新探测凭据")

  clock += QUOTA_REFRESH_MS + 1
  assert.deepEqual(await backend.probe(), ["alpha"])
  assert.ok(resolved > afterFirst, "超过刷新间隔后重新探测凭据")
})

test("probe：并发调用只探测一轮", async () => {
  let resolved = 0
  const backend = createQuotaBackend({
    registry: createRegistry([provider("alpha", async () => ({ items: [] }))]),
    resolveKey: async () => {
      resolved++
      await new Promise((resolve) => setImmediate(resolve))
      return { key: "k", identity: "id" }
    },
    host: HOST,
    log: () => {},
  })

  const [a, b] = await Promise.all([backend.probe(), backend.probe()])
  assert.deepEqual(a, ["alpha"])
  assert.deepEqual(b, ["alpha"])
  assert.equal(resolved, 1)
})

test("store 委托同一状态机：开始与落定各通知一次，快照携带状态", async () => {
  let clock = NOW
  const backend = createQuotaBackend({
    registry: createRegistry([
      provider("alpha", async () => ({ items: [{ label: "5h", percent: 42, hint: "↻ 4h" }] })),
      provider("beta", async () => ({ items: [] })),
    ]),
    resolveKey: async (pid) => ({ key: `k-${pid}`, identity: `id-${pid}` }),
    host: HOST,
    now: () => clock,
    log: () => {},
  })

  await backend.probe()
  const before = backend.snapshot()
  assert.deepEqual(before.entries, [], "没有请求过的供应商不出条目")
  assert.deepEqual(before.providers, [
    { id: "alpha", name: "ALPHA" },
    { id: "beta", name: "BETA" },
  ])
  assert.deepEqual(before.available, ["alpha", "beta"])

  const fetching: boolean[] = []
  backend.subscribe(() => fetching.push(backend.store.status("alpha").fetching))
  await backend.store.load("alpha")

  assert.deepEqual(fetching.slice(0, 2), [true, false], "开始（更新中）与落定各通知一次")

  const after = backend.snapshot()
  assert.ok(after.revision > before.revision, "状态变化推进 revision")
  const alpha = after.entries.find((entry) => entry.pid === "alpha")
  assert.equal(alpha?.data?.items[0]?.percent, 42)
  assert.equal(alpha?.status.phase, "ready")
  assert.equal(alpha?.status.fetching, false)
  assert.equal(alpha?.status.nextRefreshAt, clock + QUOTA_REFRESH_MS)
  assert.equal(after.entries.some((entry) => entry.pid === "beta"), false)
})

test("快照只带展示数据：失败只给 code/status，不带 message 或密钥", async () => {
  const backend = createQuotaBackend({
    registry: createRegistry([
      provider("beta", async () => {
        throw new QuotaRequestError("quota 401: sk-live-secret was rejected", "login_expired", { status: 401 })
      }),
    ]),
    resolveKey: async () => ({ key: "sk-live-secret", identity: "id-beta" }),
    host: HOST,
    log: () => {},
  })

  await backend.store.load("beta")
  const snapshot = backend.snapshot()
  const entry = snapshot.entries.find((candidate) => candidate.pid === "beta")
  assert.deepEqual(entry?.status.error, { code: "login_expired", status: 401 })
  assert.equal(entry?.data, undefined)

  const wire = JSON.stringify(snapshot)
  assert.equal(wire.includes("sk-live-secret"), false, "密钥不得进入 RPC 载荷")
  assert.equal(wire.includes("was rejected"), false, "错误详情不得进入 RPC 载荷")
})

test("探测前后的两种供应商写法共用同一份缓存与刷新节奏", async () => {
  let clock = NOW
  let calls = 0
  const data: QuotaData = { items: [{ label: "5h", percent: 42 }] }
  const backend = createQuotaBackend({
    registry: createRegistry([
      provider("opencode-go", async () => {
        calls++
        return data
      }),
    ]),
    resolveKey: async () => ({ key: "k-test", identity: "id-one" }),
    host: HOST,
    now: () => clock,
    log: () => {},
  })

  // 凭据探测完成前，当前会话只能给出宿主的写法
  const preProbe = orderQuotaProviders({
    current: "OpenCode_Go",
    subagentPids: [],
    available: backend.available(),
  })
  assert.deepEqual(preProbe, ["OpenCode_Go"])
  assert.equal(await backend.store.load(preProbe[0]!), true)

  assert.deepEqual(await backend.probe(), ["opencode-go"])
  const postProbe = orderQuotaProviders({
    current: "OpenCode_Go",
    subagentPids: [],
    available: backend.available(),
  })
  assert.deepEqual(postProbe, ["opencode-go"], "探测后改用注册表写法")

  const secondLoad = await backend.store.load(postProbe[0]!)
  assert.equal(calls, 1, "同一供应商的两种写法只发一次请求")
  assert.equal(secondLoad, false, "同一刷新间隔内应被跳过")
  assert.deepEqual(backend.store.get("opencode-go"), data, "两种写法看到同一份缓存")
  assert.deepEqual(backend.store.get("OpenCode_Go"), data)
  assert.equal(backend.store.nextCheckAt("opencode-go"), clock + QUOTA_REFRESH_MS)
  assert.equal(backend.store.nextCheckAt("OpenCode_Go"), clock + QUOTA_REFRESH_MS)
})

test("额度缺少重置时间时，RPC 快照仍保留用量且不携带不可编码的字段", async () => {
  const backend = createQuotaBackend({
    registry: createRegistry([
      provider("opencode-go", async () => mapOpencodeGo({ usage: { monthly: { percent: 30 } } })),
    ]),
    resolveKey: async () => ({ key: "test-key", identity: "test-account" }),
    host: HOST,
    log: () => {},
  })
  await backend.store.load("opencode-go")
  const snapshot = backend.snapshot()
  assert.deepEqual(snapshot.entries[0]?.data?.items, [{ label: "月", percent: 30 }])
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), snapshot)
})
