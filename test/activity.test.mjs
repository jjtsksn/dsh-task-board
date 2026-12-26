import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ACTIVITY_CALL_ID_LIMIT,
  ACTIVITY_ERROR_LIMIT,
  ACTIVITY_ITEM_LIMIT,
  ACTIVITY_TOOL_ARGS_LIMIT,
  ACTIVITY_TOOL_NAME_LIMIT,
  ACTIVITY_TOOL_RESULT_LIMIT,
  ACTIVITY_TEXT_LIMIT,
  applyTaskBoardActivityEvent,
  initialTaskBoardActivity,
  parseTaskBoardActivity,
  summarizeToolArguments,
  viewTaskBoardActivity,
} from '../index.js'

const event = (type, time, data = {}) => ({ type, time, data })
const turnStart = (time = 100, turn = 1) => event('turn/start', time, { turn })
const stepStart = (time = 110, turn = 1, step = 1) => event('step/start', time, { turn, step })
const assistant = (time, content) => event('assistant/message', time, {
  turn: 1,
  step: 1,
  message: { role: 'assistant', content },
})
const toolCall = (time, callId, name, args, step = 1) => event('tool/call', time, {
  turn: 1,
  step,
  callId,
  name,
  arguments: typeof args === 'string' ? args : JSON.stringify(args),
})
const toolResult = (time, callId, text, options = {}) => event('tool/result', time, {
  turn: 1,
  step: 1,
  message: {
    role: 'tool',
    toolCallId: callId,
    isError: options.isError === true,
    content: [{ type: 'text', text }],
  },
  ...(options.error === undefined ? {} : { error: options.error }),
})
const turnEnd = (time, reason) => event('turn/end', time, { turn: 1, reason })

test('initial activity is idle and empty', () => {
  assert.deepEqual(initialTaskBoardActivity(), {
    updatedAt: 0,
    phase: 'idle',
    phaseSince: 0,
    turn: null,
    step: null,
    items: [],
    outcome: null,
  })
})

test('turn/start, step/start enter thinking and record the turn and step', () => {
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), turnStart(100, 3))
  assert.equal(state.phase, 'thinking')
  assert.equal(state.phaseSince, 100)
  assert.equal(state.updatedAt, 100)
  assert.equal(state.turn, 3)
  assert.equal(state.step, null)

  state = applyTaskBoardActivityEvent(state, stepStart(110, 3, 2))
  assert.equal(state.phase, 'thinking')
  // step/start does not restart a thinking phase that is already open.
  assert.equal(state.phaseSince, 100)
  assert.equal(state.updatedAt, 110)
  assert.equal(state.turn, 3)
  assert.equal(state.step, 2)
})

test('assistant reasoning and text become bounded thought and answer items', () => {
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), turnStart(100))
  state = applyTaskBoardActivityEvent(state, stepStart(110))
  state = applyTaskBoardActivityEvent(state, assistant(200, [
    { type: 'reasoning', text: '  First   line\nsecond  ' },
    { type: 'text', text: 'The answer' },
    { type: 'tool-call', id: 'call-1', name: 'bash', arguments: '{}' },
  ]))
  assert.deepEqual(state.items, [
    { kind: 'thought', at: 200, text: 'First line second' },
    { kind: 'answer', at: 200, text: 'The answer' },
  ])
  assert.equal(state.updatedAt, 200)
  assert.equal(state.phase, 'thinking')

  const long = 'x'.repeat(ACTIVITY_TEXT_LIMIT * 3)
  const clipped = applyTaskBoardActivityEvent(state, assistant(300, [{ type: 'text', text: long }]))
  const answer = clipped.items.at(-1)
  assert.equal(answer.kind, 'answer')
  assert.equal(answer.text.length, ACTIVITY_TEXT_LIMIT)
  assert.ok(answer.text.endsWith('…'))
})

test('an assistant message with no displayable text still records the activity time', () => {
  const state = applyTaskBoardActivityEvent(
    applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110)),
    assistant(250, [{ type: 'tool-call', id: 'call-1', name: 'bash', arguments: '{}' }]),
  )
  assert.equal(state.updatedAt, 250)
  assert.deepEqual(state.items, [])
  assert.equal(state.phase, 'thinking')
})

test('tool/call opens a running tool item and switches the phase to tool', () => {
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  state = applyTaskBoardActivityEvent(state, toolCall(300, 'call-1', 'bash', {
    command: 'ls -la',
    description: 'List files',
  }))
  assert.equal(state.phase, 'tool')
  assert.equal(state.phaseSince, 300)
  assert.equal(state.updatedAt, 300)
  assert.deepEqual(state.items, [{
    kind: 'tool',
    at: 300,
    callId: 'call-1',
    name: 'bash',
    args: 'ls -la',
    status: 'running',
  }])
})

test('summarizeToolArguments picks a readable field and tolerates non-JSON input', () => {
  assert.equal(summarizeToolArguments('{"command":"pwd","description":"Where"}'), 'pwd')
  assert.equal(summarizeToolArguments('{"path":"src/a.ts"}'), 'src/a.ts')
  assert.equal(summarizeToolArguments('{not json'), '{not json')
  assert.equal(summarizeToolArguments(''), '')
  assert.equal(summarizeToolArguments(null), '')

  const long = JSON.stringify({ command: 'x'.repeat(ACTIVITY_TOOL_ARGS_LIMIT * 2) })
  assert.equal(summarizeToolArguments(long).length, ACTIVITY_TOOL_ARGS_LIMIT)
  const unknown = JSON.stringify({ something: 42 })
  assert.ok(summarizeToolArguments(unknown).startsWith('{"something"'))
})

test('tool/result closes the matching tool and returns to thinking', () => {
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  state = applyTaskBoardActivityEvent(state, toolCall(300, 'call-1', 'bash', { command: 'ls' }))
  state = applyTaskBoardActivityEvent(state, toolResult(450, 'call-1', 'file one\nfile two'))
  assert.equal(state.phase, 'thinking')
  assert.equal(state.phaseSince, 450)
  assert.equal(state.updatedAt, 450)
  assert.deepEqual(state.items[0], {
    kind: 'tool',
    at: 300,
    callId: 'call-1',
    name: 'bash',
    args: 'ls',
    status: 'done',
    endedAt: 450,
    durationMs: 150,
    result: 'file one file two',
  })
})

test('a failed tool records its error and failed status', () => {
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  state = applyTaskBoardActivityEvent(state, toolCall(300, 'call-1', 'bash', { command: 'false' }))
  state = applyTaskBoardActivityEvent(state, toolResult(400, 'call-1', 'ENOENT: no such file', {
    isError: true,
    error: { name: 'ToolError', code: 'ENOENT', reason: 'No such file' },
  }))
  assert.equal(state.items[0].status, 'failed')
  assert.equal(state.items[0].error, 'No such file')
  assert.equal(state.items[0].result, 'ENOENT: no such file')
})

test('parallel tool calls stay in tool phase until every call has a result', () => {
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  state = applyTaskBoardActivityEvent(state, toolCall(300, 'call-1', 'bash', { command: 'one' }))
  state = applyTaskBoardActivityEvent(state, toolCall(310, 'call-2', 'bash', { command: 'two' }))
  assert.equal(state.phaseSince, 300)
  state = applyTaskBoardActivityEvent(state, toolResult(400, 'call-1', 'ok'))
  assert.equal(state.phase, 'tool')
  assert.equal(state.items[0].status, 'done')
  assert.equal(state.items[1].status, 'running')
  state = applyTaskBoardActivityEvent(state, toolResult(500, 'call-2', 'ok'))
  assert.equal(state.phase, 'thinking')
  assert.equal(state.phaseSince, 500)
  assert.ok(state.items.every(item => item.status === 'done'))
})

test('turn/end records the outcome and stops any still-running tool item', () => {
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  state = applyTaskBoardActivityEvent(state, toolCall(300, 'call-1', 'bash', { command: 'sleep' }))
  state = applyTaskBoardActivityEvent(state, turnEnd(400, { kind: 'completed' }))
  assert.equal(state.phase, 'idle')
  assert.equal(state.phaseSince, 400)
  assert.equal(state.step, null)
  assert.deepEqual(state.outcome, { kind: 'completed', at: 400 })
  assert.equal(state.items[0].status, 'stopped')
  assert.equal(state.items[0].endedAt, 400)
  assert.equal(state.items[0].durationMs, 100)
})

test('error and aborted outcomes carry their reason and cancellation side', () => {
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), turnStart(100))
  state = applyTaskBoardActivityEvent(state, turnEnd(200, {
    kind: 'error',
    error: { message: '  Provider failed  ', code: 'x' },
  }))
  assert.deepEqual(state.outcome, { kind: 'error', at: 200, message: 'Provider failed' })

  const long = applyTaskBoardActivityEvent(state, turnEnd(300, {
    kind: 'error',
    error: { message: 'y'.repeat(ACTIVITY_ERROR_LIMIT * 2), code: 'x' },
  }))
  assert.equal(long.outcome.message.length, ACTIVITY_ERROR_LIMIT)

  const aborted = applyTaskBoardActivityEvent(state, turnEnd(300, {
    kind: 'aborted',
    reason: { kind: 'user' },
  }))
  assert.deepEqual(aborted.outcome, { kind: 'aborted', at: 300, by: 'user' })

  const other = applyTaskBoardActivityEvent(state, turnEnd(300, { kind: 'max-tokens' }))
  assert.deepEqual(other.outcome, { kind: 'max-tokens', at: 300 })
})

test('unrelated events leave the activity state reference untouched', () => {
  const state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  for (const unrelated of [
    { type: 'user/message', time: 120, data: {} },
    { type: 'todo/write', time: 121, data: { todos: [] } },
    { type: 'step/end', time: 122, data: {} },
    { type: 'assistant/attempt', time: 123, data: {} },
  ]) {
    assert.equal(applyTaskBoardActivityEvent(state, unrelated), state)
  }
})

test('activity items stay bounded while a running tool survives trimming', () => {
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  state = applyTaskBoardActivityEvent(state, toolCall(115, 'call-long', 'bash', { command: 'long' }))
  for (let index = 0; index < ACTIVITY_ITEM_LIMIT + 5; index += 1) {
    state = applyTaskBoardActivityEvent(state, assistant(200 + index, [
      { type: 'text', text: `answer ${index}` },
    ]))
  }
  assert.equal(state.items.length, ACTIVITY_ITEM_LIMIT)
  assert.ok(state.items.some(item => item.kind === 'tool' && item.callId === 'call-long'))
  assert.equal(state.items.at(-1).text, `answer ${ACTIVITY_ITEM_LIMIT + 4}`)
})

test('parseTaskBoardActivity accepts folded states and rejects malformed ones', () => {
  const state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  assert.equal(parseTaskBoardActivity(state), state)
  assert.equal(viewTaskBoardActivity(state), state)

  assert.throws(() => parseTaskBoardActivity(null), /expected an object/)
  assert.throws(() => parseTaskBoardActivity({ ...state, updatedAt: 'x' }), /updatedAt/)
  assert.throws(() => parseTaskBoardActivity({ ...state, phase: 'sleeping' }), /phase is unknown/)
  assert.throws(() => parseTaskBoardActivity({ ...state, items: {} }), /items must be an array/)
  assert.throws(() => parseTaskBoardActivity({ ...state, turn: -1 }), /turn must be null or/)
  assert.throws(() => parseTaskBoardActivity({
    ...state,
    items: [{ kind: 'thought', at: 1 }],
  }), /text must be a non-empty string/)
  assert.throws(() => parseTaskBoardActivity({
    ...state,
    items: [{ kind: 'tool', at: 1, callId: 'c', name: 'bash', args: '', status: 'running', durationMs: -1 }],
  }), /durationMs must be a non-negative number/)
  assert.throws(() => parseTaskBoardActivity({
    ...state,
    items: [{ kind: 'mystery', at: 1 }],
  }), /kind is unknown/)
  assert.throws(() => parseTaskBoardActivity({ ...state, outcome: {} }), /outcome.kind/)
})

test('a long callId is matched through the same bounded form on both sides', () => {
  const longId = 'c'.repeat(ACTIVITY_CALL_ID_LIMIT + 25)
  let state = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  state = applyTaskBoardActivityEvent(state, toolCall(300, longId, 'bash', { command: 'ls' }))
  assert.equal(state.items[0].callId.length, ACTIVITY_CALL_ID_LIMIT)
  state = applyTaskBoardActivityEvent(state, toolResult(400, longId, 'ok'))
  assert.equal(state.items[0].status, 'done')
  assert.equal(state.items[0].durationMs, 100)
})

test('parseTaskBoardActivity rejects values beyond the declared activity bounds', () => {
  const base = applyTaskBoardActivityEvent(initialTaskBoardActivity(), stepStart(110))
  const thought = (text = 'ok') => ({ kind: 'thought', at: 1, text })
  const tool = (overrides = {}) => ({
    kind: 'tool', at: 1, callId: 'c1', name: 'bash', args: '', status: 'done', ...overrides,
  })
  const parseItems = items => parseTaskBoardActivity({ ...base, items })

  assert.throws(
    () => parseItems(Array.from({ length: ACTIVITY_ITEM_LIMIT + 1 }, () => thought())),
    /at most 12 entries/,
  )
  assert.throws(
    () => parseItems([thought('x'.repeat(ACTIVITY_TEXT_LIMIT + 1))]),
    /at most 280 characters/,
  )
  assert.throws(
    () => parseItems([tool({ name: 'n'.repeat(ACTIVITY_TOOL_NAME_LIMIT + 1) })]),
    /name must be at most 80 characters/,
  )
  assert.throws(
    () => parseItems([tool({ args: 'a'.repeat(ACTIVITY_TOOL_ARGS_LIMIT + 1) })]),
    /args must be a bounded string/,
  )
  assert.throws(
    () => parseItems([tool({ result: 'r'.repeat(ACTIVITY_TOOL_RESULT_LIMIT + 1) })]),
    /result must be at most 160 characters/,
  )
  assert.throws(
    () => parseItems([tool({ error: 'e'.repeat(ACTIVITY_ERROR_LIMIT + 1) })]),
    /error must be at most 300 characters/,
  )
  assert.throws(
    () => parseItems([tool({ callId: 'c'.repeat(ACTIVITY_CALL_ID_LIMIT + 1) })]),
    /callId must be a bounded string/,
  )
  assert.throws(
    () => parseTaskBoardActivity({
      ...base,
      outcome: { kind: 'error', at: 1, message: 'm'.repeat(ACTIVITY_ERROR_LIMIT + 1) },
    }),
    /outcome.message must be at most 300 characters/,
  )
})
