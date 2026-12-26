import assert from 'node:assert/strict'
import test from 'node:test'
import {
  STOP_COMMAND_NAME,
  USER_STOP_REASON,
  applyTaskBoardEvent,
  initialTaskBoard,
  parseTaskBoard,
  planTaskStop,
  subagentDescendants,
  viewTaskBoard,
} from '../index.js'

const write = (todos, time = 100) => ({
  type: 'todo/write', time, data: { todos },
})
const turnEnd = (reason, time = 200) => ({
  type: 'turn/end', time, data: { turn: 1, reason },
})
const commandRun = (name, args, time = 300) => ({
  type: 'command/run', time, data: { commandId: 'cmd-1', name, args, source: { kind: 'user' } },
})

test('initial state is empty', () => {
  assert.deepEqual(initialTaskBoard(), { tasks: [], updatedAt: 0 })
})

test('todo/write replaces the whole list with all three statuses', () => {
  const state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: '  Изучить код  ', status: 'completed' },
    { content: 'Сделать плагин', status: 'in_progress' },
    { content: 'Проверить работу', status: 'pending' },
  ]))
  assert.deepEqual(state.tasks, [
    { content: 'Изучить код', status: 'completed', updatedAt: 100 },
    { content: 'Сделать плагин', status: 'in_progress', updatedAt: 100 },
    { content: 'Проверить работу', status: 'pending', updatedAt: 100 },
  ])
})

test('an error turn ends only in-progress tasks and records the reason', () => {
  const before = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Готово', status: 'completed' },
    { content: 'В работе', status: 'in_progress' },
    { content: 'В очереди', status: 'pending' },
    { content: 'Параллельно', status: 'in_progress' },
  ]))
  const after = applyTaskBoardEvent(before, turnEnd({
    kind: 'error', error: { message: '  Provider failed  ', code: 'x' },
  }, 250))
  assert.equal(after.tasks[0].status, 'completed')
  assert.equal(after.tasks[1].status, 'failed')
  assert.equal(after.tasks[1].error, 'Provider failed')
  assert.equal(after.tasks[1].updatedAt, 250)
  assert.equal(after.tasks[2].status, 'pending')
  assert.equal(after.tasks[2].error, undefined)
  assert.equal(after.tasks[3].status, 'failed')
  assert.equal(after.updatedAt, 250)
})

test('successful, aborted, and other end reasons leave state untouched', () => {
  const state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'В работе', status: 'in_progress' },
  ]))
  for (const reason of [
    { kind: 'completed' },
    { kind: 'aborted', reason: { kind: 'user' } },
    { kind: 'interrupted' },
  ]) {
    assert.equal(applyTaskBoardEvent(state, turnEnd(reason)), state)
  }
})

test('an error with no active task leaves the state reference untouched', () => {
  const state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Готово', status: 'completed' },
    { content: 'Потом', status: 'pending' },
  ]))
  assert.equal(applyTaskBoardEvent(state, turnEnd({
    kind: 'error', error: { message: 'boom', code: 'x' },
  })), state)
})

test('a later todo/write clears a prior failure and can complete the task', () => {
  let state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Сделать', status: 'in_progress' },
  ]))
  state = applyTaskBoardEvent(state, turnEnd({
    kind: 'error', error: { message: 'boom', code: 'x' },
  }, 200))
  assert.equal(state.tasks[0].status, 'failed')
  const replaced = applyTaskBoardEvent(state, write([
    { content: 'Сделать', status: 'completed' },
  ], 300))
  assert.deepEqual(replaced, {
    tasks: [{ content: 'Сделать', status: 'completed', updatedAt: 300 }],
    updatedAt: 300,
  })
})

test('other session events keep the same reference', () => {
  const state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'В работе', status: 'in_progress' },
  ]))
  for (const event of [
    { type: 'turn/start', time: 101, data: { turn: 2 } },
    { type: 'assistant/message', time: 102, data: {} },
    { type: 'tool/result', time: 103, data: {} },
  ]) {
    assert.equal(applyTaskBoardEvent(state, event), state)
  }
})

test('missing error message gets a readable Russian fallback', () => {
  const state = applyTaskBoardEvent(
    applyTaskBoardEvent(initialTaskBoard(), write([{ content: 'Задача', status: 'in_progress' }])),
    turnEnd({ kind: 'error', error: {} }),
  )
  assert.equal(state.tasks[0].error, 'Ход выполнения завершился с ошибкой')
})

test('malformed todo items are ignored instead of corrupting the projection', () => {
  const state = applyTaskBoardEvent(initialTaskBoard(), write([
    null,
    { content: '', status: 'pending' },
    { content: 'Дубликат', status: 'pending' },
    { content: 'Дубликат', status: 'completed' },
    { content: 'Неверный статус', status: 'blocked' },
    { content: 'Корректная', status: 'in_progress' },
  ]))
  assert.deepEqual(state.tasks, [
    { content: 'Дубликат', status: 'pending', updatedAt: 100 },
    { content: 'Корректная', status: 'in_progress', updatedAt: 100 },
  ])
})

test('schema accepts a valid state and returns the same reference', () => {
  const state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'В работе', status: 'in_progress' },
  ]))
  assert.equal(parseTaskBoard(state), state)
  assert.equal(viewTaskBoard(state), state)
})

test('schema rejects malformed persisted state', () => {
  assert.throws(() => parseTaskBoard(null), /expected an object/)
  assert.throws(() => parseTaskBoard({ tasks: [], updatedAt: 'x' }), /updatedAt/)
  assert.throws(() => parseTaskBoard({ tasks: {}, updatedAt: 0 }), /tasks must be an array/)
  assert.throws(() => parseTaskBoard({
    tasks: [{ content: '', status: 'pending', updatedAt: 1 }], updatedAt: 1,
  }), /content/)
  assert.throws(() => parseTaskBoard({
    tasks: [{ content: 'x', status: 'weird', updatedAt: 1 }], updatedAt: 1,
  }), /status/)
  assert.throws(() => parseTaskBoard({
    tasks: [{ content: 'x', status: 'pending', updatedAt: 1, error: 42 }], updatedAt: 1,
  }), /error/)
})

test('error messages are bounded before entering the summary payload', () => {
  let state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Задача', status: 'in_progress' },
  ]))
  state = applyTaskBoardEvent(state, turnEnd({
    kind: 'error', error: { message: 'x'.repeat(2000), code: 'x' },
  }))
  assert.equal(state.tasks[0].error.length, 500)
})

test('only a stop command for an in-progress task leaves a transient marker', () => {
  const state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Ждёт', status: 'pending' },
    { content: 'Делается', status: 'in_progress' },
    { content: 'Уже готово', status: 'completed' },
    { content: 'Упало', status: 'failed', updatedAt: 90, error: 'boom' },
  ]))

  assert.equal(applyTaskBoardEvent(state, commandRun('goal', 'Делается')), state)
  assert.equal(applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, 'Ждёт')), state)
  assert.equal(applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, 'Уже готово')), state)
  assert.equal(applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, 'Упало')), state)
  assert.equal(applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, 'Нет такой')), state)

  const marked = applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, '  Делается  '))
  assert.equal(marked.pendingUserStop, 'Делается')
  assert.equal(parseTaskBoard(marked), marked)
  assert.deepEqual(viewTaskBoard(marked), { tasks: marked.tasks, updatedAt: marked.updatedAt })
  assert.equal(viewTaskBoard(marked).pendingUserStop, undefined)
  assert.equal('pendingUserStop' in viewTaskBoard(marked), false)

  // The Session-card Stop action sends the command without a task text. The
  // fold then selects the last in-progress task, like the Host handler does.
  const autoMarked = applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, '  '))
  assert.equal(autoMarked.pendingUserStop, 'Делается')
  assert.equal(parseTaskBoard(autoMarked), autoMarked)
})

test('an empty stop command targets the last of several in-progress tasks', () => {
  const state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Первая', status: 'in_progress' },
    { content: 'Вторая', status: 'in_progress' },
    { content: 'Потом', status: 'pending' },
  ]))
  const marked = applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, ''))
  assert.equal(marked.pendingUserStop, 'Вторая')
  const after = applyTaskBoardEvent(marked, write(planTaskStop(state, 'Вторая').todos, 301))
  assert.deepEqual(after.tasks.map(task => [task.content, task.status]), [
    ['Первая', 'failed'],
    ['Вторая', 'failed'],
  ])
})

test('the stop replacement fails the target, keeps earlier failures, and drops every later task', () => {
  let state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Готово', status: 'completed' },
    { content: 'Старая ошибка', status: 'in_progress' },
    { content: 'Делаю', status: 'in_progress' },
    { content: 'Следующая', status: 'pending' },
    { content: 'Последняя', status: 'pending' },
  ], 100))
  // Make one earlier task failed without changing the list. Then exercise the
  // stop marker on a state where an error and an active task coexist.
  state = {
    ...state,
    tasks: state.tasks.map(task => task.content === 'Старая ошибка'
      ? { ...task, status: 'failed', updatedAt: 150, error: 'старая причина' }
      : task),
    updatedAt: 150,
  }
  state = applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, 'Делаю', 300))
  state = applyTaskBoardEvent(state, write([
    { content: 'Готово', status: 'completed' },
    { content: 'Старая ошибка', status: 'in_progress' },
    { content: 'Делаю', status: 'completed' },
  ], 301))

  assert.equal(state.pendingUserStop, undefined)
  assert.deepEqual(state, {
    updatedAt: 301,
    tasks: [
      { content: 'Готово', status: 'completed', updatedAt: 301 },
      { content: 'Старая ошибка', status: 'failed', updatedAt: 150, error: 'старая причина' },
      {
        content: 'Делаю',
        status: 'failed',
        updatedAt: 301,
        error: USER_STOP_REASON,
      },
    ],
  })
  assert.equal(state.tasks.some(task => task.content === 'Следующая'), false)
  assert.equal(state.tasks.some(task => task.content === 'Последняя'), false)
  assert.equal(applyTaskBoardEvent(state, {
    type: 'command/done', time: 302,
    data: { commandId: 'cmd-1', kind: 'success' },
  }), state)
})

test('stopping one of several in-progress tasks also stops the other active task', () => {
  let state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Параллельно', status: 'in_progress' },
    { content: 'Выбрано', status: 'in_progress' },
    { content: 'Позже', status: 'pending' },
  ], 100))
  const plan = planTaskStop(state, 'Выбрано')
  assert.deepEqual(plan.todos, [
    { content: 'Параллельно', status: 'in_progress' },
    { content: 'Выбрано', status: 'completed' },
  ])
  state = applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, 'Выбрано', 300))
  state = applyTaskBoardEvent(state, write(plan.todos, 301))
  assert.deepEqual(state.tasks, [
    {
      content: 'Параллельно',
      status: 'failed',
      updatedAt: 301,
      error: USER_STOP_REASON,
    },
    {
      content: 'Выбрано',
      status: 'failed',
      updatedAt: 301,
      error: USER_STOP_REASON,
    },
  ])
  assert.equal(state.tasks.some(task => task.status === 'in_progress'), false)
  assert.equal(state.tasks.some(task => task.content === 'Позже'), false)
})

test('a normal todo/write clears a prior failure and starts without a stop marker', () => {
  let state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Готово', status: 'completed' },
    { content: 'Делаю', status: 'in_progress' },
  ]))
  state = applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, 'Делаю'))
  state = applyTaskBoardEvent(state, write([
    { content: 'Готово', status: 'completed' },
    { content: 'Делаю', status: 'completed' },
  ], 301))
  const replaced = applyTaskBoardEvent(state, write([
    { content: 'Готово', status: 'completed' },
    { content: 'Делаю', status: 'pending' },
  ], 400))
  assert.equal(replaced.pendingUserStop, undefined)
  assert.equal(replaced.tasks[1].status, 'pending')
  assert.equal(replaced.tasks[1].error, undefined)
})

test('planTaskStop writes the prefix, completes the target, and omits everything after it', () => {
  const board = {
    updatedAt: 1,
    tasks: [
      { content: 'Ждёт', status: 'pending', updatedAt: 1 },
      { content: 'Делается', status: 'in_progress', updatedAt: 1 },
      { content: 'Упало', status: 'failed', updatedAt: 1, error: 'boom' },
      { content: 'Готово', status: 'completed', updatedAt: 1 },
    ],
  }
  const plan = planTaskStop(board, '  Делается  ')
  assert.equal(plan.kind, 'success')
  assert.deepEqual(plan.todos, [
    { content: 'Ждёт', status: 'pending' },
    { content: 'Делается', status: 'completed' },
  ])
  assert.equal(plan.todos.some(task => task.content === 'Упало'), false)
  assert.equal(plan.todos.some(task => task.content === 'Готово'), false)
})

test('planTaskStop carries earlier failed tasks through todo statuses for the marker', () => {
  const board = {
    updatedAt: 1,
    tasks: [
      { content: 'Старая ошибка', status: 'failed', updatedAt: 1, error: 'boom' },
      { content: 'Делается', status: 'in_progress', updatedAt: 1 },
      { content: 'Потом', status: 'pending', updatedAt: 1 },
    ],
  }
  const plan = planTaskStop(board, 'Делается')
  assert.deepEqual(plan.todos, [
    { content: 'Старая ошибка', status: 'in_progress' },
    { content: 'Делается', status: 'completed' },
  ])
})

test('planTaskStop rejects every status except in_progress and gives explicit misses', () => {
  const board = {
    updatedAt: 1,
    tasks: [
      { content: 'Ждёт', status: 'pending', updatedAt: 1 },
      { content: 'Готово', status: 'completed', updatedAt: 1 },
      { content: 'Упало', status: 'failed', updatedAt: 1, error: 'boom' },
    ],
  }
  for (const task of board.tasks) {
    const result = planTaskStop(board, task.content)
    assert.equal(result.kind, 'error')
    assert.match(result.text, /только выполняющуюся/)
    assert.equal(result.todos, undefined)
  }
  assert.equal(planTaskStop(board, 'Нет такой').kind, 'error')
  assert.equal(planTaskStop(board, '   ').kind, 'error')
})

test('schema accepts a valid stop marker and rejects malformed or orphaned markers', () => {
  let state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Задача', status: 'in_progress' },
  ]))
  state = applyTaskBoardEvent(state, commandRun(STOP_COMMAND_NAME, 'Задача'))
  assert.equal(parseTaskBoard(state), state)
  assert.throws(() => parseTaskBoard({
    tasks: [{ content: 'Задача', status: 'in_progress', updatedAt: 1 }],
    updatedAt: 1,
    pendingUserStop: 'Другая',
  }), /pendingUserStop must name an in-progress task/)
  assert.throws(() => parseTaskBoard({
    tasks: [{ content: 'Задача', status: 'pending', updatedAt: 1 }],
    updatedAt: 1,
    pendingUserStop: 'Задача',
  }), /pendingUserStop must name an in-progress task/)
  assert.throws(() => parseTaskBoard({
    tasks: [{ content: 'Задача', status: 'in_progress', updatedAt: 1 }],
    updatedAt: 1,
    pendingUserStop: 1,
  }), /pendingUserStop must be a non-empty string/)
})

test('subagentDescendants returns the live nested tree and excludes the root and Other agents', () => {
  const root = { id: 'root', session: { header: {} } }
  const child = { id: 'child', session: { header: { origin: 'subagent', parentSession: 'root' } } }
  const grandchild = { id: 'grandchild', session: { header: { origin: 'subagent', parentSession: 'child' } } }
  const other = { id: 'other', session: { header: {} } }
  const otherChild = { id: 'other-child', session: { header: { origin: 'subagent', parentSession: 'other' } } }
  assert.deepEqual(
    subagentDescendants([grandchild, otherChild, root, child, other], 'root').map(agent => agent.id).sort(),
    ['child', 'grandchild'],
  )
})

test('apply registers version 3 and a stop command that cancels a running in-progress task', async () => {
  const definitions = new Map()
  let command
  const cleanups = []
  let preStep
  let state = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Готово', status: 'completed' },
    { content: 'Делается', status: 'in_progress' },
    { content: 'Потом', status: 'pending' },
  ], 100))
  const boardHandle = { stateOf: () => state }
  const appended = []
  const cancelled = []
  let status = 'running'
  const agent = {
    id: 'session-1',
    get status() { return status },
    session: {
      header: {},
      append: (...args) => appended.push(args),
    },
    cancel: (...args) => cancelled.push(args),
  }
  const child = {
    id: 'child-1',
    status: 'idle',
    session: { header: { origin: 'subagent', parentSession: 'session-1' } },
    cancel: (...args) => cancelled.push(['child', ...args]),
  }
  const grandchild = {
    id: 'child-2',
    status: 'idle',
    session: { header: { origin: 'subagent', parentSession: 'child-1' } },
    cancel: (...args) => cancelled.push(['grandchild', ...args]),
  }
  let liveAgents = [agent, child, grandchild]
  const ctx = {
    sessionProjections: {
      async register(value) {
        definitions.set(value.key, value)
        return boardHandle
      },
    },
    commands: {
      register(value) {
        command = value
        const dispose = () => {}
        cleanups.push(dispose)
        return dispose
      },
    },
    agents: { list: () => liveAgents },
    on(name, callback) {
      if (name === 'agent/pre-step') preStep = callback
      return () => {}
    },
    effect(callback) {
      const cleanup = callback()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
  }
  const { apply } = await import('../index.js')
  await apply(ctx)
  const definition = definitions.get('taskBoard')
  assert.equal(definition.key, 'taskBoard')
  assert.equal(definition.stateVersion, 3)
  assert.equal(definition.wire.summary, true)
  const activityDefinition = definitions.get('taskBoardActivity')
  assert.equal(activityDefinition.key, 'taskBoardActivity')
  assert.equal(activityDefinition.stateVersion, 1)
  assert.equal(activityDefinition.wire.summary, true)
  assert.equal(typeof activityDefinition.init, 'function')
  assert.equal(typeof activityDefinition.apply, 'function')
  assert.equal(typeof activityDefinition.wire.view, 'function')
  assert.equal(command.name, STOP_COMMAND_NAME)
  assert.equal(typeof command.handler, 'function')
  assert.equal(typeof preStep, 'function')
  let nextCalls = 0
  const next = async () => {
    nextCalls += 1
    return { kind: 'enter', messages: [] }
  }

  let reply = await command.handler({ rawInput: ' Нет такой ', agent })
  assert.equal(reply.kind, 'error')
  assert.equal(appended.length, 0)
  assert.equal(cancelled.length, 0)
  reply = await command.handler({ rawInput: ' Готово ', agent })
  assert.equal(reply.kind, 'error')
  assert.match(reply.text, /только выполняющуюся/)
  assert.equal(appended.length, 0)
  assert.equal(cancelled.length, 0)

  status = 'running'
  reply = await command.handler({ rawInput: ' Делается ', agent })
  assert.equal(reply.kind, 'success')
  assert.deepEqual(appended, [[
    'todo/write',
    {
      todos: [
        { content: 'Готово', status: 'completed' },
        { content: 'Делается', status: 'completed' },
      ],
    },
  ]])
  assert.deepEqual(cancelled, [
    [{ kind: 'user' }, { keepInbox: false }],
    ['child', { kind: 'user' }, { keepInbox: false }],
    ['grandchild', { kind: 'user' }, { keepInbox: false }],
  ])
  // The child was already idle when the command ran, but its activation can
  // still be preparing a settlement. The guard covers the whole stopped tree.
  assert.deepEqual(await preStep({
    agent,
    messages: [{ source: { kind: 'subagent-settled' } }],
  }, next), { kind: 'reject' })
  assert.deepEqual(await preStep({
    agent: child,
    messages: [{ source: { kind: 'subagent-settled' } }],
  }, next), { kind: 'reject' })
  assert.equal(nextCalls, 0)

  // The root turn can finish while its subagent is still working. That tree
  // is still running and must be stoppable; a genuinely idle tree is not.
  appended.length = 0
  cancelled.length = 0
  status = 'idle'
  child.status = 'running'
  reply = await command.handler({ rawInput: ' Делается ', agent })
  assert.equal(reply.kind, 'success')
  assert.equal(appended.length, 1)
  assert.equal(cancelled.length, 3)

  appended.length = 0
  cancelled.length = 0
  child.status = 'idle'
  reply = await command.handler({ rawInput: ' Делается ', agent })
  assert.equal(reply.kind, 'error')
  assert.match(reply.text, /Работа сейчас не выполняется/)
  assert.equal(appended.length, 0)
  assert.equal(cancelled.length, 0)
  assert.equal(liveAgents.length, 3)

  // The Session-card stop action sends no task text. The Host picks the last
  // in-progress task for the plan replacement (if there is one) and cancels
  // the whole running tree; an idle tree still fails without side effects.
  reply = await command.handler({ rawInput: '   ', agent })
  assert.equal(reply.kind, 'error')
  assert.match(reply.text, /Работа сейчас не выполняется/)
  assert.equal(appended.length, 0)
  assert.equal(cancelled.length, 0)
  status = 'running'
  reply = await command.handler({ rawInput: '', agent })
  assert.equal(reply.kind, 'success')
  assert.deepEqual(appended, [[
    'todo/write',
    {
      todos: [
        { content: 'Готово', status: 'completed' },
        { content: 'Делается', status: 'completed' },
      ],
    },
  ]])
  assert.equal(cancelled.length, 3)
  status = 'idle'
  appended.length = 0
  cancelled.length = 0

  // A running Session without an in-progress todo_write task is still
  // stoppable: no plan is rewritten, but the whole tree is cancelled.
  let emptyBoard = applyTaskBoardEvent(initialTaskBoard(), write([
    { content: 'Готово', status: 'completed' },
    { content: 'Потом', status: 'pending' },
  ], 100))
  boardHandle.stateOf = () => emptyBoard
  status = 'running'
  reply = await command.handler({ rawInput: '', agent })
  assert.equal(reply.kind, 'success')
  assert.equal(reply.text, 'Работа сессии остановлена.')
  assert.equal(appended.length, 0)
  assert.equal(cancelled.length, 3)
  status = 'idle'
  boardHandle.stateOf = () => state

  // A non-settlement admission supersedes the guard. It is cleared only for
  // the Session that admitted it, so a nested parent stays guarded.
  await preStep({
    agent,
    messages: [{ source: { kind: 'goal' } }],
  }, next)
  assert.equal(nextCalls, 1)
  assert.deepEqual(await preStep({
    agent,
    messages: [{ source: { kind: 'subagent-settled' } }],
  }, next), { kind: 'enter', messages: [] })
  assert.equal(nextCalls, 2)
  assert.deepEqual(await preStep({
    agent: child,
    messages: [{ source: { kind: 'subagent-settled' } }],
  }, next), { kind: 'reject' })
  assert.equal(nextCalls, 2)
  await preStep({
    agent: child,
    messages: [{ source: { kind: 'user' } }],
  }, next)
  assert.equal(nextCalls, 3)
  await preStep({
    agent: child,
    messages: [{ source: { kind: 'subagent-settled' } }],
  }, next)
  assert.equal(nextCalls, 4)
  for (const cleanup of cleanups) cleanup()
})
