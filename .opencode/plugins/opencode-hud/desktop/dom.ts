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

export function card(title: string): { root: HTMLElement; body: HTMLElement } {
  const root = h("section", "oc-hud-card")
  const heading = h("h2", "oc-hud-card__title")
  heading.textContent = title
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
): HTMLElement {
  const track = div(className)
  track.setAttribute("role", "progressbar")
  track.setAttribute("aria-valuemin", "0")
  track.setAttribute("aria-valuemax", "100")
  const fill = div("oc-hud-bar__fill")
  track.append(fill)

  const clamped = (value: number | undefined) =>
    value === undefined ? 0 : Math.max(0, Math.min(100, value))

  createEffect(() => {
    const value = pct()
    track.hidden = value === undefined
    if (value === undefined) return
    track.setAttribute("aria-valuenow", String(clamped(value)))
    fill.style.width = `${clamped(value)}%`
    fill.style.background = color()
  })
  return track
}
