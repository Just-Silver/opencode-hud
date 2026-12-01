// ─── 额度双端契约：TUI / Server 本地后端与桌面远端后端共用的类型 + RPC 定义 ───
// 本模块必须保持「浏览器安全」且无宿主运行时依赖：不得 import fs / path / crypto / bun:sqlite，
// 也不 import @opencode/plugin（Node 测试直接加载本模块）。宿主契约包装见 quota/rpc.ts。
import type { QuotaData, QuotaPhase, QuotaStatus } from "../model/types.ts"

export const QUOTA_RPC_ID = "opencode-hud.quota"

// 供应商展示元数据；renderer 是注册表里的共享渲染器名（省略 = 默认 bars）
export type QuotaProviderInfo = {
  id: string
  name: string
  renderer?: string
}

// 跨进程只传「能判断该不该重试」的失败结构；message 留在 Server 进程，不上线。
export type QuotaWireError = {
  code: string
  status?: number
}

export type QuotaWireStatus = {
  phase: QuotaPhase
  hasData: boolean
  fetching: boolean
  ageMs?: number
  stale: boolean
  updatedAt?: number
  nextRefreshAt?: number
  error?: QuotaWireError
}

export type QuotaEntrySnapshot = {
  pid: string
  data?: QuotaData
  status: QuotaWireStatus
}

// revision 在单个 Server 进程内单调递增；boot 标识进程实例，重启后 revision 会归零。
// 客户端用 boot 判断「换了一个服务端」，用 revision 丢弃乱序的旧快照/旧响应。
export type QuotaSnapshot = {
  boot: string
  revision: number
  now: number
  providers: QuotaProviderInfo[]
  available: string[]
  entries: QuotaEntrySnapshot[]
}

export type QuotaLoadInput = {
  pids: string[]
}

// 与 model/quota.ts 的 QuotaStore 同形：本机后端直接返回真实 store，桌面后端用快照镜像。
export interface QuotaStoreLike {
  get(pid: string): QuotaData | undefined
  status(pid: string, now?: number): QuotaStatus
  nextCheckAt(pid: string): number | undefined
  load(pid: string, opts?: { force?: boolean }): Promise<boolean>
  subscribe(fn: () => void): () => void
}

// useQuota 只依赖这些能力；请求节奏（最小间隔/退避/Retry-After/并发去重）由 store 决定。
export interface QuotaBackend {
  readonly store: QuotaStoreLike
  listProviders(): QuotaProviderInfo[]
  isQuotaProvider(pid: string): boolean
  getProviderName(pid: string): string | undefined
  getProviderRenderer(pid: string): string | undefined
  /** 最近一次探测命中的供应商（不会触发请求）。 */
  available(): string[]
  /** 探测有凭据的已启用供应商（实现内部负责 5min 缓存与并发去重）。 */
  probe(): Promise<string[]>
  /** 数据/状态/探测结果变化；返回退订函数。 */
  subscribe(fn: () => void): () => void
}

// ─── RPC JSON Schema（Draft 2020-12 子集；宿主用同一套 schema 校验入参与返回值） ───

const EmptyInput = {
  type: "object",
  properties: {},
} as const

const LoadInput = {
  type: "object",
  properties: {
    pids: { type: "array", items: { type: "string" } },
  },
  required: ["pids"],
} as const

const ProviderSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    renderer: { type: "string" },
  },
  required: ["id", "name"],
} as const

const ItemSchema = {
  type: "object",
  properties: {
    label: { type: "string" },
    percent: { type: "number" },
    text: { type: "string" },
    hint: { type: "string" },
  },
  required: ["label"],
} as const

const ErrorSchema = {
  type: "object",
  properties: {
    code: { type: "string" },
    status: { type: "number" },
  },
  required: ["code"],
} as const

const StatusSchema = {
  type: "object",
  properties: {
    phase: { type: "string" },
    hasData: { type: "boolean" },
    fetching: { type: "boolean" },
    ageMs: { type: "number" },
    stale: { type: "boolean" },
    updatedAt: { type: "number" },
    nextRefreshAt: { type: "number" },
    error: ErrorSchema,
  },
  required: ["phase", "hasData", "fetching", "stale"],
} as const

const SnapshotSchema = {
  type: "object",
  properties: {
    boot: { type: "string" },
    revision: { type: "number" },
    now: { type: "number" },
    providers: { type: "array", items: ProviderSchema },
    available: { type: "array", items: { type: "string" } },
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          pid: { type: "string" },
          data: {
            type: "object",
            properties: {
              items: { type: "array", items: ItemSchema },
            },
            required: ["items"],
          },
          status: StatusSchema,
        },
        required: ["pid", "status"],
      },
    },
  },
  required: ["boot", "revision", "now", "providers", "available", "entries"],
} as const

export const QuotaDefinition = {
  id: QUOTA_RPC_ID,
  methods: {
    snapshot: { input: EmptyInput, output: SnapshotSchema },
    probe: { input: EmptyInput, output: SnapshotSchema },
    load: { input: LoadInput, output: SnapshotSchema },
  },
  events: {
    changed: { schema: SnapshotSchema },
  },
} as const
