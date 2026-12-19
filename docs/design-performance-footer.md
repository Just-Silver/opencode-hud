<!-- 职责：定义会话与子代理共用的首字延迟和生成速度口径，以及 TUI 性能行布局；不写：桌面挂载机制、子代理布局、额度与发布。 -->

# 性能指标：TTFT 与生成速度

TUI 输入框正上方独占一行，使用 `session.composer.top` 槽位；Rune 桌面显示在输入框上方 `ComposerPill`，子代理会话回退到 `session.header`，见 [桌面入口](desktop-hud.md)。两端都调用 `model/perf.ts` 的 `latestPerf`：TUI 由 `useSessionPerformance` 读取宿主内存中的 `session.message.list(sessionID)`，Rune 桌面经 `Server.Resource` 读取会话消息；子代理由 `useSubagents`（TUI）/ 可见行消息资源（桌面）读取，口径一致。

## 精确值口径

每条 `assistant` 消息对应一个生成步。只对已结束、无错误、`output + reasoning > 0` 且首个内容时刻有效的步取样：

```text
firstStart = text / reasoning / tool 中最早可用的 time.created
toolMs     = [firstStart, time.completed] 内已结束工具执行区间的并集长度
genMs      = time.completed − firstStart − toolMs
TTFT       = firstStart − time.created
TPS        = (tokens.output + tokens.reasoning) × 1000 / genMs
```

工具开始时刻取 `time.ran ?? time.created`；并行工具的重叠时间只扣一次。首个内容的 `time.created` 缺失时不能猜测；当前宿主的正文片段不带时间，故仅有正文且无其他有效片段的步没有样本。

速度的两道守卫都必须通过：

- `time.streamed − firstStart ≥ 200ms`：最后一批 token 与首个内容之间须有可观测的流式跨度。没有 `time.streamed` 时不显示该步速度。
- `genMs ≥ 300ms`：扣除首字等待与工具执行后，须有足够的生成时间。合格样本不设速度上限。

首字与速度分别向前回溯各自最近的有效样本，可以出自不同步。宿主结束一个 assistant 步后更新 `time.completed` 与 tokens，响应式投影随之更新；生成中的未完成步不替代旧样本。不额外订阅流式事件、不设性能计时器、不填估算值。消息窗口由宿主分页，HUD 不为性能主动向前拉取历史。

## TUI 性能行

`── TTFT 0.42s · 48.2 tok/s ────` 左对齐：左段固定 2 列，右段填满剩余宽度，两段分隔线由边框绘制而不是测宽拼字符。相比动态拼接的宿主状态行，独占槽位不会因路径、提示或排队消息改变读数的水平位置。

只有一个指标有效时只显示该指标；没有会话或没有有效样本时不占行。不提供点击操作。格式化由 `shared/format.ts` 统一实现。
