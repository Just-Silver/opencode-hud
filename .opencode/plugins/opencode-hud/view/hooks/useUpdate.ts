// ─── ViewModel 片段：更新提示 ───
// 检查本身带磁盘缓存节流（成功 24h / 失败冷却 1h），这里再补一层进程内去重：
// 宿主按会话重建侧边栏，多个实例同时挂载时不应并发检查。
import { createSignal, onCleanup } from "solid-js"
import type { UpdateInfo } from "../../update/index.ts"

export function createUpdateNotice(check: () => Promise<UpdateInfo | undefined>) {
  let pending: Promise<UpdateInfo | undefined> | undefined
  const [dismissed, dismiss] = createSignal(false)

  return function useUpdate() {
    const [update, setUpdate] = createSignal<UpdateInfo | undefined>(undefined)
    let disposed = false
    onCleanup(() => {
      disposed = true
    })

    pending ??= check().catch(() => undefined)
    void pending.then((info) => {
      if (!disposed) setUpdate(info)
    })

    const visible = () => dismissed() ? undefined : update()
    return { update: visible, show: () => visible() !== undefined, dismiss: () => { dismiss(true) } }
  }
}
