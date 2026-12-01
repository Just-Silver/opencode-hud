// 桌面 HUD 浏览器回归：真实 HudView + useSubagents（桌面模式），只隔离宿主数据接口。
// 依赖只在本目录；不进入插件运行时，也不访问真实安装 / 会话 / 网络。
// 安装：npm ci；浏览器：npm exec -- playwright install --with-deps chromium（Ubuntu）。
// Windows 本机可用 HUD_BROWSER_PATH 指向 Edge，跳过浏览器下载。运行：npm test。
import assert from "node:assert/strict"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { build } from "esbuild"
import { chromium } from "playwright"

const here = path.dirname(fileURLToPath(import.meta.url))
const bundle = path.join(here, "dist", "bundle.js")
const pageUrl = pathToFileURL(path.join(here, "index.html")).href

async function buildFixture() {
  await build({
    entryPoints: [path.join(here, "fixture.ts")],
    bundle: true,
    platform: "browser",
    format: "iife",
    nodePaths: [path.join(here, "node_modules")],
    define: { "process.env.NODE_ENV": '"production"' },
    outfile: bundle,
    logLevel: "warning",
  })
}

function launchOptions() {
  const executablePath = process.env.HUD_BROWSER_PATH
  return {
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--no-sandbox", "--disable-gpu"],
  }
}

async function openPage(browser, sessionID) {
  const page = await browser.newPage()
  const errors = []
  page.on("pageerror", (error) => errors.push(String(error)))
  await page.goto(`${pageUrl}?session=${encodeURIComponent(sessionID)}`)
  await page.waitForFunction(() => window.hudTest?.ready === true)
  page.__errors = errors
  return page
}

const stats = (page) => page.evaluate(() => window.hudTest.sync.stats())

async function releaseAndSettle(page) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const current = await stats(page)
    if (current.inFlight === 0) return current
    await page.evaluate(() => window.hudTest.sync.releaseAll())
  }
  throw new Error("消息同步队列未排空")
}

async function expandHistory(page) {
  const more = page.locator(".oc-hud-agent__more")
  await more.waitFor({ state: "visible" })
  const text = (await more.innerText()).trim()
  const count = Number(/更早的\s*(\d+)\s*条/.exec(text)?.[1] ?? "0")
  assert.ok(count > 0, `历史折叠按钮应有条数，实际「${text}」`)
  const mark = await page.evaluate(() => window.hudTest.sync.mark())
  await more.click()
  await page.waitForFunction(() => !document.querySelector(".oc-hud-agent__more")?.textContent?.includes("更早的"))
  return { mark, count, more }
}

function callsSince(current, mark, lane) {
  return current.calls.filter((call) => call.index >= mark && (!lane || call.lane === lane))
}

async function testDefaultVisible(page) {
  await page.waitForFunction(() => {
    const value = window.hudTest.sync.stats()
    return value.calls.some((call) => call.lane === "running") && value.calls.some((call) => call.lane === "history")
  })
  const current = await releaseAndSettle(page)
  const historyIDs = current.calls.filter((call) => call.lane === "history").map((call) => call.id)

  assert.equal(await page.locator(".oc-hud-agent__row").count(), 7, "默认只渲染运行中 + 最近 5 条已完成")
  const text = await page.locator("#hud-root").innerText()
  assert.ok(text.includes("默认完成 5"), "最近第 5 条明细应可见")
  assert.ok(!text.includes("默认完成 6"), "折叠历史不应渲染")
  assert.ok(
    historyIDs.every((id) => /default-done-[1-5]$/.test(id) || id.startsWith("default-running-")),
    `默认不应为折叠历史取消息：${historyIDs.join(",")}`,
  )
  assert.ok(historyIDs.includes("default-done-1"), "最近完成的明细应取消息")

  assert.deepEqual(page.__errors, [], `页面异常：${page.__errors.join(" | ")}`)
}

async function testHistoryBounded(page) {
  await page.waitForFunction(() => window.hudTest.sync.stats().historyInFlight >= 2)
  await releaseAndSettle(page)
  const { mark, count } = await expandHistory(page)

  await page.waitForFunction(
    (mark) =>
      window.hudTest.sync.stats().calls.filter((call) => call.index >= mark && call.lane === "history").length >= 2,
    mark,
  )
  const current = await stats(page)
  const started = callsSince(current, mark, "history")

  assert.equal(started.length, 2, `展开 ${count} 条历史后只应启动 2 个同步，实际 ${started.length}`)
  assert.equal(current.maxHistoryInFlight, 2, "长历史可用两个同步名额")
  assert.equal(current.maxRunningInFlight, 3, "四个运行任务至多同时同步三个")
  assert.equal(current.maxTotalInFlight, 5, "两条通道同时饱和也不超过五个同步")
  assert.ok(started.length < count, "长历史不应一次性全部发起")
  assert.deepEqual(page.__errors, [], `页面异常：${page.__errors.join(" | ")}`)
}

async function testCollapseDropsQueue(page) {
  await page.waitForFunction(() => window.hudTest.sync.stats().historyInFlight >= 2)
  await releaseAndSettle(page)
  const { mark, more } = await expandHistory(page)
  await page.waitForFunction(
    (mark) =>
      window.hudTest.sync.stats().calls.filter((call) => call.index >= mark && call.lane === "history").length >= 2,
    mark,
  )

  await more.click()
  await page.waitForFunction(() => document.querySelector(".oc-hud-agent__more")?.textContent?.includes("更早的"))
  const before = callsSince(await stats(page), mark, "history").length
  await releaseAndSettle(page)
  const after = callsSince(await stats(page), mark, "history").length

  assert.equal(before, 2, `收起前应只有 2 个历史同步在途，实际 ${before}`)
  assert.equal(after, 2, `收起历史后不应继续发起旧队列，实际新增到 ${after}`)
  assert.deepEqual(page.__errors, [], `页面异常：${page.__errors.join(" | ")}`)
}

async function testSessionSwitchDropsQueue(page) {
  await page.waitForFunction(() => window.hudTest.sync.stats().historyInFlight >= 2)
  await releaseAndSettle(page)
  const { mark } = await expandHistory(page)
  await page.waitForFunction(
    (mark) =>
      window.hudTest.sync.stats().calls.filter((call) => call.index >= mark && call.lane === "history").length >= 2,
    mark,
  )

  await page.evaluate(() => window.hudTest.setSession("root-default"))
  await page.waitForFunction(() => document.querySelector(".oc-hud-agent__row")?.textContent?.includes("默认运行任务 A"))
  await releaseAndSettle(page)
  const current = await stats(page)

  assert.equal(
    current.calls.filter((call) => call.id.startsWith("long-") && call.index >= mark && call.lane === "history").length,
    2,
    "旧会话的排队任务必须作废",
  )
  assert.ok(
    current.calls.some((call) => call.index >= mark && call.id === "default-running-a"),
    "新会话应按自己的可见目标重新取数",
  )
  assert.ok(
    current.maxHistoryInFlight <= 2,
    `跨会话切换后历史同步仍在全窗口上限内，实际峰值 ${current.maxHistoryInFlight}`,
  )
  assert.ok(
    current.maxTotalInFlight <= 5,
    `跨会话切换后同步总数仍在全窗口上限内，实际峰值 ${current.maxTotalInFlight}`,
  )
  assert.deepEqual(page.__errors, [], `页面异常：${page.__errors.join(" | ")}`)
}

async function testRunningNotBlocked(page) {
  await page.waitForFunction(() => window.hudTest.sync.stats().historyInFlight >= 2)
  await releaseAndSettle(page)
  const { mark } = await expandHistory(page)
  await page.waitForFunction(
    (mark) =>
      window.hudTest.sync.stats().calls.filter((call) => call.index >= mark && call.lane === "history").length >= 2,
    mark,
  )
  const before = await stats(page)
  assert.equal(before.historyInFlight, 2, "历史通道应处于饱和")

  const promoteMark = await page.evaluate(() => window.hudTest.sync.mark())
  await page.evaluate(() => window.hudTest.setRunning("long-done-30"))
  await page.waitForFunction(
    (mark) =>
      window.hudTest.sync.stats().calls.some(
        (call) => call.index >= mark && call.id === "long-done-30" && call.lane === "running",
      ),
    promoteMark,
  )
  const current = await stats(page)
  assert.equal(current.historyInFlight, 2, "运行任务应独立启动，不被历史队列拖住")
  assert.ok(callsSince(current, promoteMark, "history").length === 0, "运行任务不应先排历史队列")
  assert.deepEqual(page.__errors, [], `页面异常：${page.__errors.join(" | ")}`)
}

async function testEmptySession(page) {
  const current = await stats(page)
  assert.equal(current.calls.length, 0, "无子代理不应发起消息同步")
  assert.equal(await page.locator(".oc-hud-agent__row").count(), 0)
  const hidden = await page.evaluate(() => document.getElementById("hud-root").firstElementChild?.hidden ?? true)
  assert.equal(hidden, true, "无内容时 HUD 应隐藏")
  assert.deepEqual(page.__errors, [], `页面异常：${page.__errors.join(" | ")}`)
}

async function testContextOnlyLabelsWarnings(page) {
  const context = page.locator(".oc-hud-context")
  const progress = context.getByRole("progressbar", { name: "上下文使用率" })
  await progress.waitFor({ state: "visible" })
  assert.equal(await progress.getAttribute("aria-valuetext"), "31.9%")
  assert.match(await context.innerText(), /剩余空间/)
  assert.doesNotMatch(await context.innerText(), /容量充足/)

  await page.evaluate(() => window.hudTest.setContextPct(90))
  assert.match(await context.innerText(), /接近上限/)
  await page.evaluate(() => window.hudTest.setContextPct(31.9))
  assert.doesNotMatch(await context.innerText(), /容量充足|接近上限/)
}

async function testUpdateBannerFirst(page) {
  await page.evaluate(() => window.hudTest.setUpdate("9.9.9"))
  const banner = page.locator(".oc-hud-update")
  await banner.waitFor({ state: "visible" })

  const order = await page.evaluate(() => {
    const stack = document.querySelector(".oc-hud__stack")
    const first = stack?.firstElementChild ?? null
    const context = document.querySelector(".oc-hud-card")
    const update = document.querySelector(".oc-hud-update")
    return {
      firstHasUpdate: !!first?.querySelector(".oc-hud-update"),
      updateBeforeContext:
        !!update && !!context && !!(update.compareDocumentPosition(context) & Node.DOCUMENT_POSITION_FOLLOWING),
      text: update?.innerText ?? "",
    }
  })
  assert.equal(order.firstHasUpdate, true, "更新提示应是 HUD 内容的第一个区块")
  assert.equal(order.updateBeforeContext, true, "更新提示应排在上下文卡片之前")
  assert.match(order.text, /9\.9\.9/, "更新提示应显示最新版本")

  await page.locator(".oc-hud-update__dismiss").click()
  await page.waitForFunction(() => !document.querySelector(".oc-hud-update"))
  assert.deepEqual(page.__errors, [], `页面异常：${page.__errors.join(" | ")}`)
}

async function runCase(browser, name, sessionID, fn) {
  const page = await openPage(browser, sessionID)
  try {
    await fn(page)
    console.log(`ok - ${name}`)
    return true
  } catch (error) {
    console.log(`not ok - ${name}`)
    console.log(String(error?.stack ?? error).replace(/^/gm, "    "))
    return false
  } finally {
    await page.close()
  }
}

await buildFixture()
const browser = await chromium.launch(launchOptions())
let passed = 0
let failed = 0
try {
  const cases = [
    ["默认运行任务与最近五条明细", "root-default", testDefaultVisible],
    ["长历史有界并发", "root-long", testHistoryBounded],
    ["收起历史后不发起旧队列", "root-long", testCollapseDropsQueue],
    ["切会话后不发起旧队列", "root-long", testSessionSwitchDropsQueue],
    ["新运行任务不被历史队列拖住", "root-long", testRunningNotBlocked],
    ["无子代理会话不发请求", "root-empty", testEmptySession],
    ["上下文常态不显示容量标签，接近上限仍提示", "root-context", testContextOnlyLabelsWarnings],
    ["更新提示排在 HUD 内容最前", "root-context", testUpdateBannerFirst],
  ]
  for (const [name, sessionID, fn] of cases) {
    if (await runCase(browser, name, sessionID, fn)) passed++
    else failed++
  }
} finally {
  await browser.close()
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
