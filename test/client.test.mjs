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
      buildBoard, sessionTreeRunning, agentPresentation, formatElapsed, reasonText,
      stopErrorMessage, TaskBoard, TaskCard, StatusGlyph,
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
    uiWorkspace: { openSession() {} },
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

test('only an in-progress card offers the stop action, and its failure reason is visible', () => {
  const plugin = loadClient()
  const ru = plugin.__internals.localeDictionaries.ru
  assert.match(source, /const STOP_COMMAND = 'task-board-stop'/)
  assert.match(source, /const canStop = task\.status === 'in_progress'/)
  assert.doesNotMatch(source, /task\.status === 'pending' \|\| task\.status === 'in_progress'/)
  assert.match(source, /disabled: stopping \|\| stopBlocked \|\| !task\.active/)
  assert.match(ru['task.stop.title'], /Остановить выполняющуюся задачу/)
  assert.match(ru['task.stop.title'], /Очередь сообщений будет очищена/)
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
    'Could not stop the task: The task was not found in this session’s current plan. The agent may have already updated the list.',
  )
  assert.match(stopErrorMessage(hostError, translatorFor(plugin, 'de')), /Die Aufgabe wurde im aktuellen Plan/)
  assert.equal(
    stopErrorMessage({ key: 'task-key', message: 'boom', localeKey: null }, translatorFor(plugin, 'ru')),
    'Не удалось остановить задачу: boom',
  )
  assert.equal(
    stopErrorMessage({ key: 'task-key', message: null, localeKey: null }, translatorFor(plugin, 'en')),
    'Could not stop the task: try again.',
  )
  assert.match(source, /setStopNotice\(task\.content\)/)
  assert.match(source, /t\('task\.stop\.notice', \{ task: stopNotice \}\)/)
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
