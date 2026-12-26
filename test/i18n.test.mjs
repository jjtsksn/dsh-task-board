import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const OFFICIAL_LOCALES = ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh']
const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const localeDir = new URL('../locale/', import.meta.url)
let hookRuntime = null

function loadInternals() {
  let definition
  const React = {
    createElement: (type, props, ...children) => ({
      type,
      props: props || {},
      children: children.flat(Infinity)
        .filter(child => child !== null && child !== undefined && child !== false && child !== true),
    }),
    Fragment: Symbol.for('react.fragment'),
    useCallback: callback => callback,
    useEffect: () => {},
    useMemo: factory => factory(),
    useState: initial => {
      if (hookRuntime === null) return [typeof initial === 'function' ? initial() : initial, () => {}]
      const index = hookRuntime.cursor++
      if (!(index in hookRuntime.values)) {
        hookRuntime.values[index] = typeof initial === 'function' ? initial() : initial
      }
      return [hookRuntime.values[index], value => {
        hookRuntime.values[index] = typeof value === 'function'
          ? value(hookRuntime.values[index])
          : value
      }]
    },
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }
  const window = {
    __ModuleLoader__: { load(value) { definition = value } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    setInterval: () => 0,
    clearInterval: () => {},
  }
  const marker = "    return {\n      inject: ['slots', 'locale', 'uiWorkspace', 'sessions', 'workspaces', 'remote', 'remote.commands', 'uiSession.sessionStatus'],"
  assert.ok(source.includes(marker), 'client export marker')
  const instrumented = source.replace(
    marker,
    `    window.__I18N_TEST__ = { LOCALE_DICTIONARIES, TaskBoard }\n${marker}`,
  )
  vm.runInNewContext(instrumented, { window, console })
  assert.equal(definition.id, 'dsh-task-board')
  const plugin = definition.factory(name => {
    assert.equal(name, 'react')
    return React
  })
  void plugin
  return window.__I18N_TEST__
}

const { LOCALE_DICTIONARIES, TaskBoard } = loadInternals()

function interpolate(template, params) {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    name in params ? String(params[name]) : match)
}

function translatorFor(locale) {
  return (key, params) => interpolate(
    LOCALE_DICTIONARIES[locale]?.[key] ?? LOCALE_DICTIONARIES.en[key] ?? key,
    params,
  )
}

function expand(node) {
  if (Array.isArray(node)) return node.map(expand)
  if (node === null || node === undefined || typeof node !== 'object') return node
  if (typeof node.type === 'function') return expand(node.type(node.props))
  return { ...node, children: (node.children || []).map(expand) }
}

function all(node, out = []) {
  if (node && typeof node === 'object' && 'type' in node) {
    out.push(node)
    for (const child of node.children || []) all(child, out)
  }
  return out
}

function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''
  return (node.children || []).map(textOf).join('')
}

function byClass(node, cls) {
  return all(node).filter(item =>
    typeof item.props.className === 'string' && item.props.className.split(/\s+/).includes(cls))
}

test('every translation key the client uses exists in every locale', () => {
  const literalKeys = [
    ...source.matchAll(/\b(?:t|translate|localizedError)\(\s*'([^']+)'/g),
  ].map(match => match[1])
  assert.ok(literalKeys.length > 40, 'literal keys were found')
  const hostKeys = [...source.matchAll(/'(host\.stop\.[^']+)'/g)].map(match => match[1])
  assert.ok(hostKeys.length >= 6, 'host stop reply keys were found')
  const dynamicKeys = [
    'status.pending', 'status.progress', 'status.completed', 'status.failed',
    'column.pending.title', 'column.pending.hint',
    'column.progress.title', 'column.progress.hint',
    'column.done.title', 'column.done.hint',
    'agent.standard', 'agent.chat', 'agent.ptc', 'agent.minimal', 'agent.cordis',
    'task.reason.stoppedByUser', 'task.reason.turnFailed',
  ]
  for (const key of new Set([...literalKeys, ...dynamicKeys, ...hostKeys])) {
    assert.ok(key in LOCALE_DICTIONARIES.en, `missing English string for ${key}`)
    for (const locale of OFFICIAL_LOCALES) {
      assert.ok(key in LOCALE_DICTIONARIES[locale], `${locale} is missing ${key}`)
    }
  }
})

test('all eight official DSH locales are registered with an identical key set', () => {
  assert.deepEqual(Object.keys(LOCALE_DICTIONARIES).sort(), OFFICIAL_LOCALES)
  const keys = Object.keys(LOCALE_DICTIONARIES.en).sort()
  assert.ok(keys.length > 70, 'the dictionaries cover the whole board UI')
  for (const locale of OFFICIAL_LOCALES) {
    assert.deepEqual(Object.keys(LOCALE_DICTIONARIES[locale]).sort(), keys, `${locale}: keys match English`)
  }
})

test('translations keep placeholders, stay non-empty, and contain no invisible control characters', () => {
  const placeholders = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()
  for (const [key, english] of Object.entries(LOCALE_DICTIONARIES.en)) {
    for (const locale of OFFICIAL_LOCALES) {
      const value = LOCALE_DICTIONARIES[locale][key]
      assert.equal(typeof value, 'string', `${locale}/${key}: string`)
      assert.ok(value.trim().length > 0, `${locale}/${key}: non-empty`)
      assert.equal(value, value.trim(), `${locale}/${key}: no edge whitespace`)
      assert.deepEqual(
        placeholders(value),
        placeholders(english),
        `${locale}/${key}: placeholders match English`,
      )
      assert.doesNotMatch(value, /[\u200B\uFEFF]/, `${locale}/${key}: no zero-width characters or BOM`)
    }
  }
})

test('every non-English locale translates the board name and subtitle', () => {
  for (const locale of OFFICIAL_LOCALES.filter(id => id !== 'en')) {
    assert.notEqual(LOCALE_DICTIONARIES[locale]['nav.title'], LOCALE_DICTIONARIES.en['nav.title'], locale)
    assert.notEqual(LOCALE_DICTIONARIES[locale]['board.subtitle'], LOCALE_DICTIONARIES.en['board.subtitle'], locale)
  }
})

test('Plugin Manager metadata exists for every official locale and matches the board name', () => {
  const files = fs.readdirSync(localeDir)
    .filter(name => name.endsWith('.json'))
    .map(name => name.slice(0, -5))
    .sort()
  assert.deepEqual(files, OFFICIAL_LOCALES)

  for (const locale of OFFICIAL_LOCALES) {
    const raw = fs.readFileSync(new URL(`${locale}.json`, localeDir), 'utf8')
    assert.ok(!raw.includes('\u200B') && !raw.includes('\uFEFF'), `${locale}: no invisible characters`)
    const parsed = JSON.parse(raw)
    assert.equal(parsed.meta.title, LOCALE_DICTIONARIES[locale]['nav.title'], `${locale}: title`)
    assert.equal(typeof parsed.meta.description, 'string')
    assert.ok(parsed.meta.description.length > 80, `${locale}: description is real copy`)
    assert.equal(Object.keys(parsed).join(','), 'meta')
    assert.deepEqual(Object.keys(parsed.meta).sort(), ['description', 'title'])
    for (const column of ['column.pending.title', 'column.progress.title', 'column.done.title']) {
      assert.ok(
        parsed.meta.description.includes(LOCALE_DICTIONARIES[locale][column]),
        `${locale}: metadata names the ${column} column as the board does`,
      )
    }
  }
})

const workspace = { workspaceId: 'w1', path: '/tmp/w1', title: 'Workspace One', sessionIds: ['s1'] }
const workspaceState = {
  items: [workspace],
  archivedSessionIds: [],
  state: 'ready',
  phase: 'ready',
  error: null,
}
const board = {
  updatedAt: 100,
  tasks: [
    { content: 'Pending task', status: 'pending', updatedAt: 1 },
    { content: 'Running task', status: 'in_progress', updatedAt: 100 },
    { content: 'Done task', status: 'completed', updatedAt: 1 },
    { content: 'Failed task', status: 'failed', updatedAt: 1, error: 'boom' },
  ],
}
const sessionState = {
  phase: 'ready',
  byId: {
    s1: {
      id: 's1',
      displayTitle: 'Session One',
      running: true,
      projectionValues: { taskBoard: board, agentPreset: 'cordis' },
    },
  },
  projectionsBySession: {},
}
const tracker = { getSnapshot: () => 'w1', subscribe: () => () => {}, setActive: () => {} }

function renderBoard(locale) {
  const element = TaskBoard({
    useSessions: select => select(sessionState),
    useWorkspaces: select => select(workspaceState),
    useSessionStatus: select => select(new Map()),
    openSession: () => {},
    refresh: async () => {},
    tracker,
    stopTask: async () => {},
    t: translatorFor(locale),
  })
  return expand(element)
}

test('the rendered board follows the active locale, including live re-render copy', () => {
  const first = LOCALE_DICTIONARIES.en
  const before = renderBoard('en')
  assert.equal(textOf(byClass(before, 'dsh-tb-title')[0]), first['nav.title'])
  assert.ok(textOf(before).includes(first['board.subtitle']))

  for (const locale of OFFICIAL_LOCALES) {
    const dict = LOCALE_DICTIONARIES[locale]
    const tree = renderBoard(locale)
    assert.equal(tree.props['aria-label'], dict['board.aria'], `${locale}: main aria-label`)
    assert.equal(textOf(byClass(tree, 'dsh-tb-title')[0]), dict['nav.title'], `${locale}: h1`)
    assert.ok(textOf(tree).includes(dict['board.subtitle']), `${locale}: subtitle`)
    assert.deepEqual(
      byClass(tree, 'dsh-tb-column-title').map(textOf),
      [dict['column.pending.title'], dict['column.progress.title'], dict['column.done.title']],
      `${locale}: three column headings`,
    )
    assert.deepEqual(
      byClass(tree, 'dsh-tb-card-state').map(textOf).sort(),
      [dict['status.pending'], dict['status.progress'], dict['status.completed'], dict['status.failed']].sort(),
      `${locale}: card status labels`,
    )
    assert.equal(textOf(byClass(tree, 'dsh-tb-button')[0]), dict['board.refresh'], `${locale}: refresh`)
    assert.equal(
      byClass(tree, 'dsh-tb-stop')[0].props['aria-label'],
      interpolate(dict['task.stop.aria'], { task: 'Running task' }),
      `${locale}: stop aria-label`,
    )
    assert.ok(textOf(tree).includes(interpolate(dict['task.reason'], { reason: 'boom' })), `${locale}: reason`)
    assert.equal(byClass(tree, 'dsh-tb-session-id')[0].props.title, interpolate(dict['task.sessionId'], { id: 's1' }), `${locale}: session ID title`)
    assert.ok(textOf(tree).includes(dict['agent.cordis']), `${locale}: agent preset`)
    assert.ok(!textOf(tree).includes('column.pending.title'), `${locale}: no unbound translation keys`)
  }

  const after = renderBoard('zh')
  assert.equal(textOf(byClass(after, 'dsh-tb-title')[0]), LOCALE_DICTIONARIES.zh['nav.title'])
  assert.notEqual(textOf(byClass(after, 'dsh-tb-title')[0]), textOf(byClass(before, 'dsh-tb-title')[0]))
})

test('stop notice and stop error follow the current t seat without another action', async () => {
  const statefulBoard = (runtime, locale, stopTask) => {
    runtime.cursor = 0
    return expand(TaskBoard({
      useSessions: select => select(sessionState),
      useWorkspaces: select => select(workspaceState),
      useSessionStatus: select => select(new Map()),
      openSession: () => {},
      refresh: async () => {},
      tracker,
      stopTask,
      t: translatorFor(locale),
    }))
  }

  const noticeRuntime = { cursor: 0, values: [] }
  hookRuntime = noticeRuntime
  try {
    let tree = statefulBoard(noticeRuntime, 'en', async () => {})
    assert.ok(byClass(tree, 'dsh-tb-stop')[0], 'the running task exposes its stop button')
    await byClass(tree, 'dsh-tb-stop')[0].props.onClick()
    assert.ok(textOf(statefulBoard(noticeRuntime, 'en', async () => {}))
      .includes('Task “Running task” stopped. Reason: stopped by the user.'))
    assert.ok(textOf(statefulBoard(noticeRuntime, 'de', async () => {}))
      .includes('Aufgabe „Running task“ gestoppt. Grund: vom Benutzer gestoppt.'))
  } finally {
    hookRuntime = null
  }

  const errorRuntime = { cursor: 0, values: [] }
  hookRuntime = errorRuntime
  const failingStop = async () => {
    const error = new Error('The task was not found in this session’s current plan. The agent may have already updated the list.')
    error.localeKey = 'host.stop.notFound'
    error.localeParams = undefined
    throw error
  }
  try {
    let tree = statefulBoard(errorRuntime, 'en', failingStop)
    await byClass(tree, 'dsh-tb-stop')[0].props.onClick()
    const english = textOf(statefulBoard(errorRuntime, 'en', failingStop))
    assert.ok(english.includes('Could not stop the task: The task was not found in this session’s current plan.'))
    const french = textOf(statefulBoard(errorRuntime, 'fr', failingStop))
    assert.ok(french.includes('Impossible d’arrêter la tâche : La tâche est introuvable dans le plan actuel de cette session.'))
  } finally {
    hookRuntime = null
  }
})

test('special Host failure reasons are shown in the active locale without rewriting stored data', () => {
  const specialBoard = {
    updatedAt: 100,
    tasks: [
      { content: 'Stopped task', status: 'failed', updatedAt: 100, error: 'прекращена пользователем' },
      { content: 'Broken task', status: 'failed', updatedAt: 101, error: 'Ход выполнения завершился с ошибкой' },
    ],
  }
  const specialSessions = {
    ...sessionState,
    byId: {
      s1: {
        ...sessionState.byId.s1,
        running: false,
        projectionValues: { taskBoard: specialBoard, agentPreset: 'cordis' },
      },
    },
  }
  for (const locale of OFFICIAL_LOCALES) {
    const element = TaskBoard({
      useSessions: select => select(specialSessions),
      useWorkspaces: select => select(workspaceState),
      useSessionStatus: select => select(new Map()),
      openSession: () => {},
      refresh: async () => {},
      tracker,
      stopTask: async () => {},
      t: translatorFor(locale),
    })
    const text = textOf(expand(element))
    assert.ok(text.includes(LOCALE_DICTIONARIES[locale]['task.reason.stoppedByUser']), `${locale}: user stop reason`)
    assert.ok(text.includes(LOCALE_DICTIONARIES[locale]['task.reason.turnFailed']), `${locale}: turn failure reason`)
    assert.ok(!text.includes('прекращена пользователем') || locale === 'ru', `${locale}: stored reason was translated`)
  }
})
