import { subagentStyles } from "./subagent-styles.ts"

export const hudStyles = `
.oc-hud {
  --oc-card: var(--v2-background-bg-layer-01, light-dark(#fff, #202124));
  --oc-raised: var(--v2-background-bg-layer-02, light-dark(#f2f3f6, #2a2b30));
  --oc-track: var(--v2-background-bg-layer-03, light-dark(#dfe1e8, #3c3d45));
  --oc-border: var(--v2-border-border-muted, light-dark(#dadde5, #3e4048));
  --oc-accent: var(--v2-text-text-accent, light-dark(#2455a5, #a0bcff));
  --oc-text: var(--v2-text-text-base, light-dark(#1b1d24, #f1f2f5));
  --oc-secondary: var(--v2-text-text-muted, light-dark(#4e5260, #c1c4cf));
  --oc-muted: var(--oc-secondary);
  --oc-warning-base: var(--v2-state-fg-warning, light-dark(#80510b, #f1bd6d));
  --oc-success-base: var(--v2-state-fg-success, light-dark(#236444, #89d6aa));
  --oc-error-base: var(--v2-state-fg-danger, light-dark(#aa292d, #ffa3a5));
  /* 宿主状态色在同色浅洗背景上的小字对比度不足。 */
  --oc-warning: light-dark(color-mix(in srgb, var(--oc-warning-base) 52%, var(--oc-text)), var(--oc-warning-base));
  --oc-error: light-dark(color-mix(in srgb, var(--oc-error-base) 90%, var(--oc-text)), color-mix(in srgb, var(--oc-error-base) 76%, var(--oc-text)));
  --oc-success: light-dark(color-mix(in srgb, var(--oc-success-base) 76%, var(--oc-text)), var(--oc-success-base));
  --oc-info: var(--v2-state-fg-info, light-dark(#2455a5, #a0bcff));
  --oc-cache: light-dark(var(--v2-cyan-1000, #16636c), var(--v2-cyan-400, #7ad7e2));
  --oc-output: light-dark(var(--v2-purple-1000, #604497), var(--v2-purple-400, #cdb2f8));
  --oc-radius-sm: 8px;
  --oc-radius-card: 12px;
  box-sizing: border-box;
  container: oc-hud / inline-size;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  color: var(--oc-text);
  font-family: var(--v2-font-family-sans, system-ui, sans-serif);
  font-size: 13px;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}
.oc-hud *, .oc-hud *::before, .oc-hud *::after { box-sizing: border-box; }
.oc-hud[hidden], .oc-hud [hidden], .oc-hud-perf[hidden], .oc-hud-perf [hidden] { display: none !important; }
.oc-hud :where(button) {
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.oc-hud :where(button):focus-visible {
  outline: 2px solid var(--v2-border-border-focus, var(--oc-accent));
  outline-offset: -2px;
}
.oc-hud :where(svg[aria-hidden="true"]) {
  width: 16px;
  height: 16px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.oc-hud__stack, .oc-hud-usage { display: grid; gap: 12px; min-width: 0; }
.oc-hud__stack { padding: 12px; }
.oc-hud__section { min-width: 0; }
.oc-hud__section:empty { display: none; }
.oc-hud-spacer { flex: 1 1 0; min-width: 0; }
.oc-hud-card {
  display: grid;
  gap: 12px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--oc-border);
  border-radius: var(--oc-radius-card);
  background: var(--oc-card);
}
.oc-hud-card__title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--oc-text);
  font-size: 13px;
  font-weight: 650;
  line-height: 1.4;
}
.oc-hud-card__title svg { color: var(--oc-accent); }
.oc-hud-card__version {
  margin-inline-start: auto;
  color: var(--oc-secondary);
  font-size: 11px;
  font-weight: 400;
  white-space: nowrap;
}
.oc-hud-card__version:empty { display: none; }
.oc-hud-card__body { display: grid; gap: 12px; min-width: 0; }
.oc-hud [data-tone="accent"] { --oc-tone: var(--oc-accent); }
.oc-hud [data-tone="warning"] { --oc-tone: var(--oc-warning); }
.oc-hud [data-tone="error"] { --oc-tone: var(--oc-error); }
.oc-hud [data-tone="success"] { --oc-tone: var(--oc-success); }
.oc-hud [data-tone="muted"] { --oc-tone: var(--oc-muted); }
.oc-hud [data-tone="info"] { --oc-tone: var(--oc-info); }
.oc-hud [data-tone="output"] { --oc-tone: var(--oc-output); }
.oc-hud [data-tone="cache"] { --oc-tone: var(--oc-cache); }

.oc-hud-context { display: grid; gap: 9px; min-width: 0; }
.oc-hud-context__hero {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
  min-width: 0;
}
.oc-hud-context__headline, .oc-hud-context__available {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.oc-hud-context__available { text-align: end; margin-inline-start: auto; }
.oc-hud-context__label, .oc-hud-context__capacity, .oc-hud-metric__label, .oc-hud-metric__note {
  color: var(--oc-secondary);
  font-size: 11px;
  overflow-wrap: anywhere;
}
.oc-hud-context__pct {
  color: var(--oc-tone);
  font-size: clamp(28px, 9cqi, 45px);
  font-weight: 720;
  line-height: 1;
  letter-spacing: -.045em;
  overflow-wrap: anywhere;
}
.oc-hud-context__remaining {
  font-size: 18px;
  font-weight: 650;
  line-height: 1;
  overflow-wrap: anywhere;
}
.oc-hud-quota__trail {
  border-radius: 999px;
  padding: 2px 7px;
  color: var(--oc-tone);
  background: color-mix(in srgb, var(--oc-tone) 9%, transparent);
}
.oc-hud-bar {
  width: 100%;
  height: 5px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--oc-track);
}
.oc-hud-bar--context { height: 8px; }
.oc-hud-bar__fill {
  width: 0;
  height: 100%;
  border-radius: inherit;
  transition: width 200ms ease, background-color 160ms ease;
}
.oc-hud-metrics, .oc-hud-token-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}
.oc-hud-metric {
  display: grid;
  align-content: start;
  gap: 3px;
  min-width: 0;
  padding: 8px 10px;
  border-radius: var(--oc-radius-sm);
  background: var(--oc-raised);
}
.oc-hud-metric__value {
  font-size: 17px;
  font-weight: 650;
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.oc-hud-token .oc-hud-metric__value { color: var(--oc-tone); }
.oc-hud-token .oc-hud-metric__label {
  display: flex;
  align-items: center;
  gap: 6px;
}
.oc-hud-token .oc-hud-metric__label::before {
  content: "";
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 2px;
  background: var(--oc-tone);
}

.oc-hud-quota { display: grid; gap: 8px; min-width: 0; }
.oc-hud-quota__group-host {
  min-width: 0;
  border-radius: var(--oc-radius-sm);
  background: var(--oc-raised);
}
.oc-hud-quota__group {
  display: grid;
  gap: 5px;
  width: 100%;
  padding: 8px 10px;
  border-radius: inherit;
}
.oc-hud-quota__group:hover, .oc-hud-update :where(button):hover {
  background: color-mix(in srgb, var(--oc-text) 6%, transparent);
}
.oc-hud-quota__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.oc-hud-quota__trail, .oc-hud-quota__summary { font-size: 11px; }
.oc-hud-quota__trail { flex: none; white-space: nowrap; }
.oc-hud-quota__name { font-weight: 650; }
.oc-hud-quota__name, .oc-hud-update__message {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-hud-quota__group-host[data-current="true"] .oc-hud-quota__name { color: var(--oc-accent); }
.oc-hud-quota__arrow {
  margin-inline-start: auto;
  color: var(--oc-secondary);
  transition: transform 160ms ease;
}
.oc-hud-quota__group[aria-expanded="true"] .oc-hud-quota__arrow { transform: rotate(90deg); }
.oc-hud-quota__summary { min-width: 0; overflow-wrap: anywhere; color: var(--oc-tone); }
.oc-hud-quota__panel {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 148px), 1fr));
  gap: 11px 16px;
  padding: 3px 10px 11px;
}
.oc-hud-bar-row { display: grid; gap: 5px; align-content: start; min-width: 0; }
.oc-hud-bar__head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) fit-content(56%);
  align-items: baseline;
  gap: 8px;
}
.oc-hud-bar__label { color: var(--oc-text); font-size: 12px; }
.oc-hud-bar__value { color: var(--oc-tone); text-align: end; font-weight: 650; }
.oc-hud-bar__label, .oc-hud-bar__value, .oc-hud-bar__hint { min-width: 0; overflow-wrap: anywhere; }
.oc-hud-bar__hint {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  color: var(--oc-secondary);
  font-size: 11px;
}
.oc-hud-bar__hint svg { width: 12px; height: 12px; margin-block-start: 2px; }

.oc-hud-update {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: var(--oc-radius-sm);
  background: var(--oc-card);
}
.oc-hud-update__body, .oc-hud-update__dismiss {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 30px;
  padding: 4px 7px;
  border-radius: var(--oc-radius-sm);
}
.oc-hud-update__body { flex: 1; min-width: 0; }
.oc-hud-update__body svg { color: var(--oc-accent); }
.oc-hud-update__dismiss { color: var(--oc-secondary); }

@container oc-hud (min-width: 470px) {
  .oc-hud-token-grid { grid-template-columns: repeat(auto-fit, minmax(88px, 1fr)); }
  .oc-hud__stack, .oc-hud-usage { gap: 14px; }
  .oc-hud__stack, .oc-hud-card { padding: 16px; }
}
@container oc-hud (max-width: 275px) {
  .oc-hud__stack, .oc-hud-usage { gap: 8px; }
  .oc-hud__stack { padding: 8px; }
  .oc-hud-card { padding: 10px; gap: 9px; }
  .oc-hud-card__body { gap: 9px; }
  .oc-hud-metric { padding-inline: 7px; }
}
@container oc-hud (max-width: 180px) {
  .oc-hud-metrics, .oc-hud-token-grid { grid-template-columns: minmax(0, 1fr); }
  .oc-hud-context__available { text-align: start; margin-inline-start: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .oc-hud-bar__fill, .oc-hud-quota__arrow { transition: none; }
}

${subagentStyles}

.oc-hud-perf {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-width: 0;
  padding: 2px 0;
  color: var(--v2-text-text-base, inherit);
  font-family: var(--v2-font-family-sans, system-ui, sans-serif);
  font-size: 11px;
  line-height: 1.5;
  white-space: pre;
  font-variant-numeric: tabular-nums;
}
.oc-hud-perf__rule { flex: 0 0 14px; height: 1px; background: var(--v2-border-border-base, currentColor); }
.oc-hud-perf__rule--grow { flex: 1 1 0; min-width: 0; }
.oc-hud-perf__label, .oc-hud-perf__sep { color: var(--v2-text-text-muted, inherit); }
.oc-hud-perf--compact { gap: 2px; }
.oc-hud-perf--compact .oc-hud-perf__rule { display: none; }
`
