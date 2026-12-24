/**
 * Browser half of the task board.
 *
 * One global main panel named "task-board" reads the summary-visible
 * `taskBoard` projection of every Session in the active Workspace. It adds no
 * polling, DOM access outside React, remote endpoint, or third-party module.
 */
window.__ModuleLoader__.load({
  id: 'dsh-task-board',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const {
      useCallback,
      useEffect,
      useMemo,
      useState,
      useSyncExternalStore,
    } = React

    const PANEL_ID = 'task-board'
    const STORAGE_KEY = 'dsh-task-board.active-workspace'
    const VALID_STATUSES = new Set(['pending', 'in_progress', 'completed', 'failed'])
    const STOP_COMMAND = 'task-board-stop'
    const AGENT_LABELS = {
      standard: 'Стандартный режим',
      chat: 'Режим чата',
      ptc: 'Режим PTC',
      minimal: 'Минимальный режим',
      cordis: 'Режим автора',
    }

    const COLUMNS = [
      {
        key: 'pending',
        title: 'Ожидает выполнения',
        hint: 'Запланировано, ещё не начато',
      },
      {
        key: 'progress',
        title: 'Выполняется',
        hint: 'Задачи в работе прямо сейчас',
      },
      {
        key: 'done',
        title: 'Выполнена',
        hint: 'Готовые задачи и ошибки',
      },
    ]

    const CSS = `
.dsh-tb-root {
  min-height: 100%;
  height: 100%;
  overflow: auto;
  box-sizing: border-box;
  padding: 32px 36px 48px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.45;
  --dsh-tb-pending-accent: #b45309;
  --dsh-tb-pending-ink: #8a4300;
  --dsh-tb-pending-soft: color-mix(in srgb, #f59e0b 10%, var(--dsw-alias-bg-base));
  --dsh-tb-pending-line: color-mix(in srgb, #f59e0b 52%, var(--dsw-alias-border-l2));
  --dsh-tb-progress-accent: #0369a1;
  --dsh-tb-progress-ink: #075985;
  --dsh-tb-progress-soft: color-mix(in srgb, #38bdf8 10%, var(--dsw-alias-bg-base));
  --dsh-tb-progress-line: color-mix(in srgb, #38bdf8 52%, var(--dsw-alias-border-l2));
  --dsh-tb-done-accent: #16a34a;
  --dsh-tb-done-ink: #166534;
  --dsh-tb-done-soft: color-mix(in srgb, #22c55e 8%, var(--dsw-alias-bg-base));
  --dsh-tb-done-line: color-mix(in srgb, #22c55e 44%, var(--dsw-alias-border-l2));
}
body[data-ds-dark-theme] .dsh-tb-root {
  --dsh-tb-pending-accent: #ffc078;
  --dsh-tb-pending-ink: #ffd3a6;
  --dsh-tb-pending-soft: color-mix(in srgb, #ffb366 13%, var(--dsw-alias-bg-base));
  --dsh-tb-pending-line: color-mix(in srgb, #ffb366 46%, var(--dsw-alias-border-l2));
  --dsh-tb-progress-accent: #7dd3fc;
  --dsh-tb-progress-ink: #a9e0ff;
  --dsh-tb-progress-soft: color-mix(in srgb, #38bdf8 13%, var(--dsw-alias-bg-base));
  --dsh-tb-progress-line: color-mix(in srgb, #38bdf8 46%, var(--dsw-alias-border-l2));
  --dsh-tb-done-accent: #22c55e;
  --dsh-tb-done-ink: #22c55e;
  --dsh-tb-done-soft: color-mix(in srgb, #22c55e 10%, var(--dsw-alias-bg-base));
  --dsh-tb-done-line: color-mix(in srgb, #22c55e 42%, var(--dsw-alias-border-l2));
}
.dsh-tb-root *, .dsh-tb-root *::before, .dsh-tb-root *::after { box-sizing: border-box; }
.dsh-tb-inner { width: 100%; max-width: 1400px; margin: 0 auto; }
.dsh-tb-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 24px; }
.dsh-tb-eyebrow { margin: 0 0 6px; color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 650; letter-spacing: .09em; text-transform: uppercase; }
.dsh-tb-title { margin: 0; font-size: 26px; line-height: 1.2; font-weight: 650; letter-spacing: -.02em; }
.dsh-tb-subtitle { margin: 8px 0 0; max-width: 660px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.dsh-tb-button {
  appearance: none; flex: none; min-height: 34px; padding: 0 14px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; font-weight: 550; cursor: pointer;
}
.dsh-tb-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.dsh-tb-button:disabled { cursor: default; opacity: .55; }
.dsh-tb-root button:focus-visible, .dsh-tb-root select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-tb-workspace {
  display: flex; align-items: flex-end; justify-content: space-between; flex-wrap: wrap; gap: 16px;
  margin-bottom: 18px; padding: 16px 18px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px; background: var(--dsw-alias-bg-layer-1);
}
.dsh-tb-workspace-main { min-width: min(100%, 260px); flex: 1 1 320px; }
.dsh-tb-label { display: block; margin-bottom: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 550; }
.dsh-tb-select {
  width: min(100%, 420px); height: 36px; padding: 0 34px 0 10px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 14px; font-weight: 550; cursor: pointer;
}
.dsh-tb-path { margin: 7px 0 0; overflow: hidden; color: var(--dsw-alias-label-secondary); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.dsh-tb-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-tb-legend-item { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.dsh-tb-dot { display: inline-block; width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.dsh-tb-dot.is-pending { background: var(--dsh-tb-pending-accent); }
.dsh-tb-dot.is-running { background: var(--dsh-tb-progress-accent); }
.dsh-tb-dot.is-success { background: var(--dsh-tb-done-accent); }
.dsh-tb-dot.is-error { background: var(--dsw-alias-state-error-primary); }
.dsh-tb-summary {
  margin-bottom: 22px; padding: 16px 18px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px; background: var(--dsw-alias-bg-layer-1);
}
.dsh-tb-summary-top { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin-bottom: 9px; }
.dsh-tb-summary-title { font-size: 13px; font-weight: 600; }
.dsh-tb-summary-percent { font-size: 20px; font-weight: 650; font-variant-numeric: tabular-nums; }
.dsh-tb-summary-detail { color: var(--dsw-alias-label-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
.dsh-tb-progress { position: relative; overflow: hidden; width: 100%; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
.dsh-tb-progress-lg { height: 8px; }
.dsh-tb-progress-sm { height: 5px; }
.dsh-tb-progress-fill { height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); transition: width .25s ease; }
.dsh-tb-progress-indeterminate .dsh-tb-progress-fill {
  width: 42%; border-radius: 999px;
  background: linear-gradient(90deg, transparent 0%, var(--dsw-alias-brand-primary) 50%, transparent 100%);
  transform: translateX(-120%); animation: dsh-tb-indeterminate 1.25s ease-in-out infinite;
}
@keyframes dsh-tb-indeterminate {
  0% { transform: translateX(-120%); }
  100% { transform: translateX(340%); }
}
.dsh-tb-chips { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 12px; }
.dsh-tb-chip {
  display: inline-flex; align-items: center; gap: 6px; min-height: 25px; padding: 2px 9px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary);
  font-size: 12px; font-variant-numeric: tabular-nums;
}
.dsh-tb-chip.is-error { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-state-error-primary); }
.dsh-tb-board { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; align-items: start; }
.dsh-tb-column {
  display: flex; min-width: 0; flex-direction: column; gap: 10px; padding: 14px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-1);
}
.dsh-tb-column.is-pending { border-top-color: var(--dsh-tb-pending-line); }
.dsh-tb-column.is-progress { border-top-color: var(--dsh-tb-progress-line); }
.dsh-tb-column.is-done { border-top-color: var(--dsh-tb-done-line); }
.dsh-tb-column-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 2px 2px 1px; }
.dsh-tb-column-heading { min-width: 0; }
.dsh-tb-column-title { margin: 0; font-size: 14px; line-height: 1.3; font-weight: 650; }
.dsh-tb-column-hint { margin: 3px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsh-tb-count {
  display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 24px;
  flex: none; padding: 0 7px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums;
}
.dsh-tb-cards { display: flex; flex-direction: column; gap: 9px; min-width: 0; }
.dsh-tb-card {
  min-width: 0; padding: 13px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px; background: var(--dsw-alias-bg-base);
}
.dsh-tb-card.is-pending {
  border-color: var(--dsh-tb-pending-line);
  background: var(--dsh-tb-pending-soft);
  box-shadow: inset 3px 0 0 var(--dsh-tb-pending-accent);
}
.dsh-tb-card.is-progress {
  border-color: var(--dsh-tb-progress-line);
  background: var(--dsh-tb-progress-soft);
  box-shadow: inset 3px 0 0 var(--dsh-tb-progress-accent);
}
.dsh-tb-card.is-done:not(.is-failed) {
  border-color: var(--dsh-tb-done-line);
  background: var(--dsh-tb-done-soft);
  box-shadow: inset 3px 0 0 var(--dsh-tb-done-accent);
}
.dsh-tb-card.is-failed {
  border-color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, var(--dsw-alias-bg-base));
  box-shadow: inset 3px 0 0 var(--dsw-alias-state-error-primary);
}
.dsh-tb-card-top { display: flex; align-items: center; gap: 7px; min-width: 0; margin-bottom: 7px; }
.dsh-tb-card-state { color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; letter-spacing: .01em; }
.dsh-tb-card.is-failed .dsh-tb-card-state { color: var(--dsw-alias-state-error-primary); }
.dsh-tb-card.is-pending .dsh-tb-card-state { color: var(--dsh-tb-pending-ink); }
.dsh-tb-card.is-progress .dsh-tb-card-state { color: var(--dsh-tb-progress-ink); }
.dsh-tb-card.is-done:not(.is-failed) .dsh-tb-card-state { color: var(--dsh-tb-done-ink); }
.dsh-tb-glyph { display: inline-flex; align-items: center; justify-content: center; width: 15px; height: 15px; flex: none; color: currentColor; }
.dsh-tb-glyph.is-failed { color: var(--dsw-alias-state-error-primary); }
.dsh-tb-glyph.is-success { color: var(--dsh-tb-done-accent); }
.dsh-tb-glyph.is-pending { color: var(--dsh-tb-pending-accent); }
.dsh-tb-glyph.is-progress { color: var(--dsh-tb-progress-accent); }
.dsh-tb-glyph.is-progress.is-running svg { animation: dsh-tb-spin 1.15s linear infinite; }
@keyframes dsh-tb-spin { to { transform: rotate(360deg); } }
.dsh-tb-card-content { margin: 0; overflow-wrap: anywhere; font-size: 13px; font-weight: 550; line-height: 1.4; }
.dsh-tb-card-context {
  display: flex; min-width: 0; flex-direction: column; gap: 5px;
  margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary); font-size: 11px;
}
.dsh-tb-card.is-pending .dsh-tb-card-context { border-top-color: var(--dsh-tb-pending-line); }
.dsh-tb-card.is-progress .dsh-tb-card-context { border-top-color: var(--dsh-tb-progress-line); }
.dsh-tb-card.is-done:not(.is-failed) .dsh-tb-card-context { border-top-color: var(--dsh-tb-done-line); }
.dsh-tb-context-row { display: flex; align-items: flex-start; gap: 7px; min-width: 0; }
.dsh-tb-context-key {
  flex: none; min-width: 49px; padding-top: 1px; color: var(--dsw-alias-label-secondary);
  font-size: 10px; font-weight: 650; letter-spacing: .055em; line-height: 1.45; text-transform: uppercase;
}
.dsh-tb-session-link {
  appearance: none; display: flex; align-items: flex-start; gap: 7px; min-width: 0; max-width: 100%;
  padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.dsh-tb-session-link .dsh-tb-context-key { color: var(--dsw-alias-brand-primary); }
.dsh-tb-session-title {
  min-width: 0; color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 550;
  line-height: 1.4; overflow-wrap: anywhere;
}
.dsh-tb-session-link:hover .dsh-tb-session-title {
  color: var(--dsw-alias-brand-primary); text-decoration: underline;
}
.dsh-tb-session-id {
  min-width: 0; color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px; line-height: 1.55; overflow-wrap: anywhere;
}
.dsh-tb-agent { min-width: 0; color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
.dsh-tb-agent-id { color: var(--dsw-alias-label-secondary); font-size: 10px; font-weight: 450; }
.dsh-tb-card-actions { display: flex; justify-content: flex-end; margin-top: 10px; }
.dsh-tb-stop {
  appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 30px; padding: 0 11px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
}
.dsh-tb-stop:hover:not(:disabled) {
  border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-tb-stop:disabled { cursor: default; opacity: .58; }
.dsh-tb-stop-warning {
  margin: 7px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.4;
}
.dsh-tb-stop-mark {
  display: inline-block; width: 9px; height: 9px; border-radius: 2px;
  background: currentColor; flex: none;
}
.dsh-tb-stop-error {
  margin: 8px 0 0; padding: 7px 9px; border: 1px solid var(--dsw-alias-state-error-primary);
  border-radius: 7px; color: var(--dsw-alias-state-error-primary); font-size: 11px; line-height: 1.4;
  background: var(--dsw-alias-bg-base); overflow-wrap: anywhere;
}
.dsh-tb-task-progress { margin-top: 11px; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-tb-card.is-progress .dsh-tb-task-progress { border-top-color: var(--dsh-tb-progress-line); }
.dsh-tb-card.is-progress .dsh-tb-progress { background: color-mix(in srgb, var(--dsh-tb-progress-accent) 20%, var(--dsw-alias-bg-base)); }
.dsh-tb-card.is-progress .dsh-tb-progress-fill { background: var(--dsh-tb-progress-accent); }
.dsh-tb-card.is-progress .dsh-tb-progress-indeterminate .dsh-tb-progress-fill {
  background: linear-gradient(90deg, transparent 0%, var(--dsh-tb-progress-accent) 50%, transparent 100%);
}
.dsh-tb-card.is-progress .dsh-tb-progress-meta { color: var(--dsh-tb-progress-ink); }
.dsh-tb-progress-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px; margin-top: 6px; color: var(--dsw-alias-label-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
.dsh-tb-error-box {
  margin-top: 10px; padding: 8px 9px; border-radius: 7px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-state-error-primary); font-size: 11px; line-height: 1.4;
}
.dsh-tb-error-title { display: block; margin-bottom: 2px; font-weight: 650; }
.dsh-tb-error-message { display: block; overflow-wrap: anywhere; white-space: pre-wrap; }
.dsh-tb-empty-col {
  margin: 0; padding: 18px 10px; border: 1px dashed var(--dsw-alias-border-l1);
  border-radius: 10px; color: var(--dsw-alias-label-secondary); font-size: 12px; text-align: center;
}
.dsh-tb-state {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px;
  min-height: 250px; padding: 30px 24px; border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: 14px; background: var(--dsw-alias-bg-layer-1); text-align: center;
}
.dsh-tb-state-title { margin: 0; font-size: 15px; font-weight: 650; }
.dsh-tb-state-text { margin: 0; max-width: 520px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.dsh-tb-state.is-error { border-color: var(--dsw-alias-state-error-primary); }
.dsh-tb-state.is-error .dsh-tb-state-title { color: var(--dsw-alias-state-error-primary); }
.dsh-tb-notice {
  display: flex; align-items: flex-start; gap: 8px; margin-bottom: 14px; padding: 10px 12px;
  border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 9px;
  color: var(--dsw-alias-state-error-primary); font-size: 12px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-base));
}
.dsh-tb-notice.is-success {
  border-color: var(--dsh-tb-done-line); color: var(--dsh-tb-done-ink); background: var(--dsh-tb-done-soft);
}
.dsh-tb-sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
@media (max-width: 1100px) {
  .dsh-tb-root { padding: 24px 22px 40px; }
  .dsh-tb-board { gap: 11px; }
  .dsh-tb-column { padding: 11px; }
}
@media (max-width: 820px) {
  .dsh-tb-board { grid-template-columns: minmax(0, 1fr); }
  .dsh-tb-head { flex-wrap: wrap; }
  .dsh-tb-title { font-size: 23px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-tb-glyph.is-progress.is-running svg { animation: none; }
  .dsh-tb-progress-indeterminate .dsh-tb-progress-fill { animation: none; width: 60%; transform: none; opacity: .55; }
  .dsh-tb-progress-fill { transition: none; }
}
`

    function readStoredWorkspace() {
      try {
        return window.localStorage.getItem(STORAGE_KEY)
      } catch (_error) {
        return null
      }
    }

    function writeStoredWorkspace(id) {
      try {
        if (id) window.localStorage.setItem(STORAGE_KEY, id)
        else window.localStorage.removeItem(STORAGE_KEY)
      } catch (_error) {
        // Private browsing or a denied storage area must not break the board.
      }
    }

    /**
     * Track the Workspace of the Session shown in the main view. Navigating
     * away to the board keeps the last active Workspace. A manual choice in the
     * board's selector wins until the user opens a Session in another Workspace.
     */
    function createWorkspaceTracker(ctx) {
      let activeId = readStoredWorkspace()
      let lastMainSession = undefined
      const listeners = new Set()

      const emit = () => {
        for (const listener of [...listeners]) listener()
      }

      const setActive = (id, persist = true) => {
        if (id === activeId) return
        activeId = id
        if (persist) writeStoredWorkspace(id)
        emit()
      }

      const observe = () => {
        const workspaceState = ctx.workspaces.list.getSnapshot()
        const sessionState = ctx.sessions.list.getSnapshot()
        const mainRow = Object.values(sessionState.byId)
          .find(row => row.retainedBy && (row.retainedBy.mainView ?? 0) > 0)
        const mainId = mainRow ? mainRow.id : null
        if (mainId !== lastMainSession) {
          lastMainSession = mainId
          if (mainRow) {
            const owner = workspaceState.items.find(workspace => workspace.sessionIds.includes(mainRow.id))
            if (owner) setActive(owner.workspaceId, true)
          }
        }
        if (workspaceState.phase === 'ready'
          && (!activeId || !workspaceState.items.some(workspace => workspace.workspaceId === activeId))) {
          const fallback = workspaceState.items[0]?.workspaceId ?? null
          if (fallback !== activeId) setActive(fallback, true)
        }
      }

      return {
        getSnapshot: () => activeId,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        setActive: (id) => { setActive(id, true) },
        watch: () => {
          observe()
          const stopSessions = ctx.sessions.list.subscribe(observe)
          const stopWorkspaces = ctx.workspaces.list.subscribe(observe)
          return () => {
            stopSessions()
            stopWorkspaces()
          }
        },
      }
    }

    function isBoard(value) {
      return value !== null && typeof value === 'object' && Array.isArray(value.tasks)
    }

    function agentPresentation(preset) {
      if (typeof preset !== 'string' || preset.trim().length === 0) {
        return {
          id: null,
          label: 'не указан',
          title: 'Пресет агента не записан в этой сессии',
        }
      }
      const id = preset.trim()
      const friendly = AGENT_LABELS[id]
      if (!friendly) return { id, label: id, title: `Пресет агента: ${id}` }
      return { id, label: friendly, title: `Пресет агента: ${friendly} · ${id}` }
    }

    /**
     * Whether a Session or any live descendant in its subagent tree is running.
     * The Session summary's `running` covers its own Agent; while a subagent is
     * still working after the parent turn ended, the catalog and status map
     * carry the child's running flag instead.
     */
    function sessionTreeRunning(sessionId, sessionList, statuses, seen = new Set()) {
      if (typeof sessionId !== 'string' || seen.has(sessionId)) return false
      seen.add(sessionId)
      const summary = sessionList && sessionList.byId ? sessionList.byId[sessionId] : undefined
      const status = statuses && typeof statuses.get === 'function'
        ? statuses.get(sessionId)
        : undefined
      if (summary?.running === true || status?.running === true) return true
      const explicit = sessionList && sessionList.projectionsBySession
        ? sessionList.projectionsBySession[sessionId]
        : undefined
      const catalogs = [
        explicit && explicit.values ? explicit.values.subagentCatalog : undefined,
        summary && summary.projectionValues ? summary.projectionValues.subagentCatalog : undefined,
      ]
      for (const catalog of catalogs) {
        if (!Array.isArray(catalog)) continue
        for (const child of catalog) {
          if (child && typeof child.id === 'string'
            && sessionTreeRunning(child.id, sessionList, statuses, seen)) return true
        }
      }
      return false
    }

    function boardOf(summary, sessionList) {
      const explicit = sessionList.projectionsBySession
        ? sessionList.projectionsBySession[summary.id]
        : undefined
      const candidates = [
        summary.projectionValues ? summary.projectionValues.taskBoard : undefined,
        explicit && explicit.values ? explicit.values.taskBoard : undefined,
      ].filter(isBoard)
      if (candidates.length === 0) return null
      candidates.sort((left, right) => {
        const leftTime = Number.isFinite(left.updatedAt) ? left.updatedAt : 0
        const rightTime = Number.isFinite(right.updatedAt) ? right.updatedAt : 0
        return rightTime - leftTime
      })
      return candidates[0]
    }

    function buildBoard(workspace, sessionList, archivedIds, statuses) {
      const columns = { pending: [], progress: [], done: [] }
      const counts = { pending: 0, progress: 0, done: 0, completed: 0, failed: 0 }
      if (!workspace) {
        return { columns, counts, total: 0, finished: 0, percent: 0, sessionCount: 0 }
      }

      const byId = sessionList.byId || {}
      const orderedIds = Array.isArray(workspace.sessionIds) ? workspace.sessionIds : []
      let sessionCount = 0

      for (const sessionId of orderedIds) {
        if (archivedIds.has(sessionId)) continue
        const summary = byId[sessionId]
        if (!summary) continue
        const board = boardOf(summary, sessionList)
        if (!board || board.tasks.length === 0) continue
        const validTasks = board.tasks.filter(task => task
          && typeof task.content === 'string'
          && task.content.trim().length > 0
          && VALID_STATUSES.has(task.status))
        if (validTasks.length === 0) continue

        sessionCount += 1
        const total = validTasks.length
        const settled = validTasks.filter(task => task.status === 'completed' || task.status === 'failed').length
        const planPercent = Math.round((settled / total) * 100)
        const sessionTitle = summary.displayTitle || summary.title || sessionId
        const sessionRunning = sessionTreeRunning(sessionId, sessionList, statuses)
        const rawPreset = summary.projectionValues && summary.projectionValues.agentPreset
        const agent = agentPresentation(typeof rawPreset === 'string' ? rawPreset : undefined)

        for (const rawTask of validTasks) {
          const task = {
            key: `${sessionId}\u0000${rawTask.content}`,
            content: rawTask.content,
            status: rawTask.status,
            error: typeof rawTask.error === 'string' ? rawTask.error : undefined,
            updatedAt: Number.isFinite(rawTask.updatedAt) ? rawTask.updatedAt : 0,
            sessionId,
            sessionTitle,
            sessionAgent: agent,
            sessionRunning,
            planPercent,
            active: rawTask.status === 'in_progress' && sessionRunning,
          }
          if (task.status === 'pending') {
            columns.pending.push(task)
            counts.pending += 1
          } else if (task.status === 'in_progress') {
            columns.progress.push(task)
            counts.progress += 1
          } else {
            columns.done.push(task)
            counts.done += 1
            if (task.status === 'failed') counts.failed += 1
            else counts.completed += 1
          }
        }
      }

      columns.progress.sort((left, right) => Number(right.active) - Number(left.active))
      columns.done.sort((left, right) =>
        Number(right.status === 'failed') - Number(left.status === 'failed'))
      const total = counts.pending + counts.progress + counts.done
      const finished = counts.completed + counts.failed
      return {
        columns,
        counts,
        total,
        finished,
        percent: total > 0 ? Math.round((finished / total) * 100) : 0,
        sessionCount,
      }
    }

    function formatElapsed(milliseconds) {
      const seconds = Math.max(0, Math.floor(milliseconds / 1000))
      if (seconds < 60) return `${seconds} с`
      const minutes = Math.floor(seconds / 60)
      if (minutes < 60) return `${minutes} мин ${String(seconds % 60).padStart(2, '0')} с`
      const hours = Math.floor(minutes / 60)
      return `${hours} ч ${String(minutes % 60).padStart(2, '0')} мин`
    }

    function StatusGlyph({ status, active }) {
      if (status === 'failed') {
        return h('span', { className: 'dsh-tb-glyph is-failed', 'aria-hidden': 'true' },
          h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none' },
            h('circle', { cx: 8, cy: 8, r: 6.4, stroke: 'currentColor', strokeWidth: 1.5 }),
            h('path', { d: 'M5.7 5.7l4.6 4.6m0-4.6l-4.6 4.6', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
          ))
      }
      if (status === 'completed') {
        return h('span', { className: 'dsh-tb-glyph is-success', 'aria-hidden': 'true' },
          h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none' },
            h('circle', { cx: 8, cy: 8, r: 6.4, stroke: 'currentColor', strokeWidth: 1.5 }),
            h('path', { d: 'M5 8.2l2 2.1 4-4.4', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          ))
      }
      if (status === 'in_progress') {
        return h('span', { className: `dsh-tb-glyph is-progress${active ? ' is-running' : ''}`, 'aria-hidden': 'true' },
          h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none' },
            h('circle', { cx: 8, cy: 8, r: 5.8, stroke: 'currentColor', strokeWidth: 1.4, opacity: .28 }),
            h('path', { d: active ? 'M8 2.2a5.8 5.8 0 0 1 5.4 3.7' : 'M8 4.1a3.9 3.9 0 1 1-2.8 1.2', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
          ))
      }
      return h('span', { className: 'dsh-tb-glyph is-pending', 'aria-hidden': 'true' },
        h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none' },
          h('circle', { cx: 8, cy: 8, r: 5.8, stroke: 'currentColor', strokeWidth: 1.5 }),
        ))
    }

    function TaskCard({
      task, now, openSession, onStop, stopping, stopBlocked, stopError,
    }) {
      const failed = task.status === 'failed'
      const stateLabel = failed
        ? 'Ошибка'
        : task.status === 'completed'
          ? 'Выполнена'
          : task.status === 'in_progress'
            ? 'Выполняется'
            : 'Ожидает выполнения'
      const cardClass = `dsh-tb-card${failed ? ' is-failed' : ''}${task.status === 'completed' ? ' is-done' : ''}${task.status === 'pending' ? ' is-pending' : ''}${task.status === 'in_progress' ? ' is-progress' : ''}`
      const canStop = task.status === 'in_progress'
      const agent = task.sessionAgent || {
        id: null,
        label: 'не указан',
        title: 'Пресет агента не записан в этой сессии',
      }

      return h('article', { className: cardClass, 'data-task-status': task.status },
        h('div', { className: 'dsh-tb-card-top' },
          h(StatusGlyph, { status: task.status, active: task.active }),
          h('span', { className: 'dsh-tb-card-state' }, stateLabel),
        ),
        h('p', { className: 'dsh-tb-card-content' }, task.content),
        h('div', { className: 'dsh-tb-card-context' },
          h('button', {
            type: 'button',
            className: 'dsh-tb-session-link',
            title: `Открыть сессию «${task.sessionTitle}»`,
            onClick: () => openSession(task.sessionId),
          },
            h('span', { className: 'dsh-tb-context-key' }, 'Session'),
            h('span', { className: 'dsh-tb-session-title' }, task.sessionTitle),
          ),
          h('div', { className: 'dsh-tb-context-row' },
            h('span', { className: 'dsh-tb-context-key' }, 'ID'),
            h('code', {
              className: 'dsh-tb-session-id',
              title: `ID сессии: ${task.sessionId}`,
            }, task.sessionId),
          ),
          h('div', { className: 'dsh-tb-context-row' },
            h('span', { className: 'dsh-tb-context-key' }, 'Агент'),
            h('span', { className: 'dsh-tb-agent', title: agent.title },
              agent.label,
              agent.id && agent.label !== agent.id
                ? h('span', { className: 'dsh-tb-agent-id' }, ` (${agent.id})`)
                : null,
            ),
          ),
        ),
        task.status === 'in_progress' && h('div', { className: 'dsh-tb-task-progress' },
          task.active
            ? h('div', {
                className: 'dsh-tb-progress dsh-tb-progress-sm dsh-tb-progress-indeterminate',
                role: 'progressbar',
                'aria-label': `Прогресс выполнения задачи «${task.content}»`,
                'aria-valuetext': 'Выполняется',
              }, h('div', { className: 'dsh-tb-progress-fill' }))
            : h('div', {
                className: 'dsh-tb-progress dsh-tb-progress-sm',
                role: 'progressbar',
                'aria-label': `Прогресс выполнения задачи «${task.content}»`,
                'aria-valuemin': 0,
                'aria-valuemax': 100,
                'aria-valuenow': task.planPercent,
                'aria-valuetext': `Ожидает продолжения, план сессии выполнен на ${task.planPercent}%`,
              }, h('div', {
                className: 'dsh-tb-progress-fill',
                style: { width: `${task.planPercent}%` },
              })),
          h('div', { className: 'dsh-tb-progress-meta' },
            h('span', null, task.active
              ? `Выполняется · ${formatElapsed(now - task.updatedAt)}`
              : 'Ожидает продолжения'),
            h('span', null, `План сессии: ${task.planPercent}%`),
          ),
        ),
        failed && h('div', { className: 'dsh-tb-error-box', role: 'note' },
          h('span', { className: 'dsh-tb-error-title' }, 'Выполнено с ошибкой'),
          h('span', { className: 'dsh-tb-error-message' },
            `Причина: ${task.error || 'сессия завершила ход с ошибкой, не сообщив подробности'}`),
        ),
        canStop && h('div', { className: 'dsh-tb-card-actions' },
          h('button', {
            type: 'button',
            className: 'dsh-tb-stop',
            disabled: stopping || stopBlocked || !task.active,
            title: task.active
              ? 'Остановить выполняющуюся задачу, агента и его субагентов. Очередь сообщений будет очищена. Последующие задачи исчезнут из плана.'
              : 'Остановить можно только выполняющуюся задачу. Сейчас у сессии нет активного хода.',
            'aria-label': stopping
              ? `Останавливаем задачу «${task.content}»`
              : `Остановить задачу «${task.content}»`,
            onClick: () => onStop(task),
          },
            h('span', { className: 'dsh-tb-stop-mark', 'aria-hidden': 'true' }),
            stopping ? 'Останавливаем…' : 'Остановить задачу',
          ),
        ),
        canStop && task.active && h('p', { className: 'dsh-tb-stop-warning', role: 'note' },
          'Отменит агента и его субагентов, очистит очередь сообщений. Последующие задачи исчезнут из плана.'),
        canStop && stopError && h('p', { className: 'dsh-tb-stop-error', role: 'alert' },
          stopError),
      )
    }

    function TaskBoard({
      useSessions, useWorkspaces, useSessionStatus = () => new Map(),
      openSession, refresh, tracker, stopTask,
    }) {
      const workspaceState = useWorkspaces(snapshot => snapshot)
      const sessionState = useSessions(snapshot => snapshot)
      const sessionStatuses = useSessionStatus(snapshot => snapshot)
      const activeWorkspaceId = useSyncExternalStore(tracker.subscribe, tracker.getSnapshot, tracker.getSnapshot)
      const [busy, setBusy] = useState(false)
      const [refreshFailed, setRefreshFailed] = useState(false)
      const [now, setNow] = useState(() => Date.now())
      const [stoppingKey, setStoppingKey] = useState(null)
      const [stopError, setStopError] = useState(null)
      const [stopNotice, setStopNotice] = useState(null)

      const archivedIds = useMemo(
        () => new Set(workspaceState.archivedSessionIds || []),
        [workspaceState.archivedSessionIds],
      )
      const activeWorkspace = workspaceState.items.find(workspace => workspace.workspaceId === activeWorkspaceId) || null
      const view = useMemo(
        () => buildBoard(activeWorkspace, sessionState, archivedIds, sessionStatuses),
        [activeWorkspace, sessionState, archivedIds, sessionStatuses],
      )
      const hasActiveRunning = view.columns.progress.some(task => task.active)
      const sessionsLoading = sessionState.phase !== 'ready' && view.total === 0
      const projectionIssues = activeWorkspace
        ? activeWorkspace.sessionIds.filter(sessionId => {
            if (archivedIds.has(sessionId)) return false
            const projection = sessionState.projectionsBySession
              ? sessionState.projectionsBySession[sessionId]
              : undefined
            return projection && projection.state === 'error'
          }).length
        : 0

      useEffect(() => {
        if (!hasActiveRunning) return undefined
        setNow(Date.now())
        const timer = window.setInterval(() => setNow(Date.now()), 1000)
        return () => window.clearInterval(timer)
      }, [hasActiveRunning])

      useEffect(() => {
        setStoppingKey(null)
        setStopError(null)
        setStopNotice(null)
      }, [activeWorkspaceId])

      const onRefresh = useCallback(async () => {
        if (busy) return
        setBusy(true)
        setRefreshFailed(false)
        try {
          await refresh(activeWorkspace ? activeWorkspace.sessionIds : [])
        } catch (_error) {
          setRefreshFailed(true)
        } finally {
          setBusy(false)
        }
      }, [activeWorkspace, busy, refresh])

      const onStopTask = useCallback(async task => {
        if (stoppingKey !== null) return
        setStoppingKey(task.key)
        setStopError(null)
        setStopNotice(null)
        try {
          await stopTask(task.sessionId, task.content)
          setStopNotice(`Задача «${task.content}» остановлена. Причина: прекращена пользователем.`)
        } catch (error) {
          const message = error && typeof error.message === 'string' && error.message.trim().length > 0
            ? error.message.trim()
            : 'попробуйте ещё раз.'
          setStopError({
            key: task.key,
            message: `Не удалось остановить задачу: ${message}`,
          })
        } finally {
          setStoppingKey(null)
        }
      }, [stopTask, stoppingKey])

      const loading = workspaceState.phase !== 'ready' && workspaceState.items.length === 0 && workspaceState.state !== 'error'
      const workspaceError = workspaceState.state === 'error'

      return h('main', { className: 'dsh-tb-root', 'aria-label': 'Доска задач Workspace' },
        h('style', null, CSS),
        h('div', { className: 'dsh-tb-inner' },
          h('header', { className: 'dsh-tb-head' },
            h('div', null,
              h('p', { className: 'dsh-tb-eyebrow' }, 'Workspace'),
              h('h1', { className: 'dsh-tb-title' }, 'Доска задач'),
              h('p', { className: 'dsh-tb-subtitle' },
                'Планы агентов из todo_write в активной Workspace. Ход выполнения, готовые задачи и ошибки — на одной доске.'),
            ),
            h('button', {
              type: 'button',
              className: 'dsh-tb-button',
              disabled: busy,
              onClick: onRefresh,
            }, busy ? 'Обновляем…' : 'Обновить'),
          ),
          refreshFailed && h('div', { className: 'dsh-tb-notice', role: 'alert' },
            'Не удалось обновить данные. Показаны последние известные значения — попробуйте ещё раз.'),
          stopNotice && h('div', { className: 'dsh-tb-notice is-success', role: 'status' },
            stopNotice),
          projectionIssues > 0 && h('div', { className: 'dsh-tb-notice', role: 'status' },
            `Не удалось прочитать задачи ${projectionIssues} сессий. Нажмите «Обновить», чтобы повторить.`),
          loading
            ? h('div', { className: 'dsh-tb-state', role: 'status' },
                h('p', { className: 'dsh-tb-state-title' }, 'Загружаем Workspace…'),
                h('p', { className: 'dsh-tb-state-text' }, 'Доска получит список Workspace и их сессий.'),
              )
            : workspaceError
              ? h('div', { className: 'dsh-tb-state is-error', role: 'alert' },
                  h('p', { className: 'dsh-tb-state-title' }, 'Не удалось загрузить список Workspace'),
                  h('p', { className: 'dsh-tb-state-text' },
                    (workspaceState.error && workspaceState.error.message)
                      ? `${workspaceState.error.message}. Перезагрузите страницу, чтобы повторить подключение к списку Workspace.`
                      : 'Перезагрузите страницу, чтобы повторить подключение к списку Workspace.'),
                )
              : workspaceState.items.length === 0
                ? h('div', { className: 'dsh-tb-state' },
                    h('p', { className: 'dsh-tb-state-title' }, 'Нет активной Workspace'),
                    h('p', { className: 'dsh-tb-state-text' },
                      'Добавьте Workspace в боковой панели и начните сессию. После этого задачи из её плана появятся на доске.'),
                  )
                : [
                    h('section', { className: 'dsh-tb-workspace', 'aria-label': 'Выбор Workspace', key: 'workspace' },
                      h('div', { className: 'dsh-tb-workspace-main' },
                        h('label', { className: 'dsh-tb-label', htmlFor: 'dsh-tb-workspace-select' }, 'Активная Workspace'),
                        h('select', {
                          id: 'dsh-tb-workspace-select',
                          className: 'dsh-tb-select',
                          value: activeWorkspace ? activeWorkspace.workspaceId : '',
                          onChange: event => tracker.setActive(event.target.value),
                        }, workspaceState.items.map(workspace =>
                          h('option', { key: workspace.workspaceId, value: workspace.workspaceId },
                            workspace.title || workspace.path || workspace.workspaceId))),
                        activeWorkspace && h('p', { className: 'dsh-tb-path', title: activeWorkspace.path }, activeWorkspace.path),
                      ),
                      h('div', { className: 'dsh-tb-legend', 'aria-label': 'Обозначения' },
                        h('span', { className: 'dsh-tb-legend-item' }, h('span', { className: 'dsh-tb-dot is-pending' }), 'Ожидает'),
                        h('span', { className: 'dsh-tb-legend-item' }, h('span', { className: 'dsh-tb-dot is-running' }), 'Выполняется'),
                        h('span', { className: 'dsh-tb-legend-item' }, h('span', { className: 'dsh-tb-dot is-success' }), 'Готово'),
                        h('span', { className: 'dsh-tb-legend-item' }, h('span', { className: 'dsh-tb-dot is-error' }), 'Ошибка'),
                      ),
                    ),
                    activeWorkspace && view.total === 0
                      ? sessionsLoading
                        ? h('div', { className: 'dsh-tb-state', key: 'sessions-loading', role: 'status' },
                            h('p', { className: 'dsh-tb-state-title' }, 'Загружаем сессии Workspace…'),
                            h('p', { className: 'dsh-tb-state-text' },
                              'Проверяем планы задач в сессиях этой Workspace.'),
                          )
                        : h('div', { className: 'dsh-tb-state', key: 'empty', role: 'status' },
                            h('p', { className: 'dsh-tb-state-title' }, 'В этой Workspace пока нет задач'),
                            h('p', { className: 'dsh-tb-state-text' },
                              'Задачи появляются здесь, когда агент составляет план через todo_write в любой неархивной сессии этой Workspace.'),
                          )
                      : activeWorkspace && h(React.Fragment, { key: 'board' },
                          h('section', { className: 'dsh-tb-summary', 'aria-label': 'Прогресс Workspace' },
                            h('div', { className: 'dsh-tb-summary-top' },
                              h('span', { className: 'dsh-tb-summary-title' }, 'Прогресс Workspace'),
                              h('span', { className: 'dsh-tb-summary-percent' }, `${view.percent}%`),
                            ),
                            h('div', {
                              className: 'dsh-tb-progress dsh-tb-progress-lg',
                              role: 'progressbar',
                              'aria-label': 'Прогресс Workspace',
                              'aria-valuemin': 0,
                              'aria-valuemax': 100,
                              'aria-valuenow': view.percent,
                              'aria-valuetext': `${view.percent}%: ${view.finished} из ${view.total} задач завершено`,
                            }, h('div', {
                              className: 'dsh-tb-progress-fill',
                              style: { width: `${view.percent}%` },
                            })),
                            h('div', { className: 'dsh-tb-summary-detail' },
                              `Завершено ${view.finished} из ${view.total} задач · сессий с планом: ${view.sessionCount}`),
                            h('div', { className: 'dsh-tb-chips' },
                              h('span', { className: 'dsh-tb-chip' }, h('span', { className: 'dsh-tb-dot is-pending' }), `Ожидают: ${view.counts.pending}`),
                              h('span', { className: 'dsh-tb-chip' }, h('span', { className: 'dsh-tb-dot is-running' }), `Выполняются: ${view.counts.progress}`),
                              h('span', { className: 'dsh-tb-chip' }, h('span', { className: 'dsh-tb-dot is-success' }), `Готово: ${view.counts.completed}`),
                              h('span', { className: 'dsh-tb-chip is-error' }, h('span', { className: 'dsh-tb-dot is-error' }), `Ошибки: ${view.counts.failed}`),
                            ),
                          ),
                          h('div', { className: 'dsh-tb-board' }, COLUMNS.map(column => {
                            const tasks = view.columns[column.key]
                            const headingId = `dsh-tb-column-${column.key}`
                            return h('section', {
                              key: column.key,
                              className: `dsh-tb-column${column.key === 'done' ? ' is-done' : ''}${column.key === 'progress' ? ' is-progress' : ''}${column.key === 'pending' ? ' is-pending' : ''}`,
                              'aria-labelledby': headingId,
                            },
                              h('header', { className: 'dsh-tb-column-head' },
                                h('div', { className: 'dsh-tb-column-heading' },
                                  h('h2', { id: headingId, className: 'dsh-tb-column-title' }, column.title),
                                  h('p', { className: 'dsh-tb-column-hint' }, column.hint),
                                ),
                                h('span', { className: 'dsh-tb-count', 'aria-label': `Задач: ${tasks.length}` }, tasks.length),
                              ),
                              h('div', { className: 'dsh-tb-cards' },
                                tasks.length === 0
                                  ? h('p', { className: 'dsh-tb-empty-col' }, 'Пока пусто')
                                  : tasks.map(task => h(TaskCard, {
                                      key: task.key,
                                      task,
                                      now,
                                      openSession,
                                      onStop: onStopTask,
                                      stopping: stoppingKey === task.key,
                                      stopBlocked: stoppingKey !== null && stoppingKey !== task.key,
                                      stopError: stopError && stopError.key === task.key
                                        ? stopError.message
                                        : null,
                                    })),
                              ),
                            )
                          })),
                        ),
                  ],
        ),
      )
    }

    function BoardIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 20 20',
        fill: 'none',
        'aria-hidden': 'true',
        style: { display: 'block', pointerEvents: 'none' },
      },
        h('rect', { x: 2.5, y: 3, width: 15, height: 14, rx: 3, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', {
          d: 'M7.2 3.4v13.2M12.8 3.4v13.2',
          stroke: 'currentColor',
          strokeWidth: 1.1,
          opacity: .55,
        }),
        h('path', {
          d: 'M4.2 6.5h1.7M9.15 6.5h1.7M14.1 6.5h1.7M4.2 9h1.3M9.15 9h1.7M14.1 9h1.3',
          stroke: 'currentColor',
          strokeWidth: 1.35,
          strokeLinecap: 'round',
        }),
      )
    }

    function apply(ctx) {
      const tracker = createWorkspaceTracker(ctx)
      ctx.effect(() => tracker.watch(), 'task-board: active workspace tracker')

      const openSession = (sessionId) => {
        ctx.uiWorkspace.openSession(sessionId)
      }
      const refresh = async (sessionIds) => {
        await ctx.sessions.refresh()
        const results = await Promise.allSettled(
          (sessionIds || []).map(sessionId => ctx.sessions.refreshProjections(sessionId)),
        )
        if (results.some(result => result.status === 'rejected')) {
          throw new Error('Не удалось обновить проекции задач')
        }
      }
      const stopTask = async (sessionId, content) => {
        const commands = ctx.remote && ctx.remote.commands
        if (!commands || typeof commands.execute !== 'function') {
          throw new Error('команда остановки недоступна в этой сборке DSH.')
        }
        const result = await commands.execute(
          sessionId,
          `/${STOP_COMMAND} ${content}`,
          [],
        )
        if (!result.ok) {
          throw new Error(result.error.message || result.error.code || 'ошибка команды')
        }
        if (result.value === undefined) {
          throw new Error('команда остановки недоступна в этой сессии.')
        }
        if (result.value.result.kind === 'error') {
          throw new Error(result.value.result.text || 'команда отклонила остановку задачи.')
        }
        return result.value.result
      }

      ctx.effect(
        () => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 18,
          label: 'Доска задач',
        }, BoardIcon)),
        'task-board: sidebar entry',
      )

      ctx.effect(
        () => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          inject: () => ({ openSession, refresh, tracker, stopTask }),
        }, TaskBoard)),
        'task-board: main panel',
      )
    }

    return {
      inject: ['slots', 'uiWorkspace', 'sessions', 'workspaces', 'remote', 'remote.commands', 'uiSession.sessionStatus'],
      apply,
    }
  },
})
