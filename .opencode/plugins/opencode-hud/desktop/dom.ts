// ─── 桌面 DOM 原语：元素创建、响应式文本/属性绑定、卡片外壳 ───
// 本目录的组件不用 JSX 编译，全部是「手写 DOM + Solid 信号」；
// document 只在函数体里访问（桌面入口与主进程同 CJS 求值，模块顶层不能碰 DOM）。
import {
  createComponent,
  createEffect,
  For,
  Index,
  Show,
  type Accessor,
  type JSX,
} from "solid-js"
import { insert } from "solid-js/web"
import { VERSION } from "../update/version.ts"

type Read<T> = () => T

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  return node
}

export function div(className?: string): HTMLDivElement {
  return h("div", className)
}

export function span(className?: string, value?: string): HTMLSpanElement {
  const node = h("span", className)
  if (value !== undefined) node.textContent = value
  return node
}

// 原生 button：键盘（Enter / Space）与焦点序由浏览器负责，展开态用 aria-expanded 暴露
export function button(className?: string, label?: string): HTMLButtonElement {
  const node = h("button", className)
  node.type = "button"
  if (label !== undefined) node.textContent = label
  return node
}

export function spacer(className = "oc-hud-spacer"): HTMLSpanElement {
  return span(className)
}

export function append(
  parent: Node,
  ...children: Array<Node | string | null | undefined | false>
): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue
    parent.appendChild(typeof child === "string" ? document.createTextNode(child) : child)
  }
}

export function bindText(node: { textContent: string | null }, read: Read<string>): void {
  createEffect(() => {
    node.textContent = read()
  })
}

export function bindAttr(node: Element, name: string, read: Read<string | number | boolean | null | undefined>): void {
  createEffect(() => {
    const value = read()
    if (value === null || value === undefined) node.removeAttribute(name)
    else node.setAttribute(name, String(value))
  })
}

export function bindHidden(node: HTMLElement, read: Read<boolean>): void {
  createEffect(() => {
    node.hidden = read()
  })
}

export function bindClass(node: Element, name: string, read: Read<boolean>): void {
  createEffect(() => {
    node.classList.toggle(name, read())
  })
}

export function bindStyle(node: HTMLElement, property: string, read: Read<string | number | null | undefined>): void {
  createEffect(() => {
    const value = read()
    if (value === null || value === undefined) node.style.removeProperty(property)
    else node.style.setProperty(property, String(value))
  })
}

/** 把 Solid 的组件/控制流（返回节点或访问器）插入一个空容器。 */
export function mount(parent: HTMLElement, value: unknown): void {
  insert(parent, value as JSX.Element)
}

/** `<Show>` 的门控：children 用 1 参数签名，Solid 才会把它当回调而不是静态值。 */
export function show(
  parent: HTMLElement,
  when: Read<unknown>,
  children: () => Node,
  fallback?: () => Node,
): void {
  mount(
    parent,
    createComponent(Show, {
      get when() {
        return when() as boolean
      },
      keyed: true,
      get fallback() {
        return fallback ? fallback() : null
      },
      children: (_value: unknown) => children() as JSX.Element,
    }),
  )
}

/** 按位置复用节点的列表（子代理、额度组）；值变化只更新访问器内容。 */
export function index<T>(
  parent: HTMLElement,
  each: Read<readonly T[]>,
  children: (item: Accessor<T>, position: number) => Node,
): void {
  mount(
    parent,
    createComponent(Index, {
      get each() {
        return each() as readonly T[]
      },
      children: (item: Accessor<T>, position: number) => children(item, position) as JSX.Element,
    }),
  )
}

/** 按引用比较的列表（额度条目、令牌明细）；数据刷新时整体替换。 */
export function forEach<T>(
  parent: HTMLElement,
  each: Read<readonly T[]>,
  children: (item: T, position: Accessor<number>) => Node,
): void {
  mount(
    parent,
    createComponent(For, {
      get each() {
        return each() as readonly T[]
      },
      children: (item: T, position: Accessor<number>) => children(item, position) as JSX.Element,
    }),
  )
}

const iconPaths = {
  context: "M3 13a9 9 0 1 1 18 0v4H3z M12 13l4-4",
  tokens: "m12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5",
  quota: "M4 5h16v14H4z M8 15v-3 M12 15V9 M16 15v-5",
  agents: "M8 7a3 3 0 1 0 0-.01 M4 20v-3a4 4 0 0 1 4-4h3a4 4 0 0 1 4 4v3 M16 4a3 3 0 0 1 0 6 M17 13a4 4 0 0 1 3 4v3",
  chevron: "m9 5 7 7-7 7",
  close: "m6 6 12 12 M18 6 6 18",
  refresh: "M20 7v5h-5 M4 17v-5h5 M5 8a8 8 0 0 1 13-2l2 3 M4 15l2 3a8 8 0 0 0 13-2",
  activity: "M3 12h4l3-6 4 12 3-6h4",
  check: "m5 12 4 4L19 6",
  error: "M12 5v8 M12 18h.01",
  minus: "M6 12h12",
} as const

export function icon(name: keyof typeof iconPaths, className = "oc-hud-icon"): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  const path = document.createElementNS(svg.namespaceURI, "path")
  svg.setAttribute("class", className)
  svg.setAttribute("viewBox", "0 0 24 24")
  svg.setAttribute("aria-hidden", "true")
  svg.setAttribute("focusable", "false")
  path.setAttribute("d", iconPaths[name])
  svg.append(path)
  return svg
}

export function card(title: string, name?: keyof typeof iconPaths, showVersion?: Read<boolean>): { root: HTMLElement; body: HTMLElement } {
  const root = h("section", "oc-hud-card")
  const heading = h("h2", "oc-hud-card__title")
  append(heading, name && icon(name), span(undefined, title))
  if (showVersion) {
    const version = span("oc-hud-card__version")
    bindText(version, () => showVersion() ? `v${VERSION}` : "")
    heading.append(version)
  }
  const body = div("oc-hud-card__body")
  root.append(heading, body)
  return { root, body }
}

/**
 * 进度条：pct 未定义时整条隐藏（与 TUI 的 Show 门控一致，不留空槽）。
 * 填充宽度与颜色都走 effect，秒级刷新只改样式，不重建节点。
 */
export function progress(
  pct: Read<number | undefined>,
  color: Read<string>,
  className = "oc-hud-bar",
  label: Read<string> = () => "已用比例",
): HTMLElement {
  const track = div(className)
  track.setAttribute("role", "progressbar")
  track.setAttribute("aria-valuemin", "0")
  track.setAttribute("aria-valuemax", "100")
  bindAttr(track, "aria-label", label)
  const fill = div("oc-hud-bar__fill")
  track.append(fill)

  const clamped = (value: number | undefined) =>
    value === undefined ? 0 : Math.max(0, Math.min(100, value))

  createEffect(() => {
    const value = pct()
    track.hidden = value === undefined
    if (value === undefined) return
    track.setAttribute("aria-valuenow", String(clamped(value)))
    track.setAttribute("aria-valuetext", `${value}%`)
    fill.style.width = `${clamped(value)}%`
    fill.style.background = color()
  })
  return track
}
