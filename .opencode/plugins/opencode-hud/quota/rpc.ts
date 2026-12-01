// ─── 宿主 RPC 契约包装：只有 Server 入口加载 ───
// contract.ts 保持无宿主依赖（Node 测试与桌面窗口都用纯对象）；这里套上 Rpc.define
// 让宿主的注册/校验链路拿到真正的 PortableDefinition（JSON Schema 是受支持的 portable schema）。
import { Rpc } from "@opencode/plugin/rpc"
import { QuotaDefinition } from "./contract.ts"

export const QuotaRpcDefinition = Rpc.define(QuotaDefinition) satisfies Rpc.PortableDefinition
