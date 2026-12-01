export const subagentStyles = `
/* 卡片头：状态计数 + 收起 + 合计 */
.oc-hud-agents__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  min-width: 0;
}
.oc-hud-agents__counts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.oc-hud-agents__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
  margin-inline-start: auto;
}
.oc-hud-agents__count {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: var(--oc-raised);
  font-size: 11px;
  line-height: 1.45;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.oc-hud-agents__count[data-state="running"] {
  color: var(--oc-success);
  background: color-mix(in srgb, var(--oc-success) 13%, var(--oc-raised));
  border-color: color-mix(in srgb, var(--oc-success) 26%, transparent);
}
.oc-hud-agents__count[data-state="stopped"] {
  color: var(--oc-warning);
  background: color-mix(in srgb, var(--oc-warning) 13%, var(--oc-raised));
  border-color: color-mix(in srgb, var(--oc-warning) 26%, transparent);
}
.oc-hud-agents__count[data-state="failed"] {
  color: var(--oc-error);
  background: color-mix(in srgb, var(--oc-error) 14%, var(--oc-raised));
  border-color: color-mix(in srgb, var(--oc-error) 28%, transparent);
}
.oc-hud-agents__dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.oc-hud-agents__count-label {
  color: var(--oc-muted);
}
.oc-hud-agents__count-value {
  min-width: 2ch;
  text-align: right;
  font-weight: 600;
}
.oc-hud .oc-hud-agents__collapse {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: 0 0 auto;
  padding: 1px 7px 1px 6px;
  border: 1px solid var(--oc-border);
  border-radius: 999px;
  color: var(--oc-secondary);
  font-size: 11px;
  line-height: 1.45;
  white-space: nowrap;
}
.oc-hud .oc-hud-agents__collapse:hover {
  color: var(--oc-text);
  border-color: var(--oc-accent);
}
.oc-hud svg.oc-hud-agents__collapse-icon {
  flex: 0 0 auto;
  width: 10px;
  height: 10px;
}
.oc-hud-agents__total {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  flex: 0 0 auto;
  color: var(--oc-muted);
  font-size: 11px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.oc-hud-agents__total-value {
  color: var(--oc-secondary);
  font-weight: 600;
}

/* 列表与行容器 */
.oc-hud-agent__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.oc-hud-agent__row {
  --oc-agent-tone: var(--oc-warning);
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 8px 6px 10px;
  border-inline-start: 2px solid var(--oc-agent-tone);
  border-radius: var(--oc-radius-sm, 6px);
  background: var(--oc-raised);
}
.oc-hud-agent__row[data-state="running"] {
  --oc-agent-tone: var(--oc-success);
}
.oc-hud-agent__row[data-state="failed"] {
  --oc-agent-tone: var(--oc-error);
}
.oc-hud .oc-hud-agent__toggle {
  display: grid;
  gap: 3px;
  width: 100%;
  min-width: 0;
  border-radius: 3px;
}
.oc-hud-agent__toggle:hover .oc-hud-agent__state {
  text-decoration: underline;
  text-underline-offset: 2px;
}
.oc-hud-agent__title {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: baseline;
  gap: 6px;
  width: 100%;
  min-width: 0;
  color: var(--oc-text);
  font-weight: 600;
  line-height: 1.45;
}
.oc-hud-agent__state-dot {
  align-self: start;
  width: 7px;
  height: 7px;
  margin-block-start: calc((1lh - 7px) / 2);
  border-radius: 50%;
  background: var(--oc-agent-tone);
}
.oc-hud-agent__row[data-state="running"] .oc-hud-agent__state-dot {
  animation: oc-hud-agent-live 1.6s ease-out infinite;
}
@keyframes oc-hud-agent-live {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--oc-success) 45%, transparent); }
  70% { box-shadow: 0 0 0 5px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}
.oc-hud-agent__heading {
  min-width: 0;
  overflow: hidden;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
.oc-hud-agent__toggle[aria-expanded="true"] .oc-hud-agent__heading {
  display: block;
}
.oc-hud-agent__state {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--oc-agent-tone);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.oc-hud-agent__details {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.oc-hud svg.oc-hud-agent__chevron {
  flex: 0 0 auto;
  width: 12px;
  height: 12px;
  transition: transform 140ms ease;
}
.oc-hud-agent__toggle[aria-expanded="true"] .oc-hud-agent__chevron,
.oc-hud-agent__more[aria-expanded="true"] .oc-hud-agent__chevron {
  transform: rotate(90deg);
}

/* agent · 供应商 / 模型 · 强度 */
.oc-hud-agent__meta {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
  color: var(--oc-muted);
  font-size: 11px;
  line-height: 1.4;
}
.oc-hud-agent__meta-main,
.oc-hud-agent__meta-sub {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-hud-agent__meta-main {
  color: var(--oc-secondary);
}
.oc-hud-agent__meta-sep {
  flex: 0 0 auto;
  color: var(--oc-border);
}

.oc-hud-agent__stats,
.oc-hud-agent__perf {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  min-width: 0;
  font-size: 11px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}
.oc-hud-agent__perf {
  gap: 2px 6px;
}
.oc-hud-agent__stat,
.oc-hud-agent__rate {
  display: inline-flex;
  align-items: baseline;
  min-width: 0;
}
.oc-hud-agent__stat { gap: 4px; }
.oc-hud-agent__rate { gap: 6px; }
.oc-hud-agent__stat-label,
.oc-hud-agent__perf-sep {
  flex: none;
  color: var(--oc-muted);
}
.oc-hud-agent__stat-value {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--oc-text);
  font-weight: 550;
}
.oc-hud-agent__stat-value--cache {
  color: var(--oc-cache);
}

/* 历史段折叠与「更多」 */
.oc-hud-agent__tail {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.oc-hud .oc-hud-agent__more {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: flex-start;
  padding: 2px 5px;
  border-radius: var(--oc-radius-sm, 4px);
  color: var(--oc-muted);
  font-size: 11px;
  line-height: 1.45;
}
.oc-hud .oc-hud-agent__more:hover {
  color: var(--oc-text);
  background: var(--oc-raised);
}
@container oc-hud (max-width: 260px) {
  .oc-hud-agents__count {
    gap: 3px;
    padding: 1px 5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .oc-hud-agent__row[data-state="running"] .oc-hud-agent__state-dot {
    animation: none;
  }
  .oc-hud-agent__chevron {
    transition: none;
  }
}
`
