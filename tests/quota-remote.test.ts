// ─── quota/remote.ts：桌面窗口的额度后端（RPC 快照 + 事件 + 离线/重连） ───
// 通过假 RPC 驱动公开接口，验证：只发 pid、乱序丢弃、跨窗同步、服务端重启、离线保留旧数据、退订。
import { test } from "node:test"
import assert from "node:assert/strict"
import { setTimeout as delay } from "node:timers/promises"
import { createRemoteQuotaBackend } from "../.opencode/plugins/opencode-hud/quota/remote.ts"
import type { QuotaSnapshot } from "../.opencode/plugins/opencode-hud/quota/contract.ts"

const NOW = Date.now()

type RpcOptions = { signal?: AbortSignal }

class AsyncQueue<T> {
  private items: T[] = []
  private waiters: Array<(result: IteratorResult<T>) => void> = []
  ended = false

  push(item: T) {
    if (this.ended) return
    const waiter = this.waiters.shift()
    if (waiter) waiter({ done: false, value: item })
    else this.items.push(item)
  }

  end() {
    if (this.ended) return
    this.ended = true
    for (const waiter of this.waiters.splice(0)) waiter({ done: true, value: undefined as never })
  }

  async next(): Promise<IteratorResult<T>> {
    if (this.items.length > 0) return { done: false, value: this.items.shift()! }
    if (this.ended) return { done: true, value: undefined as never }
    return new Promise((resolve) => this.waiters.push(resolve))
  }

  async return(): Promise<IteratorResult<T>> {
    this.end()
    return { done: true, value: undefined as never }
  }

  [Symbol.asyncIterator]() {
    return this
  }
}

function snapshot(over: Partial<QuotaSnapshot> & Pick<QuotaSnapshot, "revision" | "boot">): QuotaSnapshot {
  return {
    now: NOW,
    providers: [
      { id: "alpha", name: "Alpha" },
      { id: "beta", name: "Beta" },
    ],
    available: ["alpha", "beta"],
    entries: [],
    ...over,
  }
}

function entry(pid: string, percent: number, over: Partial<QuotaSnapshot["entries"][number]["status"]> = {}) {
  return {
    pid,
    data: { items: [{ label: "5h", percent }] },
    status: {
      phase: "ready" as const,
      hasData: true,
      fetching: false,
      updatedAt: NOW - 60_000,
      nextRefreshAt: NOW + 240_000,
      stale: false,
      ...over,
    },
  }
}

type Server = {
  snapshot(input: unknown, options?: RpcOptions): QuotaSnapshot | Promise<QuotaSnapshot>
  probe(input: unknown, options?: RpcOptions): QuotaSnapshot | Promise<QuotaSnapshot>
  load(input: { pids: string[] }, options?: RpcOptions): QuotaSnapshot | Promise<QuotaSnapshot>
}

function makeClient(server: Server) {
  const queues: AsyncQueue<{ data: QuotaSnapshot }>[] = []
  const calls = {
    snapshots: [] as Array<{ input: unknown; options?: RpcOptions }>,
    probes: [] as Array<{ input: unknown; options?: RpcOptions }>,
    loads: [] as Array<{ input: unknown; options?: RpcOptions }>,
    subscriptions: 0,
  }
  const client = {
    rpc() {
      return {
        snapshot: async (input: unknown, options?: RpcOptions) => {
          calls.snapshots.push({ input, options })
          return server.snapshot(input, options)
        },
        probe: async (input: unknown, options?: RpcOptions) => {
          calls.probes.push({ input, options })
          return server.probe(input, options)
        },
        load: async (input: { pids: string[] }, options?: RpcOptions) => {
          calls.loads.push({ input, options })
          return server.load(input, options)
        },
        events: {
          subscribe: (_name: string, options?: { signal?: AbortSignal }) => {
            calls.subscriptions++
            const queue = new AsyncQueue<{ data: QuotaSnapshot }>()
            queues.push(queue)
            options?.signal?.addEventListener("abort", () => queue.end(), { once: true })
            return queue
          },
        },
      }
    },
  }
  return {
    client,
    calls,
    queues,
    emit(data: QuotaSnapshot) {
      for (const queue of queues) queue.push({ data })
    },
  }
}

function backendOf(fake: ReturnType<typeof makeClient>, options: { onError?: (message: string) => void } = {}) {
  return createRemoteQuotaBackend({
    client: () => fake.client,
    onError: options.onError,
  })
}

test("probe：把服务端快照映射成本地后端，供应商/凭据/数据/状态一致", async () => {
  const fake = makeClient({
    snapshot: () => snapshot({ revision: 1, boot: "b1" }),
    probe: () =>
      snapshot({
        revision: 1,
        boot: "b1",
        entries: [entry("alpha", 42), entry("beta", 7)],
      }),
    load: () => snapshot({ revision: 1, boot: "b1" }),
  })
  const backend = backendOf(fake)

  assert.deepEqual(await backend.probe(), ["alpha", "beta"])
  assert.deepEqual(backend.available(), ["alpha", "beta"])
  assert.deepEqual(backend.listProviders(), [
    { id: "alpha", name: "Alpha" },
    { id: "beta", name: "Beta" },
  ])
  assert.equal(backend.isQuotaProvider("Alpha"), true)
  assert.equal(backend.isQuotaProvider("gamma"), false)
  assert.equal(backend.getProviderName("beta"), "Beta")
  assert.equal(backend.getProviderRenderer("beta"), undefined)

  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 42)
  assert.equal(backend.store.get("AL-pha")?.items[0]?.percent, 42)
  assert.equal(backend.store.status("alpha").phase, "ready")
  assert.equal(backend.store.nextCheckAt("alpha"), NOW + 240_000)
  assert.equal(backend.store.status("gamma").phase, "empty")

  // 客户端只发空输入，不带路径、凭据或集成 id；路由完全由宿主 client 的默认 location 决定
  assert.deepEqual(fake.calls.probes[0]?.input, {})
  assert.equal(fake.calls.probes[0]?.options, undefined)
  assert.equal(fake.calls.subscriptions, 1)
})

test("load：只发 pid 列表，返回后更新状态并通知订阅者", async () => {
  let percent = 10
  const fake = makeClient({
    snapshot: () => snapshot({ revision: 1, boot: "b1" }),
    probe: () => snapshot({ revision: 1, boot: "b1" }),
    load: (input) =>
      snapshot({
        revision: 2,
        boot: "b1",
        entries: [entry("alpha", percent), entry("beta", 3)],
      }),
  })
  const backend = backendOf(fake)
  await backend.probe()

  let notified = 0
  const off = backend.subscribe(() => notified++)
  percent = 55
  assert.equal(await backend.store.load("alpha"), true)
  assert.deepEqual(fake.calls.loads[0]?.input, { pids: ["alpha"] })
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 55)
  assert.equal(backend.store.status("alpha").nextRefreshAt, NOW + 240_000)
  assert.equal(notified, 1)
  off()
})

test("乱序：较旧响应不覆盖较新事件，同 revision 事件只应用一次", async () => {
  let revision = 3
  const fake = makeClient({
    snapshot: () => snapshot({ revision, boot: "b1" }),
    probe: () => snapshot({ revision: 3, boot: "b1", entries: [entry("alpha", 30)] }),
    load: () =>
      snapshot({
        revision: revision,
        boot: "b1",
        entries: [entry("alpha", revision === 6 ? 60 : 40)],
      }),
  })
  const backend = backendOf(fake)
  await backend.probe()
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 30)

  // 另一窗口触发的真实事件：更新中（revision 4）→ 落定（revision 5）
  fake.emit(snapshot({ revision: 4, boot: "b1", entries: [entry("alpha", 50, { fetching: true })] }))
  await delay(0)
  assert.equal(backend.store.status("alpha").fetching, true)
  fake.emit(snapshot({ revision: 5, boot: "b1", entries: [entry("alpha", 50)] }))
  await delay(0)
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 50)
  assert.equal(backend.store.status("alpha").fetching, false)

  // 同 revision 的重复事件不再覆盖（幂等）
  fake.emit(snapshot({ revision: 5, boot: "b1", entries: [entry("alpha", 99)] }))
  await delay(0)
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 50)

  // 本窗口在途响应可能是旧快照：丢弃，不把「更新中」或旧数据盖回来
  revision = 4
  await backend.store.load("alpha")
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 50)

  revision = 6
  await backend.store.load("alpha")
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 60)
})

test("服务端重启：boot 变化后接受新 revision 起点，旧 boot 的迟到响应被丢弃", async () => {
  let response: QuotaSnapshot = snapshot({ revision: 9, boot: "old", entries: [entry("alpha", 10)] })
  const fake = makeClient({
    snapshot: () => response,
    probe: () => response,
    load: () => response,
  })
  const backend = backendOf(fake)

  await backend.probe()
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 10)

  response = snapshot({ revision: 1, boot: "new", entries: [entry("alpha", 20)] })
  await backend.probe()
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 20, "新进程 revision 从 1 开始也应接受")

  response = snapshot({ revision: 10, boot: "old", entries: [entry("alpha", 99)] })
  await backend.store.load("alpha")
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 20, "旧进程的迟到响应不得复活")
})

test("其它项目的额度事件不会替换本机默认位置的额度或排程", async () => {
  const due = NOW + 240_000
  const own = snapshot({ revision: 1, boot: "default", entries: [entry("alpha", 12, { nextRefreshAt: due })] })
  const fake = makeClient({
    snapshot: () => own,
    probe: () => own,
    load: () => snapshot({ revision: 2, boot: "default", entries: [entry("alpha", 15)] }),
  })
  const backend = backendOf(fake)
  await backend.probe()

  fake.emit(snapshot({ revision: 100, boot: "other-project", entries: [entry("alpha", 99, { nextRefreshAt: NOW - 1 })] }))
  await delay(0)
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 12)
  assert.equal(backend.store.nextCheckAt("alpha"), due)

  await backend.store.load("alpha")
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 15)
})

test("离线：请求失败保留旧数据并只报告一次，恢复后重新订阅事件", async () => {
  let offline = false
  const fake = makeClient({
    snapshot: () => snapshot({ revision: 1, boot: "b1" }),
    probe: () => {
      if (offline) throw new Error("server unreachable")
      return snapshot({ revision: 2, boot: "b1", available: ["alpha"], entries: [entry("alpha", 12)] })
    },
    load: () => {
      if (offline) throw new Error("server unreachable")
      return snapshot({ revision: 1, boot: "b1" })
    },
  })
  const errors: string[] = []
  const backend = backendOf(fake, { onError: (message) => errors.push(message) })
  await backend.probe()
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 12)
  assert.equal(fake.calls.subscriptions, 1)

  // 事件流中断（sidecar 重启/网络断开）
  fake.queues[0]?.end()
  await delay(0)

  offline = true
  assert.equal(await backend.store.load("alpha"), false)
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 12, "离线不擦除已展示的数据")
  assert.equal(backend.store.status("alpha").fetching, false, "失败后不能钉在更新中")
  assert.equal(errors.length, 1)
  await backend.store.load("alpha")
  assert.equal(errors.length, 1, "同一段离线只报告一次")

  offline = false
  assert.deepEqual(await backend.probe(), ["alpha"])
  assert.equal(backend.online(), true)
  assert.equal(fake.calls.subscriptions, 2, "恢复后重新订阅跨窗事件")

  fake.emit(snapshot({ revision: 3, boot: "b1", entries: [entry("alpha", 77)] }))
  await delay(0)
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 77)
})

test("离线：不再按旧的 nextRefreshAt 唤醒，状态不钉在更新中，恢复后通知", async () => {
  const future = NOW + 5 * 60_000
  let failing = false
  const fake = makeClient({
    snapshot: () => snapshot({ revision: 1, boot: "b1" }),
    probe: () =>
      snapshot({
        revision: 1,
        boot: "b1",
        entries: [entry("alpha", 42, { fetching: true, nextRefreshAt: future })],
      }),
    load: () => {
      if (failing) throw new Error("server unreachable")
      return snapshot({
        revision: 2,
        boot: "b1",
        entries: [entry("alpha", 43, { nextRefreshAt: future })],
      })
    },
  })
  const backend = backendOf(fake)
  const changes: boolean[] = []
  backend.subscribe(() => changes.push(backend.online()))

  await backend.probe()
  assert.equal(backend.store.nextCheckAt("alpha"), future)
  assert.equal(backend.store.status("alpha").fetching, true)

  failing = true
  assert.equal(await backend.store.load("alpha"), false)

  // 旧数据继续展示，但不能伪装「正在更新」，也不能按旧时刻继续排程（否则 scheduleWake 会 250ms 空转）
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 42)
  assert.equal(backend.store.nextCheckAt("alpha"), undefined)
  assert.equal(backend.store.status("alpha").fetching, false)
  assert.equal(backend.store.status("alpha").nextRefreshAt, undefined)
  assert.equal(backend.store.status("alpha").phase, "ready")
  assert.equal(changes.includes(false), true, "离线要通知订阅者重排唤醒")
  assert.equal(backend.online(), false)

  failing = false
  await backend.probe()
  assert.equal(backend.online(), true)
  assert.equal(changes.at(-1), true, "恢复要通知，倒计时得以重新排程")
  assert.equal(backend.store.nextCheckAt("alpha"), future)
})

test("dispose：释放事件订阅，之后的事件不再改数据", async () => {
  const fake = makeClient({
    snapshot: () => snapshot({ revision: 1, boot: "b1" }),
    probe: () => snapshot({ revision: 1, boot: "b1", entries: [entry("alpha", 10)] }),
    load: () => snapshot({ revision: 1, boot: "b1" }),
  })
  const backend = backendOf(fake)
  await backend.probe()
  assert.equal(fake.calls.subscriptions, 1)

  backend.dispose()
  backend.dispose()
  assert.equal(fake.queues[0]?.ended, true)

  fake.emit(snapshot({ revision: 2, boot: "b1", entries: [entry("alpha", 99)] }))
  await delay(0)
  assert.equal(backend.store.get("alpha")?.items[0]?.percent, 10)
})
