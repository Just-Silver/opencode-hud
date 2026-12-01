// ─── 退出前应用（stageUpdate / applyStagedUpdate）与待应用标记单元测试 ───
// 背景：Windows 上宿主的 fs.watch 句柄让插件目录改名/整树删除失败（EPERM/ENOTEMPTY）。
// 所以 Desktop 只在运行期暂存，退出时用文件级覆盖落位——这里验证「不碰目录本身」的行为。
import assert from "node:assert/strict"
import { mock, test } from "node:test"
import fs, { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { syncBuiltinESMExports } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { applyStagedUpdate, stageUpdate } from "../.opencode/plugins/opencode-hud/update/apply.ts"
import {
  clearPendingUpdate,
  pendingUpdatePath,
  readPendingUpdate,
  writePendingUpdate,
} from "../.opencode/plugins/opencode-hud/update/pending.ts"

function makeTree(root: string, files: Record<string, string>): void {
  for (const [name, content] of Object.entries(files)) {
    const full = join(root, name)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
}

function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(join(dir, entry.name), relative)
      else out[relative] = readFileSync(join(dir, entry.name), "utf8")
    }
  }
  walk(root, "")
  return out
}

const OLD = { "tui.tsx": "old-entry", "index.ts": "old-server", "view/A.tsx": "old-a", "view/legacy.tsx": "old-legacy" }
const NEW = { "tui.tsx": "new-entry", "index.ts": "new-server", "gui-experimental.js": "new-gui", "view/A.tsx": "new-a" }

test("stageUpdate：只准备新版本，安装目录一个字节都不动", () => {
  const root = mkdtempSync(join(tmpdir(), "hud-stage-"))
  const pluginDir = join(root, "plugins", "opencode-hud")
  const src = join(root, "src")
  makeTree(pluginDir, OLD)
  makeTree(src, NEW)
  try {
    const before = snapshot(pluginDir)
    const staged = stageUpdate(src, pluginDir)
    assert.deepEqual(snapshot(pluginDir), before, "暂存阶段不能改动安装目录")
    assert.deepEqual(snapshot(staged.stage), NEW, "暂存目录必须是完整的新版本")
    assert.equal(staged.pluginDir, pluginDir)
    assert.equal(dirname(staged.container), dirname(pluginDir), "容器必须与安装目录同盘同目录，才能原子改名")
    rmSync(staged.container, { recursive: true, force: true })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 目录改名/删除在运行期不可用：落位必须完全不依赖它们
test("applyStagedUpdate：不依赖目录改名即可落位，并清掉旧版独有文件与容器", () => {
  const root = mkdtempSync(join(tmpdir(), "hud-stage-"))
  const pluginDir = join(root, "plugins", "opencode-hud")
  const src = join(root, "src")
  makeTree(pluginDir, OLD)
  makeTree(src, NEW)
  const realRename = fs.renameSync
  try {
    mock.method(fs, "renameSync", () => {
      throw Object.assign(new Error("EPERM: simulated 目录被占用"), { code: "EPERM" })
    })
    syncBuiltinESMExports()

    const staged = stageUpdate(src, pluginDir)
    assert.deepEqual(applyStagedUpdate(staged), { ok: true })
    assert.deepEqual(snapshot(pluginDir), NEW, "安装目录必须等于新版本")
    assert.equal(existsSync(staged.container), false, "成功后不能留下事务容器")
    assert.equal(existsSync(join(dirname(pluginDir), ".opencode-hud.lock")), false, "不能留下目录锁")
  } finally {
    mock.restoreAll()
    syncBuiltinESMExports()
    fs.renameSync = realRename
    syncBuiltinESMExports()
    rmSync(root, { recursive: true, force: true })
  }
})

test("applyStagedUpdate：写入失败时按备份完整还原，且保留可恢复的备份", () => {
  const root = mkdtempSync(join(tmpdir(), "hud-stage-"))
  const pluginDir = join(root, "plugins", "opencode-hud")
  const src = join(root, "src")
  makeTree(pluginDir, OLD)
  makeTree(src, NEW)
  const readOnly = join(pluginDir, "tui.tsx")
  chmodSync(readOnly, 0o444)
  try {
    const before = snapshot(pluginDir)
    const staged = stageUpdate(src, pluginDir)
    const result = applyStagedUpdate(staged)
    assert.equal(result.ok, false)
    assert.deepEqual(snapshot(pluginDir), before, "失败后安装目录必须与更新前逐字节一致")
    assert.equal(existsSync(staged.container), false, "回滚成功后容器（含暂存与备份）应被清理")
  } finally {
    chmodSync(readOnly, 0o666)
    rmSync(root, { recursive: true, force: true })
  }
})

test("待应用标记：暂存内容不在时视为没有待办", () => {
  const root = mkdtempSync(join(tmpdir(), "hud-stage-"))
  const marker = join(root, "state", "pending-update.json")
  const pluginDir = join(root, "plugins", "opencode-hud")
  const stage = join(root, "plugins", ".opencode-hud-install-x", "stage")
  const container = dirname(stage)
  makeTree(pluginDir, OLD)
  try {
    assert.equal(readPendingUpdate(marker), undefined, "没有标记时没有待办")

    writePendingUpdate({ version: "9.9.9", container, stage, pluginDir, restart: true, at: 1 }, marker)
    assert.equal(readPendingUpdate(marker), undefined, "暂存目录不完整时不能当作待办")

    makeTree(stage, NEW)
    assert.deepEqual(readPendingUpdate(marker), {
      version: "9.9.9",
      container,
      stage,
      pluginDir,
      restart: true,
      at: 1,
    })

    clearPendingUpdate(marker)
    assert.equal(existsSync(marker), false)
    assert.equal(readPendingUpdate(marker), undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("待应用标记默认落在插件数据目录的 pending-update.json", () => {
  assert.equal(pendingUpdatePath().endsWith(join("opencode-hud", "pending-update.json")), true)
})
