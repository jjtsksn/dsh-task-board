import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const css = source.split('    const CSS = `')[1].split('\n`')[0]

function hueOf(hex) {
  const [red, green, blue] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const delta = max - min
  if (delta === 0) return 0
  const hue = max === red
    ? ((green - blue) / delta) % 6
    : max === green
      ? (blue - red) / delta + 2
      : (red - green) / delta + 4
  return (hue * 60 + 360) % 360
}

function loadClient() {
  let definition
  const React = {
    createElement: () => null,
    Fragment: Symbol.for('react.fragment'),
    useCallback: callback => callback,
    useEffect: () => {},
    useMemo: factory => factory(),
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }
  const window = {
    __ModuleLoader__: {
      load(value) { definition = value },
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    setInterval: () => 0,
    clearInterval: () => {},
  }
  const marker = "    return {\n      inject: ['slots', 'locale', 'uiWorkspace', 'sessions', 'workspaces', 'remote', 'remote.commands', 'uiSession.sessionStatus'],"
  assert.ok(source.includes(marker), 'client export marker')
  const instrumented = source.replace(
    marker,
    `    window.__TB_TEST_INTERNALS__ = {
      buildBoard, buildActivity, buildSessionBoard, activityOf, activityStateOf, activityItemsOf,
      sessionTasksOf, subagentTree, buildSubagentActivity,
      sessionTreeRunning, agentPresentation, formatElapsed, reasonText,
      stopErrorMessage, TaskBoard, TaskCard, SessionCard, StatusGlyph,
      localeDictionaries: LOCALE_DICTIONARIES, localeNamespace: LOCALE_NAMESPACE,
    }\n${marker}`,
  )
  vm.runInNewContext(instrumented, { window, console })
  assert.equal(definition.id, 'dsh-task-board')
  const plugin = definition.factory(name => {
    assert.equal(name, 'react')
    return React
  })
  plugin.__internals = window.__TB_TEST_INTERNALS__
  return plugin
}

function interpolate(template, params) {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    name in params ? String(params[name]) : match)
}

function createLocale(initial = 'ru') {
  let active = initial
  let revision = 0
  const listeners = new Set()
  const dictionaries = new Map()
  const snapshot = () => ({ active, locales: [], revision })
  return {
    dictionaries,
    getSnapshot: snapshot,
    getLocale: snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setLocale(id) {
      active = id
      revision += 1
      for (const listener of [...listeners]) listener()
    },
    register(ns, dicts) {
      dictionaries.set(ns, dicts)
      revision += 1
      return () => {
        if (dictionaries.get(ns) === dicts) dictionaries.delete(ns)
      }
    },
    bind(ns) {
      return (key, params) => {
        const dict = dictionaries.get(ns)
        const template = dict?.[active]?.[key] ?? dict?.en?.[key] ?? key
        return interpolate(template, params)
      }
    },
  }
}

function translatorFor(plugin, lang) {
  const dicts = plugin.__internals.localeDictionaries
  return (key, params) => interpolate(dicts[lang]?.[key] ?? dicts.en[key] ?? key, params)
}

test('browser module registers the sidebar entry and main panel', () => {
  const plugin = loadClient()
  assert.deepEqual(
    Array.from(plugin.inject),
    ['slots', 'locale', 'uiWorkspace', 'sessions', 'workspaces', 'remote', 'remote.commands', 'uiSession.sessionStatus'],
  )

  const registrations = []
  const disposers = []
  const cleanups = []
  const openedSessions = []
  const sessionState = { byId: {}, projectionsBySession: {} }
  const workspaceState = {
    items: [],
    archivedSessionIds: [],
    state: 'ready',
    phase: 'ready',
    error: null,
  }
  const ctx = {
    locale: createLocale('ru'),
    effect(callback) {
      const cleanup = callback()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
    slots: {
      inject(owner, callback) {
        assert.ok(owner === 'sidebar.panellist' || owner === 'main')
        return callback()
      },
      register(options, component) {
        registrations.push({ options, component })
        const dispose = () => {}
        disposers.push(dispose)
        return dispose
      },
    },
    uiWorkspace: { openSession(sessionId) { openedSessions.push(sessionId) } },
    sessions: {
      list: { getSnapshot: () => sessionState, subscribe: () => () => {} },
      refresh: async () => {},
      refreshProjections: async () => {},
    },
    workspaces: {
      list: { getSnapshot: () => workspaceState, subscribe: () => () => {} },
    },
    remote: {
      commands: {
        execute: async () => ({
          ok: true,
          value: { commandId: 'cmd-test', result: { kind: 'success', text: 'ok' } },
        }),
      },
    },
  }

  plugin.apply(ctx)
  assert.equal(registrations.length, 2)
  const sidebar = registrations.find(entry => entry.options.name === 'sidebar.panellist')
  assert.equal(sidebar.options.id, 'task-board')
  assert.equal(typeof sidebar.options.label, 'function')
  assert.equal(sidebar.options.label(), 'Доска задач')
  assert.equal(typeof sidebar.component, 'function')

  const main = registrations.find(entry => entry.options.name === 'main')
  assert.equal(main.options.key, 'task-board')
  assert.equal(main.options.locale, plugin.__internals.localeNamespace)
  assert.equal(typeof main.component, 'function')
  const injected = main.options.inject()
  assert.equal(typeof injected.openSession, 'function')
  injected.openSession('session-wiring')
  assert.deepEqual(openedSessions, ['session-wiring'], 'openSession reaches ctx.uiWorkspace.openSession')
  assert.equal(typeof injected.refresh, 'function')
  assert.equal(typeof injected.stopTask, 'function')
  assert.equal(typeof injected.tracker.getSnapshot, 'function')

  const allDictionaries = ctx.locale.dictionaries.get(plugin.__internals.localeNamespace)
  assert.deepEqual(Object.keys(allDictionaries).sort(), ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh'])
  for (const [id, dictionary] of Object.entries(allDictionaries)) {
    ctx.locale.setLocale(id)
    assert.equal(sidebar.options.label(), dictionary['nav.title'], `sidebar label follows ${id}`)
  }
  ctx.locale.setLocale('en')
  assert.equal(sidebar.options.label(), 'Task board')
  ctx.locale.setLocale('zh')
  assert.equal(sidebar.options.label(), '任务看板')

  for (const cleanup of cleanups) cleanup()
  assert.equal(
    ctx.locale.dictionaries.has(plugin.__internals.localeNamespace),
    false,
    'the dictionary registration is owned by ctx.effect and disposed with it',
  )
})

test('stopTask runs the stop command in the owning session and surfaces failures', async () => {
  const plugin = loadClient()
  const registrations = []
  const cleanups = []
  const calls = []
  let reply = { ok: true, value: { commandId: 'cmd-1', result: { kind: 'success', text: 'ok' } } }
  const ctx = {
    locale: createLocale('ru'),
    effect(callback) {
      const cleanup = callback()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
    slots: {
      inject(_owner, callback) { return callback() },
      register(options) {
        registrations.push(options)
        return () => {}
      },
    },
    uiWorkspace: { openSession() {} },
    sessions: {
      list: { getSnapshot: () => ({ byId: {}, projectionsBySession: {} }), subscribe: () => () => {} },
      refresh: async () => {},
      refreshProjections: async () => {},
    },
    workspaces: {
      list: {
        getSnapshot: () => ({ items: [], archivedSessionIds: [], phase: 'ready', state: 'idle', error: null }),
        subscribe: () => () => {},
      },
    },
    remote: {
      commands: {
        execute: async (...args) => {
          calls.push(args)
          return reply
        },
      },
    },
  }
  plugin.apply(ctx)
  const main = registrations.find(options => options.name === 'main')
  const { stopTask } = main.inject()
  await stopTask('session-1', 'Сделать отчёт')
  const [sessionId, line, attachments] = calls.at(-1)
  assert.equal(sessionId, 'session-1')
  assert.equal(line, '/task-board-stop Сделать отчёт')
  assert.equal(attachments.length, 0)

  // The Session-card stop action sends the command without a task: the Host
  // picks the in-progress task (if there is one) and stops the whole Session.
  await stopTask('session-1')
  const [stopSessionId, stopLine, stopAttachments] = calls.at(-1)
  assert.equal(stopSessionId, 'session-1')
  assert.equal(stopLine, '/task-board-stop')
  assert.equal(stopAttachments.length, 0)

  reply = { ok: true, value: { result: { kind: 'error', text: 'Задача не найдена' } } }
  await assert.rejects(() => stopTask('session-1', 'Исчезла'), /Задача не найдена/)
  reply = { ok: false, error: { code: 'session/not-found', message: 'session missing' } }
  await assert.rejects(() => stopTask('session-1', 'Сделать'), /session missing/)
  reply = { ok: true, value: undefined }
  await assert.rejects(() => stopTask('session-1', 'Сделать'), /недоступна в этой сессии/)

  // A live language switch applies to the known Host replies shown by the board.
  ctx.locale.setLocale('en')
  reply = {
    ok: true,
    value: { result: { kind: 'error', text: 'Задача не найдена в текущем плане этой сессии. Возможно, агент уже обновил список.' } },
  }
  const hostFailure = await stopTask('session-1', 'Исчезла').then(() => null, error => error)
  assert.match(String(hostFailure), /The task was not found in this session’s current plan/)
  assert.equal(hostFailure.localeKey, 'host.stop.notFound')
  reply = { ok: true, value: undefined }
  const unavailableFailure = await stopTask('session-1', 'Сделать').then(() => null, error => error)
  assert.match(String(unavailableFailure), /the stop command is unavailable in this session/)
  assert.equal(unavailableFailure.localeKey, 'task.commandUnavailableSession')
  for (const cleanup of cleanups) cleanup()
})

test('the stop action lives on the running Session card, not on todo_write task cards', () => {
  const plugin = loadClient()
  const ru = plugin.__internals.localeDictionaries.ru
  assert.match(source, /const STOP_COMMAND = 'task-board-stop'/)
  const taskCard = source.slice(source.indexOf('function TaskCard('), source.indexOf('function ActivityItem('))
  const sessionCard = source.slice(source.indexOf('function SessionCard('), source.indexOf('function TaskBoard('))
  assert.doesNotMatch(taskCard, /dsh-tb-stop|onStop|stopError|stopBlocked|stopping/)
  assert.match(sessionCard, /className: 'dsh-tb-stop'/)
  assert.match(sessionCard, /entry\.active && h\('div', \{ className: 'dsh-tb-card-actions' \}/)
  assert.match(sessionCard, /disabled: stopping \|\| stopBlocked \|\| !entry\.active/)
  assert.match(ru['task.stop.title'], /Остановить всю выполняющуюся работу/)
  assert.match(ru['task.stop.title'], /Очередь сообщений будет очищена/)
  assert.equal(ru['task.stop.action'], 'Остановить работу')
  assert.match(source, /className: 'dsh-tb-stop-warning', role: 'note'/)
  assert.equal(ru['task.reason.stoppedByUser'], 'прекращена пользователем')
  assert.match(ru['task.stop.notice'], /Причина: прекращена пользователем/)
  assert.match(source, /t\('task\.reason', \{ reason: reasonText\(task\.error, t\) \}\)/)
  assert.equal(ru['task.failedTitle'], 'Выполнено с ошибкой')
  assert.equal((source.match(/className: 'dsh-tb-stop'/g) || []).length, 1)

  const { reasonText } = plugin.__internals
  assert.equal(reasonText('прекращена пользователем', translatorFor(plugin, 'en')), 'stopped by the user')
  assert.equal(reasonText('Ход выполнения завершился с ошибкой', translatorFor(plugin, 'de')), 'die Runde wurde mit einem Fehler beendet')
  assert.equal(reasonText('boom', translatorFor(plugin, 'en')), 'boom')
  assert.equal(reasonText(undefined, translatorFor(plugin, 'en')), 'the session ended its turn with an error without reporting details')
})

test('stop feedback is stored as data and re-translated after a language switch', () => {
  const plugin = loadClient()
  const { stopErrorMessage } = plugin.__internals
  const hostError = {
    key: 'task-key',
    message: 'Задача не найдена в текущем плане этой сессии. Возможно, агент уже обновил список.',
    localeKey: 'host.stop.notFound',
    localeParams: undefined,
  }
  assert.equal(
    stopErrorMessage(hostError, translatorFor(plugin, 'en')),
    'Could not stop the work: The task was not found in this session’s current plan. The agent may have already updated the list.',
  )
  assert.match(stopErrorMessage(hostError, translatorFor(plugin, 'de')), /Die Aufgabe wurde im aktuellen Plan/)
  assert.equal(
    stopErrorMessage({ key: 'task-key', message: 'boom', localeKey: null }, translatorFor(plugin, 'ru')),
    'Не удалось остановить работу: boom',
  )
  assert.equal(
    stopErrorMessage({ key: 'task-key', message: null, localeKey: null }, translatorFor(plugin, 'en')),
    'Could not stop the work: try again.',
  )
  assert.match(source, /setStopNotice\(entry\.sessionTitle\)/)
  assert.match(source, /t\('task\.stop\.notice', \{ title: stopNotice \}\)/)
  assert.match(source, /stopErrorMessage\(stopError, t\)/)
})

test('a running subagent keeps its parent in-progress task active and stoppable', () => {
  const plugin = loadClient()
  const { buildBoard, sessionTreeRunning } = plugin.__internals
  const t = translatorFor(plugin, 'ru')
  const board = {
    updatedAt: 100,
    tasks: [{ content: 'Работает субагент', status: 'in_progress', updatedAt: 100 }],
  }
  const sessionList = {
    byId: {
      parent: {
        id: 'parent',
        displayTitle: 'Parent',
        running: false,
        projectionValues: { taskBoard: board },
      },
      child: { id: 'child', running: false, projectionValues: {} },
    },
    projectionsBySession: {
      parent: { values: { subagentCatalog: [{ id: 'child', name: 'worker' }] } },
      child: { values: { subagentCatalog: [] } },
    },
  }
  const workspace = { workspaceId: 'w', sessionIds: ['parent'] }
  const childRunning = new Map([['child', { running: true }]])
  assert.equal(sessionTreeRunning('parent', sessionList, childRunning), true)
  assert.equal(buildBoard(workspace, sessionList, new Set(), childRunning, t).columns.progress[0].active, true)
  assert.equal(buildBoard(workspace, sessionList, new Set(), new Map(), t).columns.progress[0].active, false)

  const nested = {
    ...sessionList,
    projectionsBySession: {
      ...sessionList.projectionsBySession,
      child: { values: { subagentCatalog: [{ id: 'grandchild' }] } },
    },
  }
  assert.equal(
    sessionTreeRunning('parent', nested, new Map([['grandchild', { running: true }]])),
    true,
  )
})

test('task statuses use distinct amber, sky-blue and green palettes', () => {
  const lightStart = css.indexOf('.dsh-tb-root {')
  const darkStart = css.indexOf('body[data-ds-dark-theme] .dsh-tb-root {')
  assert.ok(lightStart >= 0 && darkStart > lightStart)
  const themes = {
    light: css.slice(lightStart, darkStart),
    dark: css.slice(darkStart),
  }

  for (const [theme, block] of Object.entries(themes)) {
    const accent = name => {
      const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))
      assert.ok(match, `${theme}: missing ${name}`)
      return hueOf(match[1])
    }
    const pending = accent('--dsh-tb-pending-accent')
    const progress = accent('--dsh-tb-progress-accent')
    const done = accent('--dsh-tb-done-accent')
    assert.ok(pending >= 20 && pending <= 50, `${theme}: pending is orange/amber, got hue ${pending}`)
    assert.ok(progress >= 185 && progress <= 215, `${theme}: progress is sky blue, got hue ${progress}`)
    assert.ok(done >= 110 && done <= 170, `${theme}: done is green, got hue ${done}`)
  }

  for (const status of ['pending', 'progress', 'done']) {
    assert.match(css, new RegExp(`\\.dsh-tb-card\\.is-${status}[^{]*\\{[^}]*background: var\\(--dsh-tb-${status}-soft\\)`))
    assert.match(css, new RegExp(`\\.dsh-tb-card\\.is-${status}[^{]*\\{[^}]*box-shadow: inset 3px 0 0 var\\(--dsh-tb-${status}-accent\\)`))
  }
  assert.match(css, /\.dsh-tb-card\.is-done:not\(\.is-failed\)/)
  assert.match(css, /\.dsh-tb-glyph\.is-progress\.is-running svg \{ animation:/)
  assert.match(source, /className: `dsh-tb-glyph is-progress\$\{active \? ' is-running' : ''\}`/)
  assert.match(source, /className: 'dsh-tb-glyph is-pending'/)
})

test('card action buttons fill the card and center their labels', () => {
  assert.doesNotMatch(css, /\.dsh-tb-card-actions\s*\{[^}]*justify-content:\s*flex-end/)
  assert.match(css, /\.dsh-tb-card-actions\s*\{[^}]*display:\s*flex/)
  assert.match(css, /\.dsh-tb-card-actions > button\s*\{[^}]*width:\s*100%/)
  for (const selector of ['dsh-tb-details', 'dsh-tb-stop']) {
    const rule = css.match(new RegExp(`\\.${selector}\\s*\\{([^}]*)\\}`))
    assert.ok(rule, `${selector} rule`)
    assert.match(rule[1], /width:\s*100%/, `${selector} fills the card`)
    assert.match(rule[1], /justify-content:\s*center/, `${selector} centers its label`)
  }
})

test('buildActivity covers thinking, tools, waiting, outcomes, and running sessions without a plan', () => {
  const plugin = loadClient()
  const { buildActivity, activityOf, activityStateOf } = plugin.__internals
  const t = translatorFor(plugin, 'en')

  const activity = (phase, extra = {}) => ({
    updatedAt: 100,
    phase,
    phaseSince: 100,
    turn: 1,
    step: 1,
    items: [],
    outcome: null,
    ...extra,
  })
  const session = (id, value, running = false) => ({
    id,
    displayTitle: id,
    running,
    projectionValues: { taskBoardActivity: value, agentPreset: 'cordis' },
  })
  const emptyActivity = activity('idle', { updatedAt: 0 })
  const sessionList = {
    byId: {
      thinking: session('thinking', activity('thinking', { updatedAt: 500 }), true),
      tool: session('tool', activity('tool', { updatedAt: 400 }), true),
      waiting: session('waiting', activity('thinking', { updatedAt: 300 }), true),
      completed: session('completed', activity('idle', {
        updatedAt: 200,
        outcome: { kind: 'completed', at: 200 },
      })),
      failed: session('failed', activity('idle', {
        updatedAt: 150,
        outcome: { kind: 'error', at: 150, message: 'boom' },
        items: [{ kind: 'thought', at: 140, text: 'Why it broke' }],
      })),
      working: session('working', emptyActivity, true),
      empty: session('empty', emptyActivity),
      archived: session('archived', activity('thinking', { updatedAt: 900 }), true),
    },
    projectionsBySession: {},
  }
  const workspace = {
    workspaceId: 'w',
    sessionIds: ['thinking', 'tool', 'waiting', 'completed', 'failed', 'working', 'empty', 'archived'],
  }
  const statuses = new Map([
    ['waiting', { running: true, pendingInteraction: { kind: 'question' } }],
  ])
  const view = buildActivity(workspace, sessionList, new Set(['archived']), statuses, t)
  assert.deepEqual(Array.from(view.entries.map(entry => entry.sessionId)), [
    'thinking', 'tool', 'waiting', 'working', 'completed', 'failed',
  ])
  assert.deepEqual(Array.from(view.entries.map(entry => entry.state)), [
    'thinking', 'tool', 'waiting', 'working', 'completed', 'failed',
  ])
  assert.equal(view.activeCount, 4)
  assert.equal(view.entries[0].active, true)
  assert.equal(view.entries[4].active, false)
  assert.equal(view.entries[5].outcome.message, 'boom')
  assert.equal(view.entries[5].items[0].text, 'Why it broke')
  assert.equal(view.entries[2].pendingKind, 'question')
  assert.equal(view.entries[0].sessionAgent.label, 'Creator mode')

  assert.equal(activityStateOf(activity('idle', { outcome: { kind: 'aborted' } }), false, undefined), 'stopped')
  assert.equal(activityStateOf(activity('idle', { outcome: { kind: 'max-tokens' } }), false, undefined), 'finished')
  assert.equal(activityStateOf(null, true, undefined), 'working')
  assert.equal(activityStateOf(null, false, { kind: 'approval' }), 'waiting')
  assert.equal(activityStateOf(null, false, undefined), 'idle')

  const newer = activity('tool', { updatedAt: 999 })
  const summary = session('s', activity('thinking', { updatedAt: 100 }), true)
  const withExplicit = {
    ...sessionList,
    projectionsBySession: { s: { values: { taskBoardActivity: newer } } },
  }
  assert.equal(activityOf(summary, withExplicit).updatedAt, 999)
  assert.equal(activityOf(summary, { projectionsBySession: {} }).updatedAt, 100)
  assert.equal(activityOf(summary, { projectionsBySession: {} }).phase, 'thinking')
})

test('buildActivity carries the current tasks and marks a Session whose subagent is working', () => {
  const plugin = loadClient()
  const { buildActivity, subagentTree, buildSubagentActivity } = plugin.__internals
  const t = translatorFor(plugin, 'en')
  const parentActivity = {
    updatedAt: 100, phase: 'idle', phaseSince: 100, turn: 1, step: 1,
    items: [], outcome: { kind: 'completed', at: 100 },
  }
  const taskBoard = {
    updatedAt: 100,
    tasks: [
      { content: 'Work A', status: 'in_progress', updatedAt: 100 },
      { content: 'Work B', status: 'pending', updatedAt: 100 },
    ],
  }
  const sessionList = {
    byId: {
      parent: {
        id: 'parent', displayTitle: 'Parent', running: false,
        projectionValues: {
          taskBoardActivity: parentActivity,
          taskBoard,
          subagentCatalog: [{ id: 'child', mode: 'continuable', label: 'Worker' }],
        },
      },
      child: {
        id: 'child', displayTitle: 'Worker', running: false,
        projectionValues: {
          taskBoardActivity: parentActivity,
          subagentCatalog: [{ id: 'grandchild', mode: 'continuable', label: 'Deep worker' }],
        },
      },
      grandchild: {
        id: 'grandchild', displayTitle: 'Deep worker', running: true,
        projectionValues: {},
      },
    },
    projectionsBySession: {},
  }
  const workspace = { workspaceId: 'w', sessionIds: ['parent'] }
  const view = buildActivity(workspace, sessionList, new Set(), new Map(), t)
  assert.equal(view.entries.length, 1)
  assert.equal(view.entries[0].state, 'subagents')
  assert.equal(view.entries[0].active, true)
  assert.deepEqual(Array.from(view.entries[0].currentTasks), ['Work A'])

  const tree = subagentTree('parent', sessionList)
  assert.deepEqual(Array.from(tree.map(item => item.id)), ['child', 'grandchild'])
  assert.deepEqual(Array.from(tree.map(item => item.label)), ['Worker', 'Deep worker'])
  assert.deepEqual(Array.from(subagentTree('parent', sessionList, new Set(['child']))), [])
  assert.equal(buildSubagentActivity('parent', sessionList, new Map(), t, new Set(['child'])).length, 0)

  const subagents = buildSubagentActivity('parent', sessionList, new Map(), t)
  assert.deepEqual(Array.from(subagents.map(entry => entry.sessionId)), ['child', 'grandchild'])
  assert.equal(subagents.find(entry => entry.sessionId === 'grandchild').state, 'working')
  assert.equal(subagents.find(entry => entry.sessionId === 'child').sessionTitle, 'Worker')
})

test('buildSessionBoard groups Sessions as planned, running or completed', () => {
  const plugin = loadClient()
  const { buildActivity, buildSessionBoard } = plugin.__internals
  const t = translatorFor(plugin, 'en')
  const activity = (phase, extra = {}) => ({
    updatedAt: 80,
    phaseSince: 80,
    turn: 1,
    step: 1,
    items: [],
    outcome: null,
    ...extra,
    phase,
  })
  const session = (id, running, projectionValues, origin) => ({
    id,
    displayTitle: id,
    running,
    projectionValues,
    ...(origin === undefined ? {} : { origin }),
  })
  const taskBoard = tasks => ({ updatedAt: 80, tasks })
  const sessionList = {
    byId: {
      running: session('running', true, {
        taskBoardActivity: activity('thinking', { updatedAt: 100 }),
        taskBoard: taskBoard([
          { content: 'Current plan task', status: 'in_progress', updatedAt: 100 },
          { content: 'Later plan task', status: 'pending', updatedAt: 100 },
        ]),
      }),
      planned: session('planned', false, {
        taskBoardActivity: activity('idle', { outcome: { kind: 'completed', at: 80 } }),
        taskBoard: taskBoard([{ content: 'Next planned task', status: 'pending', updatedAt: 80 }]),
      }),
      'planned-failed': session('planned-failed', false, {
        taskBoardActivity: activity('idle', { updatedAt: 50, outcome: { kind: 'error', at: 50 } }),
        taskBoard: taskBoard([{ content: 'Retry planned task', status: 'pending', updatedAt: 50 }]),
      }),
      'planned-stopped': session('planned-stopped', false, {
        taskBoardActivity: activity('idle', {
          updatedAt: 40,
          outcome: { kind: 'aborted', at: 40, by: 'user' },
        }),
        taskBoard: taskBoard([{ content: 'Resume planned task', status: 'pending', updatedAt: 40 }]),
      }),
      'plan-only': session('plan-only', false, {
        taskBoard: taskBoard([{ content: 'Waiting task', status: 'pending', updatedAt: 20 }]),
      }),
      done: session('done', false, {
        taskBoardActivity: activity('idle', { updatedAt: 70, outcome: { kind: 'completed', at: 70 } }),
      }),
      failed: session('failed', false, {
        taskBoardActivity: activity('idle', {
          updatedAt: 60,
          outcome: { kind: 'error', at: 60, message: 'boom' },
        }),
      }),
      'completed-plan': session('completed-plan', false, {
        taskBoard: taskBoard([
          { content: 'Finished plan task', status: 'completed', updatedAt: 10 },
          { content: 'Failed plan task', status: 'failed', updatedAt: 10 },
        ]),
      }),
      side: session('side', false, {
        taskBoardActivity: activity('idle', {
          updatedAt: 30,
          outcome: { kind: 'completed', at: 30 },
        }),
      }, 'side'),
      subagent: session('subagent', true, {
        taskBoardActivity: activity('thinking', { updatedAt: 25 }),
      }, 'subagent'),
      empty: session('empty', false, {}),
      archived: session('archived', true, {
        taskBoardActivity: activity('thinking', { updatedAt: 999 }),
      }),
    },
    projectionsBySession: {},
  }
  const workspace = {
    workspaceId: 'w',
    sessionIds: [
      'running', 'planned', 'planned-failed', 'planned-stopped', 'plan-only',
      'done', 'failed', 'completed-plan', 'side', 'subagent', 'empty', 'archived',
    ],
  }
  const activityView = buildActivity(workspace, sessionList, new Set(['archived']), new Map(), t)
  const entry = id => activityView.entries.find(item => item.sessionId === id)
  assert.equal(entry('empty'), undefined)
  assert.equal(entry('archived'), undefined)
  assert.equal(entry('side').origin, 'side')
  assert.equal(entry('subagent').origin, 'subagent')
  assert.equal(entry('subagent').active, true)
  assert.equal(entry('running').active, true)
  assert.deepEqual(Array.from(entry('running').currentTasks), ['Current plan task'])
  assert.deepEqual(Array.from(entry('running').openTasks), ['Current plan task', 'Later plan task'])
  assert.equal(entry('planned').planOpen, true)
  assert.equal(entry('planned').hasWork, true)
  assert.equal(entry('plan-only').planOpen, true)
  assert.equal(entry('plan-only').hasWork, true)
  assert.equal(entry('planned-failed').state, 'failed')
  assert.equal(entry('planned-failed').planOpen, true)
  assert.equal(entry('planned-stopped').state, 'stopped')
  assert.equal(entry('planned-stopped').planOpen, true)
  assert.equal(entry('completed-plan').state, 'idle')
  assert.equal(entry('completed-plan').planOpen, false)
  assert.equal(entry('completed-plan').hasWork, true)

  const board = buildSessionBoard(activityView.entries)
  const ids = key => Array.from(board.columns[key].map(item => item.sessionId))
  assert.deepEqual(ids('running'), ['running'])
  assert.deepEqual(ids('planned'), ['planned', 'planned-failed', 'planned-stopped', 'plan-only'])
  assert.deepEqual(ids('done'), ['done', 'failed', 'completed-plan'])
  assert.equal(board.total, 8)
  assert.ok(ids('planned').every(id => id !== 'side' && id !== 'subagent'))
  assert.ok(ids('running').every(id => id !== 'subagent'))
  assert.equal(board.columns.planned[0].state, 'completed')
  assert.equal(board.columns.done[0].state, 'completed')
  assert.equal(board.columns.done[1].state, 'failed')
})

test('refresh reports projection failures that resolve instead of rejecting', async () => {
  const plugin = loadClient()
  const cleanups = []
  let main
  let listState = { phase: 'ready', byId: {}, projectionsBySession: {} }
  const ctx = {
    locale: createLocale('en'),
    effect(callback) {
      const cleanup = callback()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
    slots: {
      inject(_owner, callback) { return callback() },
      register(options) {
        if (options.name === 'main') main = options
        return () => {}
      },
    },
    uiWorkspace: { openSession() {} },
    sessions: {
      list: { getSnapshot: () => listState, subscribe: () => () => {} },
      refresh: async () => {},
      refreshProjections: async () => {},
    },
    workspaces: {
      list: {
        getSnapshot: () => ({ items: [], archivedSessionIds: [], state: 'ready', phase: 'ready', error: null }),
        subscribe: () => () => {},
      },
    },
    remote: {
      commands: {
        execute: async () => ({ ok: true, value: { commandId: 'c', result: { kind: 'success', text: 'ok' } } }),
      },
    },
  }
  plugin.apply(ctx)
  assert.ok(main)
  const { refresh } = main.inject()

  listState = { ...listState, projectionsBySession: { s1: { state: 'error', error: null } } }
  await assert.rejects(() => refresh(['s1']), /Could not refresh the task projections/)

  listState = { ...listState, projectionsBySession: { s1: { state: 'ready', error: null } } }
  await refresh(['s1'])

  listState = { ...listState, phase: 'pending', projectionsBySession: {} }
  await assert.rejects(() => refresh(['s1']), /Could not refresh the task projections/)

  listState = { ...listState, phase: 'ready', state: 'error' }
  await assert.rejects(() => refresh(['s1']), /Could not refresh the task projections/)

  for (const cleanup of cleanups) cleanup()
})
