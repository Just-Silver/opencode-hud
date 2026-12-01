import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { checkForUpdate, writeUpdateCache } from "../.opencode/plugins/opencode-hud/update/index.ts"
import { assetName } from "../.opencode/plugins/opencode-hud/update/release.ts"
import { sha256Hex, tarGz } from "./helpers/release-fixture.ts"

test("桌面端只允许安装本机检查到的更新", async () => {
  const root = mkdtempSync(join(tmpdir(), "hud-desktop-update-"))
  try {
    const { installOfferedUpdate } = await import("../.opencode/plugins/opencode-hud/update/actions.ts")
    const cachePath = join(root, "check.json")
    const pluginDir = join(root, "plugins", "opencode-hud")
    const now = Date.now()
    writeUpdateCache(cachePath, { lastAttemptAt: now, lastSuccessAt: now, latest: "v99.0.0" })
    const check = { cachePath, now: () => now }
    const requests: string[] = []
    const fetchAsset: typeof fetch = async (input) => {
      requests.push(String(input))
      return new Response("not found", { status: 404 })
    }

    assert.deepEqual(
      await installOfferedUpdate({ version: "98.0.0", pluginDir, fetch: fetchAsset }, check),
      { ok: false, message: "该版本不是本机检测到的更新，请重新检查。" },
    )
    assert.deepEqual(requests, [])

    const failed = await installOfferedUpdate({ version: "99.0.0", pluginDir, fetch: fetchAsset }, check)
    assert.equal(failed.ok, false)
    assert.match(requests[0] ?? "", /opencode-hud-v99\.0\.0\.tar\.gz\.sha256$/)
    assert.equal((await checkForUpdate(check))?.latestVersion, "99.0.0")
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("桌面一键更新按同一个归档安装双端入口并清除提示", async () => {
  const root = mkdtempSync(join(tmpdir(), "hud-desktop-install-"))
  try {
    const { installOfferedUpdate } = await import("../.opencode/plugins/opencode-hud/update/actions.ts")
    const cachePath = join(root, "check.json")
    const pluginDir = join(root, "plugins", "opencode-hud")
    mkdirSync(pluginDir, { recursive: true })
    writeFileSync(join(pluginDir, "tui.tsx"), "old installation\n")
    const now = Date.now()
    writeUpdateCache(cachePath, { lastAttemptAt: now, lastSuccessAt: now, latest: "v99.0.0" })
    const check = { cachePath, now: () => now }
    const files = [
      { name: "tui.tsx", data: "export default {}\n" },
      { name: "index.ts", data: "export default {}\n" },
      { name: "gui-experimental.js", data: "module.exports = {}\n" },
    ]
    const archive = tarGz([
      { name: "opencode-hud/", type: "dir" },
      ...files.map(({ name, data }) => ({ name: `opencode-hud/${name}`, data })),
    ])
    const fetchAsset: typeof fetch = async (input) => new Response(
      String(input).endsWith(".sha256")
        ? `${sha256Hex(archive)}  ${assetName("v99.0.0")}\n`
        : new Uint8Array(archive),
    )

    assert.deepEqual(await installOfferedUpdate({ version: "99.0.0", pluginDir, fetch: fetchAsset }, check), { ok: true })
    for (const { name, data } of files) assert.equal(readFileSync(join(pluginDir, name), "utf8"), data)
    assert.equal(await checkForUpdate(check), undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// Desktop 的安装是「先暂存、退出时落位」：暂存阶段不能动安装目录，也不能提前清更新提示
test("桌面暂存：只准备新版本、不动安装目录、不清更新提示，落位后才生效", async () => {
  const root = mkdtempSync(join(tmpdir(), "hud-desktop-stage-"))
  try {
    const { applyStagedUpdate } = await import("../.opencode/plugins/opencode-hud/update/apply.ts")
    const { installOfferedUpdate } = await import("../.opencode/plugins/opencode-hud/update/actions.ts")
    const cachePath = join(root, "check.json")
    const pluginDir = join(root, "plugins", "opencode-hud")
    mkdirSync(pluginDir, { recursive: true })
    writeFileSync(join(pluginDir, "tui.tsx"), "old installation\n")
    const now = Date.now()
    writeUpdateCache(cachePath, { lastAttemptAt: now, lastSuccessAt: now, latest: "v99.0.0" })
    const check = { cachePath, now: () => now }
    const files = [
      { name: "tui.tsx", data: "export default {}\n" },
      { name: "index.ts", data: "export default {}\n" },
      { name: "gui-experimental.js", data: "module.exports = {}\n" },
    ]
    const archive = tarGz([
      { name: "opencode-hud/", type: "dir" },
      ...files.map(({ name, data }) => ({ name: `opencode-hud/${name}`, data })),
    ])
    const fetchAsset: typeof fetch = async (input) => new Response(
      String(input).endsWith(".sha256")
        ? `${sha256Hex(archive)}  ${assetName("v99.0.0")}\n`
        : new Uint8Array(archive),
    )

    const staged = await installOfferedUpdate({ version: "99.0.0", pluginDir, fetch: fetchAsset, mode: "stage" }, check)
    assert.equal(staged.ok, true)
    if (!staged.ok) return
    assert.ok(staged.staged, "暂存模式必须返回暂存目录")
    assert.equal(readFileSync(join(pluginDir, "tui.tsx"), "utf8"), "old installation\n", "暂存阶段不能动安装目录")
    for (const { name, data } of files) assert.equal(readFileSync(join(staged.staged.stage, name), "utf8"), data)
    assert.equal((await checkForUpdate(check))?.latestVersion, "99.0.0", "暂存还没生效，更新提示必须保留")

    assert.deepEqual(applyStagedUpdate(staged.staged), { ok: true })
    for (const { name, data } of files) assert.equal(readFileSync(join(pluginDir, name), "utf8"), data)
    assert.equal(existsSync(staged.staged.container), false, "落位成功后不能留下事务容器")
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
