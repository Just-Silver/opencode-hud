import { app } from "electron"
import { Ipc, type Context, type Plugin } from "@opencode/plugin/gui"
import { Schema } from "effect"
import { createComponent, createMemo } from "solid-js"
import { applyStagedUpdate } from "../update/apply.ts"
import { installOfferedUpdate } from "../update/actions.ts"
import { checkForUpdate } from "../update/index.ts"
import {
  clearPendingUpdate,
  readPendingUpdate,
  writeApplyResult,
  writePendingUpdate,
} from "../update/pending.ts"
import { VERSION } from "../update/version.ts"
import { useUpdateInstall } from "../view/hooks/useUpdateInstall.ts"

const HudUpdate = Ipc.define({
  id: "opencode-hud.update",
  methods: {
    check: {
      output: Schema.NullOr(Schema.Struct({ latestVersion: Schema.String })),
    },
    install: {
      input: Schema.Struct({ version: Schema.String }),
      output: Schema.Union([
        Schema.Struct({ ok: Schema.Literal(true) }),
        Schema.Struct({ ok: Schema.Literal(false), message: Schema.String }),
      ]),
    },
    // 与 TUI 的「重启」一致：更新已经下载好，这里只负责退出，退出阶段完成替换
    restart: {
      output: Schema.Boolean,
    },
  },
})

// 运行期只下载、校验并暂存，替换放在退出阶段：宿主持有插件目录句柄（目录改名 EPERM、
// 整树删除 ENOTEMPTY，回滚会毁掉旧安装），替换还会热重载本插件的 main 实例、打断正在
// 返回的安装 IPC。退出时没有窗口和 IPC 在等结果，落位用文件级覆盖（不碰目录本身）。
export const setupDesktopUpdate: Plugin.MainSetup = (ctx) => {
  let installing = false

  const onBeforeQuit = () => {
    const pending = readPendingUpdate()
    if (!pending) return
    // 同步执行：生命周期会用 setImmediate 推进 quit，异步步骤会被截断在半途
    const result = applyStagedUpdate(pending)
    clearPendingUpdate()
    writeApplyResult({
      at: Date.now(),
      version: pending.version,
      ok: result.ok,
      ...(result.ok ? {} : { message: result.message }),
    })
    if (!result.ok) {
      console.warn(`[opencode-hud] 更新未能应用：${result.message}`)
      return
    }
    if (pending.restart) app.relaunch()
  }
  app.on("before-quit", onBeforeQuit)

  ctx.provide(HudUpdate, {
    check: async () => (await checkForUpdate()) ?? null,
    async install({ version }) {
      if (installing) return { ok: false as const, message: "已有更新正在安装。" }
      const waiting = readPendingUpdate()
      if (waiting) {
        return { ok: false as const, message: `v${waiting.version} 已下载，退出 OpenCode Desktop 后完成替换。` }
      }
      installing = true
      try {
        const result = await installOfferedUpdate({ version, mode: "stage" })
        if (!result.ok) return result
        if (!result.staged) return { ok: false as const, message: "更新暂存失败：未得到暂存目录。" }
        writePendingUpdate({ ...result.staged, version, restart: false, at: Date.now() })
        return { ok: true as const }
      } finally {
        installing = false
      }
    },
    async restart() {
      const pending = readPendingUpdate()
      if (pending) writePendingUpdate({ ...pending, restart: true })
      // 等这次 IPC 回复发出去再退出（宿主自己也用 setImmediate 避开「quit 被取消」）
      setImmediate(() => app.quit())
      return true
    },
  })

  return () => app.off("before-quit", onBeforeQuit)
}

export async function checkDesktopUpdate(ctx: Context) {
  return (await ctx.main(HudUpdate).check({ signal: ctx.signal })) ?? undefined
}

export function openDesktopUpdate(ctx: Context, version: string, dismiss: () => void) {
  const ipc = ctx.main(HudUpdate)
  ctx.dialogs.open((dialog) => {
    const { phase, error, run } = useUpdateInstall(() => ipc.install({ version }), dismiss)
    const description = createMemo(() => {
      switch (phase()) {
        case "available": return `发现新版本 v${version}（当前 v${VERSION}）。将重新下载并在退出 OpenCode Desktop 时替换插件目录。`
        case "updating": return `正在下载并校验 v${version}…`
        case "done": return `更新已下载，重启 OpenCode Desktop 完成替换，启动即为 v${version}。`
        case "failed": return `更新失败：${error()}`
      }
    })
    const footer = createMemo(() => {
      const button = (label: string, onClick: () => void, confirm = false) =>
        createComponent(ctx.ui.Button, {
          children: label,
          onClick,
          variant: confirm ? "contrast" : "neutral",
          autofocus: confirm,
        })
      switch (phase()) {
        case "available":
          return [button("取消", dialog.close), button("更新", () => void run(), true)]
        case "updating": return undefined
        // 桌面没有「稍后」：待办留着就意味着退出时才替换，和 TUI 那个只关窗的按钮不是一回事
        case "done": return button("重启", () => void ipc.restart({}), true)
        case "failed": return button("关闭", dialog.close, true)
      }
    })
    return createComponent(ctx.ui.Dialog, {
      title: "更新 opencode-hud",
      get children() { return description() },
      get footer() { return footer() },
    })
  })
}
