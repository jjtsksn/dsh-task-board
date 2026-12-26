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
    'sessions.planned.title', 'sessions.planned.hint',
    'sessions.running.title', 'sessions.running.hint',
    'sessions.done.title', 'sessions.done.hint',
    'agent.standard', 'agent.chat', 'agent.ptc', 'agent.minimal', 'agent.cordis',
    'task.reason.stoppedByUser', 'task.reason.turnFailed',
    'activity.state.thinking', 'activity.state.tool', 'activity.state.waiting',
    'activity.state.working', 'activity.state.completed', 'activity.state.failed',
    'activity.state.stopped', 'activity.state.finished', 'activity.state.idle', 'activity.state.subagents',
    'activity.item.thought', 'activity.item.answer',
    'activity.item.running', 'activity.item.done', 'activity.item.failed', 'activity.item.stopped',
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
    for (const action of ['sessions.details.action', 'task.stop.action']) {
      assert.ok(
        parsed.meta.description.includes(LOCALE_DICTIONARIES[locale][action]),
        `${locale}: metadata names the ${action} control as the board does`,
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

function renderStatefulBoard(runtime, locale, options = {}) {
  runtime.cursor = 0
  return expand(TaskBoard({
    useSessions: select => select(options.sessions || sessionState),
    useWorkspaces: select => select(options.workspaces || workspaceState),
    useSessionStatus: select => select(options.statuses || new Map()),
    openSession: options.openSession || (() => {}),
    refresh: async () => {},
    tracker,
    stopTask: options.stopTask || (async () => {}),
    t: translatorFor(locale),
  }))
}

test('the Session board shows three columns and follows the active locale', () => {
  const first = LOCALE_DICTIONARIES.en
  const before = renderBoard('en')
  assert.equal(textOf(byClass(before, 'dsh-tb-title')[0]), first['nav.title'])
  assert.ok(textOf(before).includes(first['board.subtitle']))

  for (const locale of OFFICIAL_LOCALES) {
    const dict = LOCALE_DICTIONARIES[locale]
    const tree = renderBoard(locale)
    const text = textOf(tree)
    assert.equal(tree.props['aria-label'], dict['board.aria'], `${locale}: main aria-label`)
    assert.equal(textOf(byClass(tree, 'dsh-tb-title')[0]), dict['nav.title'], `${locale}: h1`)
    assert.ok(text.includes(dict['board.subtitle']), `${locale}: subtitle`)
    assert.ok(text.includes(dict['sessions.title']), `${locale}: Sessions title`)
    assert.ok(text.includes(dict['sessions.hint']), `${locale}: Sessions hint`)
    for (const column of ['planned', 'running', 'done']) {
      assert.ok(text.includes(dict[`sessions.${column}.title`]), `${locale}: ${column} title`)
      assert.ok(text.includes(dict[`sessions.${column}.hint`]), `${locale}: ${column} hint`)
    }
    assert.equal(byClass(tree, 'dsh-tb-session-column').length, 3, `${locale}: three Session columns`)
    assert.equal(byClass(tree, 'dsh-tb-session-card').length, 1, `${locale}: one Session card`)
    assert.equal(byClass(tree, 'dsh-tb-card').length, 0, `${locale}: no todo_write task cards on the first screen`)
    assert.ok(text.includes(dict['activity.state.working']), `${locale}: working state`)
    assert.ok(text.includes(dict['sessions.currentTask']), `${locale}: current task label`)
    assert.ok(text.includes('Running task'), `${locale}: the in-progress task is shown`)
    assert.ok(!text.includes('Done task'), `${locale}: finished tasks are not on the board`)
    assert.equal(textOf(byClass(tree, 'dsh-tb-button')[0]), dict['board.refresh'], `${locale}: refresh`)
    assert.equal(
      byClass(tree, 'dsh-tb-session-open')[0].props.title,
      interpolate(dict['task.openSession'], { title: 'Session One' }),
      `${locale}: open session title`,
    )
    const sessionDetails = byClass(tree, 'dsh-tb-details')
    assert.equal(sessionDetails.length, 1, `${locale}: one Session details button`)
    assert.equal(
      textOf(sessionDetails[0]),
      dict['sessions.details.action'],
      `${locale}: Session details button label`,
    )
    assert.equal(
      sessionDetails[0].props['aria-label'],
      interpolate(dict['sessions.details.aria'], { title: 'Session One' }),
      `${locale}: Session details aria label`,
    )
    const runningColumn = byClass(tree, 'dsh-tb-session-column')
      .find(column => column.props.className.includes('is-running'))
    assert.equal(
      byClass(runningColumn, 'dsh-tb-count')[0].props['aria-label'],
      interpolate(dict['sessions.count'], { count: 1 }),
      `${locale}: running Session count`,
    )
    assert.ok(text.includes(dict['agent.cordis']), `${locale}: agent preset`)
    assert.ok(!text.includes('sessions.title'), `${locale}: no unbound translation keys`)
  }

  const after = renderBoard('zh')
  assert.equal(textOf(byClass(after, 'dsh-tb-title')[0]), LOCALE_DICTIONARIES.zh['nav.title'])
  assert.notEqual(textOf(byClass(after, 'dsh-tb-title')[0]), textOf(byClass(before, 'dsh-tb-title')[0]))
})

test('opening a Session shows its todo_write board and a task opens the detailed work', () => {
  const runtime = { cursor: 0, values: [] }
  hookRuntime = runtime
  try {
    let tree = renderStatefulBoard(runtime, 'en')
    assert.equal(byClass(tree, 'dsh-tb-stop').length, 1, 'the running Session card offers Stop work')
    byClass(tree, 'dsh-tb-details')[0].props.onClick()
    tree = renderStatefulBoard(runtime, 'en')

    const dict = LOCALE_DICTIONARIES.en
    assert.equal(textOf(byClass(tree, 'dsh-tb-title')[0]), 'Session One')
    assert.ok(textOf(tree).includes(dict['session.tasks.title']))
    assert.ok(textOf(tree).includes(dict['session.tasks.hint']))
    assert.equal(byClass(tree, 'dsh-tb-column-title').length, 3)
    assert.equal(byClass(tree, 'dsh-tb-card').length, 4)
    assert.equal(byClass(tree, 'dsh-tb-details').length, 4)
    assert.equal(byClass(tree, 'dsh-tb-stop').length, 0, 'todo_write task cards no longer offer Stop work')
    assert.ok(textOf(byClass(tree, 'dsh-tb-back')[0]).includes(dict['session.back']))

    // Pending task, running task, done task, failed task: the running one is second.
    byClass(tree, 'dsh-tb-details')[1].props.onClick()
    tree = renderStatefulBoard(runtime, 'en')
    assert.equal(textOf(byClass(tree, 'dsh-tb-title')[0]), 'Running task')
    assert.ok(textOf(tree).includes(dict['activity.title']), 'detailed agent work heading')
    assert.ok(textOf(tree).includes(dict['activity.state.working']), 'detailed agent state')
    assert.ok(textOf(byClass(tree, 'dsh-tb-back')[0]).includes(dict['task.back']), 'task back label')
    assert.equal(byClass(tree, 'dsh-tb-column-title').length, 0, 'no task columns on a task detail')

    byClass(tree, 'dsh-tb-back')[0].props.onClick()
    tree = renderStatefulBoard(runtime, 'en')
    assert.equal(byClass(tree, 'dsh-tb-column-title').length, 3, 'back returns to the Session tasks')
  } finally {
    hookRuntime = null
  }
})

test('the Session title opens the Session itself while Details drills into the board', () => {
  const runtime = { cursor: 0, values: [] }
  const opened = []
  hookRuntime = runtime
  try {
    let tree = renderStatefulBoard(runtime, 'en', { openSession: id => opened.push(id) })
    byClass(tree, 'dsh-tb-session-open')[0].props.onClick()
    assert.deepEqual(opened, ['s1'], 'the Session title opens the real Session')
    tree = renderStatefulBoard(runtime, 'en', { openSession: id => opened.push(id) })
    assert.equal(byClass(tree, 'dsh-tb-session-card').length, 1, 'the title does not drill into the board')

    byClass(tree, 'dsh-tb-details')[0].props.onClick()
    tree = renderStatefulBoard(runtime, 'en', { openSession: id => opened.push(id) })
    assert.equal(textOf(byClass(tree, 'dsh-tb-title')[0]), 'Session One')
    assert.equal(byClass(tree, 'dsh-tb-card').length, 4, 'Details opened the Session todo_write board')
  } finally {
    hookRuntime = null
  }
})

test('a Session without a todo_write plan opens the detailed agent work in every locale', () => {
  const activity = {
    updatedAt: 100,
    phase: 'thinking',
    phaseSince: 100,
    turn: 2,
    step: 3,
    items: [
      { kind: 'thought', at: 90, text: 'Reading the task' },
      {
        kind: 'tool', at: 95, callId: 'c1', name: 'bash', args: 'ls -la',
        status: 'done', endedAt: 98, durationMs: 5000, result: 'Tool output preview',
      },
    ],
    outcome: { kind: 'completed', at: 80 },
  }
  const activitySessions = {
    phase: 'ready',
    byId: {
      s1: {
        id: 's1',
        displayTitle: 'Session One',
        running: true,
        projectionValues: { taskBoardActivity: activity, agentPreset: 'cordis' },
      },
    },
    projectionsBySession: {},
  }
  for (const locale of OFFICIAL_LOCALES) {
    const dict = LOCALE_DICTIONARIES[locale]
    const runtime = { cursor: 0, values: [] }
    hookRuntime = runtime
    try {
      let tree = renderStatefulBoard(runtime, locale, { sessions: activitySessions })
      assert.ok(textOf(tree).includes(dict['sessions.noTask']), `${locale}: no todo_write task in progress`)
      byClass(tree, 'dsh-tb-details')[0].props.onClick()
      tree = renderStatefulBoard(runtime, locale, { sessions: activitySessions })
      const text = textOf(tree)

      assert.equal(textOf(byClass(tree, 'dsh-tb-title')[0]), 'Session One', `${locale}: session title`)
      assert.ok(text.includes(dict['activity.title']), `${locale}: activity title`)
      assert.ok(text.includes(dict['activity.state.thinking']), `${locale}: thinking state`)
      assert.ok(text.includes(dict['activity.item.thought']), `${locale}: thought item`)
      assert.ok(text.includes(dict['activity.item.done']), `${locale}: tool done state`)
      assert.ok(text.includes('Tool output preview'), `${locale}: tool result preview`)
      assert.ok(
        text.includes(interpolate(dict['elapsed.seconds'], { seconds: 5 })),
        `${locale}: tool duration`,
      )
      assert.ok(text.includes(dict['activity.steps'].replace('{count}', '2')), `${locale}: work item count`)
      assert.ok(text.includes(dict['board.noPlan.text']), `${locale}: no-plan explanation`)
      assert.ok(!text.includes(dict['board.empty.title']), `${locale}: no false empty state`)
      assert.ok(
        text.includes(interpolate(dict['activity.step'], { turn: 2, step: 3 })),
        `${locale}: turn and step`,
      )
      const cards = byClass(tree, 'dsh-tb-activity-card')
      assert.equal(cards.length, 1, `${locale}: one activity card`)
      assert.equal(cards[0].props['data-activity-state'], 'thinking', `${locale}: activity state`)
      assert.equal(byClass(tree, 'dsh-tb-activity-item').length, 2, `${locale}: two activity items`)
      assert.equal(byClass(tree, 'dsh-tb-activity-details')[0].props.open, true, `${locale}: details expanded`)
      assert.equal(
        byClass(tree, 'dsh-tb-activity-detail')[0].props['aria-label'],
        dict['activity.aria'],
        `${locale}: activity aria label`,
      )
      assert.equal(byClass(tree, 'dsh-tb-column-title').length, 0, `${locale}: no task columns`)
      assert.ok(textOf(byClass(tree, 'dsh-tb-back')[0]).includes(dict['session.back']), `${locale}: back label`)
    } finally {
      hookRuntime = null
    }
  }
})

test('subagents of the Session are listed with their own detailed work', () => {
  const mainActivity = {
    updatedAt: 200,
    phase: 'tool',
    phaseSince: 200,
    turn: 1,
    step: 2,
    items: [{ kind: 'tool', at: 200, callId: 'c1', name: 'bash', args: 'ls', status: 'running' }],
    outcome: null,
  }
  const subActivity = {
    updatedAt: 190,
    phase: 'thinking',
    phaseSince: 190,
    turn: 1,
    step: 1,
    items: [{ kind: 'thought', at: 190, text: 'Subagent reasoning' }],
    outcome: null,
  }
  const nestedActivity = {
    updatedAt: 185,
    phase: 'idle',
    phaseSince: 185,
    turn: 1,
    step: null,
    items: [{ kind: 'answer', at: 185, text: 'Nested answer' }],
    outcome: { kind: 'completed', at: 185 },
  }
  const sessions = {
    phase: 'ready',
    byId: {
      s1: {
        id: 's1', displayTitle: 'Parent session', running: true,
        projectionValues: {
          taskBoardActivity: mainActivity,
          agentPreset: 'cordis',
          subagentCatalog: [{ id: 'sub1', mode: 'continuable', label: 'Worker agent' }],
        },
      },
      sub1: {
        id: 'sub1', displayTitle: 'Worker agent', running: true,
        projectionValues: {
          taskBoardActivity: subActivity,
          agentPreset: 'standard',
          subagentCatalog: [{ id: 'sub2', mode: 'continuable', label: 'Nested worker' }],
        },
      },
      sub2: {
        id: 'sub2', displayTitle: 'Nested worker', running: false,
        projectionValues: { taskBoardActivity: nestedActivity, agentPreset: 'standard' },
      },
    },
    projectionsBySession: {},
  }
  const runtime = { cursor: 0, values: [] }
  hookRuntime = runtime
  try {
    let tree = renderStatefulBoard(runtime, 'en', { sessions })
    byClass(tree, 'dsh-tb-details')[0].props.onClick()
    tree = renderStatefulBoard(runtime, 'en', { sessions })
    const dict = LOCALE_DICTIONARIES.en
    assert.ok(textOf(tree).includes(dict['activity.subagents']), 'subagents heading')
    assert.equal(byClass(tree, 'dsh-tb-subagents')[0].props['aria-label'], dict['activity.subagents'])
    assert.equal(byClass(tree, 'dsh-tb-subagents')[0].children.length > 0, true)
    const cards = byClass(tree, 'dsh-tb-activity-card')
    assert.equal(cards.length, 3, 'the parent, its subagent, and the nested subagent have activity cards')
    assert.ok(textOf(tree).includes('Subagent reasoning'), 'subagent reasoning preview')
    assert.ok(textOf(tree).includes('Worker agent'), 'subagent catalog label')
    assert.ok(textOf(tree).includes('Nested worker'), 'nested subagent catalog label')
    assert.ok(textOf(tree).includes('Nested answer'), 'nested subagent work')
  } finally {
    hookRuntime = null
  }
})

test('stop notice and stop error follow the current t seat without another action', async () => {
  const noticeRuntime = { cursor: 0, values: [] }
  hookRuntime = noticeRuntime
  try {
    const stopCalls = []
    const recordStop = async (...args) => { stopCalls.push(args) }
    let tree = renderStatefulBoard(noticeRuntime, 'en', { stopTask: recordStop })
    assert.ok(byClass(tree, 'dsh-tb-stop')[0], 'the running Session card exposes its stop button')
    await byClass(tree, 'dsh-tb-stop')[0].props.onClick()
    assert.deepEqual(stopCalls, [['s1']], 'Stop work sends only the Session id, no todo_write task text')
    assert.ok(textOf(renderStatefulBoard(noticeRuntime, 'en', { stopTask: async () => {} }))
      .includes('Work in session “Session One” stopped. Reason: stopped by the user.'))
    assert.ok(textOf(renderStatefulBoard(noticeRuntime, 'de', { stopTask: async () => {} }))
      .includes('Arbeit der Sitzung „Session One“ gestoppt. Grund: vom Benutzer gestoppt.'))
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
    let tree = renderStatefulBoard(errorRuntime, 'en', { stopTask: failingStop })
    await byClass(tree, 'dsh-tb-stop')[0].props.onClick()
    const english = textOf(renderStatefulBoard(errorRuntime, 'en', { stopTask: failingStop }))
    assert.ok(english.includes('Could not stop the work: The task was not found in this session’s current plan.'))
    const french = textOf(renderStatefulBoard(errorRuntime, 'fr', { stopTask: failingStop }))
    assert.ok(french.includes('Impossible d’arrêter le travail : La tâche est introuvable dans le plan actuel de cette session.'))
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
        running: true,
        projectionValues: { taskBoard: specialBoard, agentPreset: 'cordis' },
      },
    },
  }
  for (const locale of OFFICIAL_LOCALES) {
    const runtime = { cursor: 0, values: [] }
    hookRuntime = runtime
    try {
      let tree = renderStatefulBoard(runtime, locale, { sessions: specialSessions })
      byClass(tree, 'dsh-tb-details')[0].props.onClick()
      tree = renderStatefulBoard(runtime, locale, { sessions: specialSessions })
      const text = textOf(tree)
      assert.ok(text.includes(LOCALE_DICTIONARIES[locale]['task.reason.stoppedByUser']), `${locale}: user stop reason`)
      assert.ok(text.includes(LOCALE_DICTIONARIES[locale]['task.reason.turnFailed']), `${locale}: turn failure reason`)
      assert.ok(!text.includes('прекращена пользователем') || locale === 'ru', `${locale}: stored reason was translated`)
    } finally {
      hookRuntime = null
    }
  }
})

test('the board splits Sessions into planned, running and completed columns', () => {
  const activeActivity = {
    updatedAt: 100, phase: 'thinking', phaseSince: 100, turn: 1, step: 1, items: [], outcome: null,
  }
  const finishedActivity = {
    updatedAt: 50, phase: 'idle', phaseSince: 50, turn: 1, step: null, items: [],
    outcome: { kind: 'completed', at: 50 },
  }
  const failedActivity = {
    updatedAt: 40, phase: 'idle', phaseSince: 40, turn: 1, step: null, items: [],
    outcome: { kind: 'error', at: 40, message: 'boom' },
  }
  const activePlan = {
    updatedAt: 100,
    tasks: [
      { content: 'Current plan task', status: 'in_progress', updatedAt: 100 },
      { content: 'Later plan task', status: 'pending', updatedAt: 100 },
    ],
  }
  const pendingPlan = {
    updatedAt: 70,
    tasks: [
      { content: 'Planned task', status: 'pending', updatedAt: 70 },
      { content: 'Previously done task', status: 'completed', updatedAt: 60 },
    ],
  }
  const sessions = {
    phase: 'ready',
    byId: {
      s1: {
        id: 's1', displayTitle: 'Active session', running: true,
        projectionValues: { taskBoardActivity: activeActivity, taskBoard: activePlan },
      },
      s2: {
        id: 's2', displayTitle: 'Waiting session', running: true,
        projectionValues: { taskBoardActivity: activeActivity },
      },
      s3: {
        id: 's3', displayTitle: 'Finished session', running: false,
        projectionValues: { taskBoardActivity: finishedActivity },
      },
      s4: {
        id: 's4', displayTitle: 'Planned session', running: false,
        projectionValues: { taskBoard: pendingPlan },
      },
      s5: {
        id: 's5', displayTitle: 'Failed session', running: false,
        projectionValues: { taskBoardActivity: failedActivity },
      },
      s6: {
        id: 's6', displayTitle: 'Idle session without work', running: false,
        projectionValues: {},
      },
    },
    projectionsBySession: {},
  }
  const manyWorkspace = { workspaceId: 'w1', sessionIds: ['s1', 's2', 's3', 's4', 's5', 's6'] }
  const manyWorkspaceState = { ...workspaceState, items: [manyWorkspace] }
  const statuses = new Map([['s2', { running: true, pendingInteraction: { kind: 'question' } }]])
  const tree = expand(TaskBoard({
    useSessions: select => select(sessions),
    useWorkspaces: select => select(manyWorkspaceState),
    useSessionStatus: select => select(statuses),
    openSession: () => {},
    refresh: async () => {},
    tracker,
    stopTask: async () => {},
    t: translatorFor('en'),
  }))
  const text = textOf(tree)
  const columns = byClass(tree, 'dsh-tb-session-column')
  const column = key => columns.find(column => column.props.className.includes(`is-${key}`))
  const countOf = key => textOf(byClass(column(key), 'dsh-tb-count')[0])
  assert.equal(columns.length, 3)
  assert.equal(countOf('planned'), '1')
  assert.equal(countOf('running'), '2')
  assert.equal(countOf('done'), '2')
  assert.equal(byClass(tree, 'dsh-tb-session-card').length, 5)
  assert.equal(byClass(tree, 'dsh-tb-stop').length, 2, 'only Running Session cards offer Stop work')
  assert.ok(text.includes('Active session'))
  assert.ok(text.includes('Waiting session'))
  assert.ok(text.includes('Planned session'))
  assert.ok(text.includes('Finished session'))
  assert.ok(text.includes('Failed session'))
  assert.ok(!text.includes('Idle session without work'))
  const plannedText = textOf(column('planned'))
  assert.ok(plannedText.includes('Planned task'))
  assert.ok(plannedText.includes(LOCALE_DICTIONARIES.en['sessions.planTasks']))
  assert.ok(!plannedText.includes('Previously done task'))
  assert.ok(plannedText.includes(LOCALE_DICTIONARIES.en['activity.state.idle']))
  const runningText = textOf(column('running'))
  assert.ok(runningText.includes('Current plan task'))
  assert.ok(!runningText.includes('Later plan task'))
  assert.ok(runningText.includes(LOCALE_DICTIONARIES.en['sessions.noTask']))
  const doneText = textOf(column('done'))
  assert.ok(doneText.includes(LOCALE_DICTIONARIES.en['activity.state.completed']))
  assert.ok(doneText.includes(LOCALE_DICTIONARIES.en['activity.state.failed']))
  assert.ok(doneText.includes('boom'))
  assert.ok(text.includes(LOCALE_DICTIONARIES.en['activity.state.thinking']))
  assert.ok(text.includes(LOCALE_DICTIONARIES.en['activity.state.waiting']))
})

test('an empty Session board explains that Sessions without work are omitted', () => {
  const sessions = {
    phase: 'ready',
    byId: {
      s1: {
        id: 's1', displayTitle: 'New empty Session', running: false, projectionValues: {},
      },
    },
    projectionsBySession: {},
  }
  const tree = expand(TaskBoard({
    useSessions: select => select(sessions),
    useWorkspaces: select => select(workspaceState),
    useSessionStatus: select => select(new Map()),
    openSession: () => {},
    refresh: async () => {},
    tracker,
    stopTask: async () => {},
    t: translatorFor('en'),
  }))
  const text = textOf(tree)
  assert.ok(text.includes(LOCALE_DICTIONARIES.en['sessions.empty.title']))
  assert.ok(text.includes(LOCALE_DICTIONARIES.en['sessions.empty.text']))
  assert.equal(byClass(tree, 'dsh-tb-session-column').length, 0)
  assert.equal(byClass(tree, 'dsh-tb-session-card').length, 0)
})

test('a finished plan without a recorded turn outcome is not shown as Idle', () => {
  const sessions = {
    phase: 'ready',
    byId: {
      s1: {
        id: 's1', displayTitle: 'Finished plan', running: false,
        projectionValues: {
          taskBoard: {
            updatedAt: 10,
            tasks: [
              { content: 'Done task', status: 'completed', updatedAt: 10 },
              { content: 'Failed task', status: 'failed', updatedAt: 10 },
            ],
          },
        },
      },
    },
    projectionsBySession: {},
  }
  const tree = expand(TaskBoard({
    useSessions: select => select(sessions),
    useWorkspaces: select => select(workspaceState),
    useSessionStatus: select => select(new Map()),
    openSession: () => {},
    refresh: async () => {},
    tracker,
    stopTask: async () => {},
    t: translatorFor('en'),
  }))
  const text = textOf(tree)
  assert.equal(byClass(tree, 'dsh-tb-session-card').length, 1)
  assert.equal(
    byClass(tree, 'dsh-tb-session-card')[0].props['data-activity-state'],
    'finished',
  )
  assert.ok(text.includes(LOCALE_DICTIONARIES.en['activity.state.finished']))
  assert.ok(!text.includes(LOCALE_DICTIONARIES.en['activity.state.idle']))
  const doneColumn = byClass(tree, 'dsh-tb-session-column').find(column =>
    column.props.className.includes('is-done'))
  assert.equal(textOf(byClass(doneColumn, 'dsh-tb-count')[0]), '1')
})

test('projection warnings ignore hidden side and subagent Sessions', () => {
  const projectWorkspace = {
    workspaceId: 'w1', path: '/tmp/w1', title: 'Workspace One',
    sessionIds: ['main', 'side', 'subagent'],
  }
  const projectWorkspaceState = { ...workspaceState, items: [projectWorkspace] }
  const sessions = {
    phase: 'ready',
    byId: {
      main: { id: 'main', displayTitle: 'Main Session', running: true, projectionValues: {} },
      side: {
        id: 'side', displayTitle: 'Side Session', running: false, origin: 'side', projectionValues: {},
      },
      subagent: {
        id: 'subagent', displayTitle: 'Subagent Session', running: false,
        origin: 'subagent', projectionValues: {},
      },
    },
    projectionsBySession: {
      side: { state: 'error', error: null },
      subagent: { state: 'error', error: null },
    },
  }
  const render = () => expand(TaskBoard({
    useSessions: select => select(sessions),
    useWorkspaces: select => select(projectWorkspaceState),
    useSessionStatus: select => select(new Map()),
    openSession: () => {},
    refresh: async () => {},
    tracker,
    stopTask: async () => {},
    t: translatorFor('en'),
  }))
  const hiddenOnly = textOf(render())
  assert.ok(!hiddenOnly.includes(interpolate(
    LOCALE_DICTIONARIES.en['board.projectionIssues'], { count: 2 })))
  sessions.projectionsBySession = { main: { state: 'error', error: null } }
  const visible = textOf(render())
  assert.ok(visible.includes(interpolate(
    LOCALE_DICTIONARIES.en['board.projectionIssues'], { count: 1 })))
})
