import { app } from "electron"
import { Ipc, type Context, type Plugin } from "@opencode/plugin/gui"
import { Schema } from "effect"
import { createComponent, createMemo } from "solid-js"
import { installOfferedUpdate } from "../update/actions.ts"
import { checkForUpdate } from "../update/index.ts"
import { VERSION } from "../update/version.ts"
import { useUpdateInstall } from "../view/hooks/useUpdateInstall.ts"

const HudUpdate = Ipc.define({
  id: "opencode-hud.update",
  methods: {
    check: {
      output: Schema.NullOr(Schema.Struct({ latestVersion: Schema.String })),
    },
    install: {
      input: Schema.Struct({ version: Schema.String, restart: Schema.Boolean }),
      output: Schema.Union([
        Schema.Struct({ ok: Schema.Literal(true) }),
        Schema.Struct({ ok: Schema.Literal(false), message: Schema.String }),
      ]),
    },
  },
})

export const setupDesktopUpdate: Plugin.MainSetup = (ctx) => {
  let pending: ReturnType<typeof installOfferedUpdate> | undefined
  ctx.provide(HudUpdate, {
    check: async () => (await checkForUpdate()) ?? null,
    async install({ version, restart }) {
      if (pending) return { ok: false, message: "已有更新正在安装。" }
      pending = installOfferedUpdate({ version })
      try {
        const result = await pending
        // 更新插件会重载窗口和主进程的插件实例，不能等安装结束后再发第二次 IPC。
        if (result.ok && restart) {
          app.relaunch()
          app.quit()
        }
        return result
      } finally {
        pending = undefined
      }
    },
  })
}

export async function checkDesktopUpdate(ctx: Context) {
  return (await ctx.main(HudUpdate).check({ signal: ctx.signal })) ?? undefined
}

export function openDesktopUpdate(ctx: Context, version: string, dismiss: () => void) {
  const ipc = ctx.main(HudUpdate)
  ctx.dialogs.open((dialog) => {
    let restart = false
    const { phase, error, run } = useUpdateInstall(() => ipc.install({ version, restart }), dismiss)
    const description = createMemo(() => {
      switch (phase()) {
        case "available": return `发现新版本 v${version}（当前 v${VERSION}）。将重新下载并替换插件目录。`
        case "updating": return `正在下载并安装 v${version}…`
        case "done": return "更新完成。若未选择立即重启，请在方便时重新打开 OpenCode Desktop。"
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
          return [
            button("取消", dialog.close),
            button("更新，稍后重启", () => void run()),
            button("更新并重启", () => { restart = true; void run() }, true),
          ]
        case "updating": return undefined
        case "done": return button("关闭", dialog.close, true)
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
