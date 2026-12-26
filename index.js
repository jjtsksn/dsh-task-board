/**
 * Host half of the task board.
 *
 * The session log is the source of truth. `taskBoard` is a small projection
 * over `todo/write` and failed `turn/end` events; its view is included in
 * Session summaries so the browser can render every Session of a Workspace
 * without opening those Sessions.
 */

export const name = 'task-board'
export const inject = ['sessionProjections', 'commands', 'agents']

const VALID_STATUSES = new Set(['pending', 'in_progress', 'completed', 'failed'])
const TODO_STATUSES = new Set(['pending', 'in_progress', 'completed'])
const MAX_ERROR_LENGTH = 500
export const STOP_COMMAND_NAME = 'task-board-stop'
export const USER_STOP_REASON = 'прекращена пользователем'

/** Initial state of one Session's board projection. */
export function initialTaskBoard() {
  return { tasks: [], updatedAt: 0 }
}

function withoutPendingStop(state) {
  if (state.pendingUserStop === undefined) return state
  return { tasks: state.tasks, updatedAt: state.updatedAt }
}

/**
 * Pure fold for one Session event.
 *
 * `todo/write` replaces the whole list, as the Todo tool does. A failed
 * `turn/end` moves only the tasks that were in progress to `failed`; pending
 * work did not fail and completed work stays completed. The failed status is
 * retained until a later `todo/write` replaces the list.
 *
 * A user can stop the task that is executing now. While the command handler
 * replaces `todo/write`, `pendingUserStop` travels with the target for one
 * event only. That lets the fold turn the target into a failed task with the
 * user-stop reason, keep earlier failures intact, and forget the pending
 * marker after the replacement snapshot. The marker is stripped from the
 * wire view; all later planned tasks are simply absent from that snapshot.
 */
export function applyTaskBoardEvent(state, event) {
  if (event.type === 'command/run') {
    const args = typeof event.data?.args === 'string' ? event.data.args.trim() : ''
    if (event.data?.name !== STOP_COMMAND_NAME) return withoutPendingStop(state)
    // The Session-card Stop action omits the task text. Use the same last
    // in-progress task the command handler selects, so the replacement
    // snapshot is still marked as a user stop for every active task.
    let target = args
    if (target.length === 0) {
      for (let index = state.tasks.length - 1; index >= 0; index -= 1) {
        if (state.tasks[index].status === 'in_progress') {
          target = state.tasks[index].content
          break
        }
      }
    }
    const canStop = target.length > 0
      && state.tasks.some(task => task.content === target && task.status === 'in_progress')
    if (!canStop) return withoutPendingStop(state)
    return { ...withoutPendingStop(state), pendingUserStop: target }
  }

  if (event.type === 'todo/write') {
    const source = Array.isArray(event.data?.todos) ? event.data.todos : []
    const userStopped = state.pendingUserStop
    const seen = new Set()
    const tasks = []
    for (const item of source) {
      if (item === null || typeof item !== 'object') continue
      if (typeof item.content !== 'string' || !TODO_STATUSES.has(item.status)) continue
      const content = item.content.trim()
      if (content.length === 0 || seen.has(content)) continue
      seen.add(content)
      const previous = userStopped === undefined
        ? undefined
        : state.tasks.find(task => task.content === content)
      if (userStopped !== undefined && content === userStopped) {
        // todo/write has no failed status. The stop handler writes the target
        // as completed and this marker restores the terminal failure and its
        // reason in the board projection.
        tasks.push({
          content,
          status: 'failed',
          updatedAt: event.time,
          error: USER_STOP_REASON,
        })
        continue
      }
      if (userStopped !== undefined
        && previous?.status === 'in_progress'
        && item.status === 'in_progress') {
        // One stop request cancels the whole Session tree, so another
        // simultaneously in-progress task in the saved prefix also stops
        // with the same explicit reason instead of remaining active forever.
        tasks.push({
          content,
          status: 'failed',
          updatedAt: event.time,
          error: USER_STOP_REASON,
        })
        continue
      }
      if (userStopped !== undefined
        && previous?.status === 'failed'
        && content !== userStopped) {
        // The stop replacement only carries Todo statuses. Keep earlier error
        // cards and their diagnostics unchanged.
        tasks.push({ ...previous })
        continue
      }
      tasks.push({ content, status: item.status, updatedAt: event.time })
    }
    return { tasks, updatedAt: event.time }
  }

  state = withoutPendingStop(state)

  if (event.type === 'turn/end' && event.data?.reason?.kind === 'error') {
    if (!state.tasks.some(task => task.status === 'in_progress')) return state
    const rawMessage = event.data.reason.error?.message
    const message = typeof rawMessage === 'string' && rawMessage.trim().length > 0
      ? rawMessage.trim().slice(0, MAX_ERROR_LENGTH)
      : 'Ход выполнения завершился с ошибкой'
    return {
      updatedAt: event.time,
      tasks: state.tasks.map(task => task.status === 'in_progress'
        ? { ...task, status: 'failed', updatedAt: event.time, error: message }
        : task),
    }
  }

  return state
}

/**
 * Decide what `/task-board-stop` must write, without touching a Session.
 *
 * Only an in-progress task can be stopped. The target becomes `completed` in
 * the Todo payload because todo/write has no failed status; the command's
 * transient marker turns it into the board's failed task with
 * {@link USER_STOP_REASON}. Every task after the target is omitted from the
 * replacement plan: those tasks did not fail, they stop existing. Earlier
 * failed tasks are written as `in_progress` because that is the closest Todo
 * status; the marker restores their original failures in the projection.
 * Another earlier `in_progress` task was also cancelled with the Session, so
 * the fold turns it into a failure with the same reason (DSH can allow
 * parallel in-progress tasks).
 *
 * @param board - current taskBoard projection state.
 * @param rawInput - task content after the command name.
 * @returns an error, an idempotent success without a write, or a replacement list.
 */
export function planTaskStop(board, rawInput) {
  const content = typeof rawInput === 'string' ? rawInput.trim() : ''
  if (content.length === 0) {
    return { kind: 'error', text: 'Укажите задачу, которую нужно остановить.' }
  }
  const tasks = Array.isArray(board?.tasks) ? board.tasks : []
  const targetIndex = tasks.findIndex(task => task.content === content)
  if (targetIndex === -1) {
    return {
      kind: 'error',
      text: 'Задача не найдена в текущем плане этой сессии. Возможно, агент уже обновил список.',
    }
  }
  if (tasks[targetIndex].status !== 'in_progress') {
    return { kind: 'error', text: 'Остановить можно только выполняющуюся задачу.' }
  }
  const todos = tasks
    .slice(0, targetIndex + 1)
    .filter(task => task && (TODO_STATUSES.has(task.status) || task.status === 'failed'))
    .map(task => ({
      content: task.content,
      status: task.content === content
        ? 'completed'
        : task.status === 'failed'
          ? 'in_progress'
          : task.status,
    }))
  return {
    kind: 'success',
    text: 'Задача остановлена. Последующие задачи убраны из плана.',
    todos,
  }
}

/**
 * Every live Agent below one root in the subagent tree.
 *
 * A subagent Session records `origin: 'subagent'` and its creator in
 * `parentSession`. Walking those headers reaches nested children without
 * loading a cold Agent or relying on a private residency map. The root itself
 * is intentionally not returned.
 */
export function subagentDescendants(agents, rootId) {
  const candidates = (Array.isArray(agents) ? agents : [])
    .filter(agent => agent && agent.id !== rootId)
  const descendants = new Set([rootId])
  let found = true
  while (found) {
    found = false
    for (const agent of candidates) {
      if (descendants.has(agent.id)) continue
      const header = agent.session && agent.session.header
      if (header?.origin === 'subagent'
        && header.parentSession !== undefined
        && descendants.has(header.parentSession)) {
        descendants.add(agent.id)
        found = true
      }
    }
  }
  return candidates.filter(agent => descendants.has(agent.id))
}

function invalidBoard(message) {
  throw new TypeError(`Invalid taskBoard projection: ${message}`)
}

/**
 * Validate and return a plain board value. The projection runtime only needs
 * `parse`; keeping this dependency-free lets the bundle run without installing
 * a second copy of zod.
 */
export function parseTaskBoard(value) {
  if (value === null || typeof value !== 'object') invalidBoard('expected an object')
  if (!Number.isFinite(value.updatedAt)) invalidBoard('updatedAt must be a finite number')
  if (!Array.isArray(value.tasks)) invalidBoard('tasks must be an array')
  for (const [index, task] of value.tasks.entries()) {
    if (task === null || typeof task !== 'object') invalidBoard(`tasks[${index}] must be an object`)
    if (typeof task.content !== 'string' || task.content.trim().length === 0) {
      invalidBoard(`tasks[${index}].content must be a non-empty string`)
    }
    if (!VALID_STATUSES.has(task.status)) invalidBoard(`tasks[${index}].status is unknown`)
    if (!Number.isFinite(task.updatedAt)) invalidBoard(`tasks[${index}].updatedAt must be a finite number`)
    if (task.error !== undefined && typeof task.error !== 'string') {
      invalidBoard(`tasks[${index}].error must be a string when present`)
    }
  }
  if (value.pendingUserStop !== undefined) {
    if (typeof value.pendingUserStop !== 'string'
      || value.pendingUserStop.length === 0) {
      invalidBoard('pendingUserStop must be a non-empty string when present')
    }
    if (!value.tasks.some(task =>
      task.content === value.pendingUserStop && task.status === 'in_progress')) {
      invalidBoard('pendingUserStop must name an in-progress task in this board')
    }
  }
  return value
}

export const taskBoardSchema = Object.freeze({ parse: parseTaskBoard })

/** The private transient stop marker never reaches a client summary. */
export function viewTaskBoard(state) {
  return withoutPendingStop(state)
}

export const ACTIVITY_KEY = 'taskBoardActivity'
export const ACTIVITY_ITEM_LIMIT = 12
export const ACTIVITY_TEXT_LIMIT = 280
export const ACTIVITY_TOOL_NAME_LIMIT = 80
export const ACTIVITY_TOOL_ARGS_LIMIT = 180
export const ACTIVITY_TOOL_RESULT_LIMIT = 160
export const ACTIVITY_ERROR_LIMIT = 300
export const ACTIVITY_CALL_ID_LIMIT = 200

const ACTIVITY_PHASES = new Set(['idle', 'thinking', 'tool'])
const ACTIVITY_ITEM_KINDS = new Set(['thought', 'answer', 'tool'])
const ACTIVITY_TOOL_STATUSES = new Set(['running', 'done', 'failed', 'stopped'])
const ACTIVITY_ARG_KEYS = [
  'command', 'path', 'file_path', 'pattern', 'query', 'url', 'prompt', 'description', 'name',
]

/**
 * The board's live view of what an Agent is doing, independent of todo_write.
 *
 * A plan is optional: an Agent that is thinking, reading, or running a command
 * still has work worth seeing. `taskBoardActivity` folds the existing Session
 * log into a small, bounded description of that work (never the whole log):
 * the current phase, the latest turn and step, a short list of thought,
 * answer, and tool items, and the outcome of the latest turn.
 */
export function initialTaskBoardActivity() {
  return {
    updatedAt: 0,
    phase: 'idle',
    phaseSince: 0,
    turn: null,
    step: null,
    items: [],
    outcome: null,
  }
}

/** Collapse layout whitespace and bound one display preview. */
function clipActivityText(value, limit) {
  if (typeof value !== 'string') return ''
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length <= limit) return text
  return `${text.slice(0, Math.max(0, limit - 1)).trimEnd()}…`
}

/** Concatenate one kind of text block from an Assistant or Tool message. */
function activityTextBlock(message, type) {
  const content = message?.content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block && block.type === type && typeof block.text === 'string' && block.text.trim().length > 0) {
      parts.push(block.text.trim())
    }
  }
  return parts.join('\n\n')
}

/** A short, readable one-line preview of a tool's raw JSON arguments. */
export function summarizeToolArguments(raw) {
  if (typeof raw !== 'string') return ''
  let args
  try {
    args = JSON.parse(raw)
  } catch {
    return clipActivityText(raw, ACTIVITY_TOOL_ARGS_LIMIT)
  }
  if (args !== null && typeof args === 'object' && !Array.isArray(args)) {
    for (const key of ACTIVITY_ARG_KEYS) {
      const value = args[key]
      if (typeof value === 'string' && value.trim().length > 0) {
        return clipActivityText(value, ACTIVITY_TOOL_ARGS_LIMIT)
      }
    }
  }
  return clipActivityText(raw, ACTIVITY_TOOL_ARGS_LIMIT)
}

function activityNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function activityOutcome(reason, time) {
  const kind = typeof reason?.kind === 'string' && reason.kind.length > 0 ? reason.kind : 'unknown'
  if (kind === 'error') {
    const message = clipActivityText(reason?.error?.message, ACTIVITY_ERROR_LIMIT)
    return message.length > 0 ? { kind, at: time, message } : { kind, at: time }
  }
  if (kind === 'aborted') {
    const by = typeof reason?.reason?.kind === 'string' ? reason.reason.kind : 'unknown'
    return { kind, at: time, by }
  }
  return { kind, at: time }
}

/**
 * Add one item and stay bounded. A running tool is kept in preference to a
 * settled item, so its result can still find and close it. If more than
 * {@link ACTIVITY_ITEM_LIMIT} tools run at once, the oldest running item is
 * the last to be dropped.
 */
function appendActivityItem(items, item) {
  const next = [...items, item]
  if (next.length <= ACTIVITY_ITEM_LIMIT) return next
  const excess = next.length - ACTIVITY_ITEM_LIMIT
  const kept = []
  let dropped = 0
  for (const candidate of next) {
    const runningTool = candidate.kind === 'tool' && candidate.status === 'running'
    if (dropped < excess && !runningTool) {
      dropped += 1
      continue
    }
    kept.push(candidate)
  }
  return kept.length > ACTIVITY_ITEM_LIMIT
    ? kept.slice(kept.length - ACTIVITY_ITEM_LIMIT)
    : kept
}

/**
 * Pure fold for one Session event into the task board's activity view.
 *
 * Phases: `thinking` while a model step is in flight, `tool` while at least
 * one tool call is running, and `idle` after turn/end (whose reason becomes
 * `outcome`). Assistant reasoning and text become `thought`/`answer` items,
 * tool calls become `tool` items closed by their tool/result. All stored text
 * is a bounded preview; the full content stays only in the Session log.
 */
export function applyTaskBoardActivityEvent(state, event) {
  const time = activityNumber(event?.time) ?? state.updatedAt

  switch (event?.type) {
    case 'turn/start':
      return {
        ...state,
        updatedAt: time,
        phase: 'thinking',
        phaseSince: time,
        turn: activityNumber(event.data?.turn) ?? state.turn,
        step: null,
      }

    case 'step/start':
      return {
        ...state,
        updatedAt: time,
        phase: 'thinking',
        phaseSince: state.phase === 'thinking' ? state.phaseSince : time,
        turn: activityNumber(event.data?.turn) ?? state.turn,
        step: activityNumber(event.data?.step) ?? null,
      }

    case 'assistant/message': {
      const message = event.data?.message
      if (message === null || typeof message !== 'object') return state
      const thought = clipActivityText(activityTextBlock(message, 'reasoning'), ACTIVITY_TEXT_LIMIT)
      const answer = clipActivityText(activityTextBlock(message, 'text'), ACTIVITY_TEXT_LIMIT)
      let items = state.items
      if (thought.length > 0) items = appendActivityItem(items, { kind: 'thought', at: time, text: thought })
      if (answer.length > 0) items = appendActivityItem(items, { kind: 'answer', at: time, text: answer })
      return {
        ...state,
        updatedAt: time,
        turn: activityNumber(event.data?.turn) ?? state.turn,
        step: activityNumber(event.data?.step) ?? state.step,
        items,
      }
    }

    case 'tool/call': {
      const callId = typeof event.data?.callId === 'string'
        ? event.data.callId.slice(0, ACTIVITY_CALL_ID_LIMIT)
        : ''
      const item = {
        kind: 'tool',
        at: time,
        callId,
        name: clipActivityText(event.data?.name, ACTIVITY_TOOL_NAME_LIMIT) || 'tool',
        args: summarizeToolArguments(event.data?.arguments),
        status: 'running',
      }
      return {
        ...state,
        updatedAt: time,
        phase: 'tool',
        phaseSince: state.phase === 'tool' ? state.phaseSince : time,
        turn: activityNumber(event.data?.turn) ?? state.turn,
        step: activityNumber(event.data?.step) ?? state.step,
        items: appendActivityItem(state.items, item),
      }
    }

    case 'tool/result': {
      const message = event.data?.message
      const callId = typeof message?.toolCallId === 'string'
        ? message.toolCallId
        : typeof message?.source?.callId === 'string'
          ? message.source.callId
          : ''
      const normalizedCallId = callId.slice(0, ACTIVITY_CALL_ID_LIMIT)
      const index = normalizedCallId.length === 0
        ? -1
        : state.items.findIndex(item => item.kind === 'tool' && item.callId === normalizedCallId && item.status === 'running')
      if (index === -1) return { ...state, updatedAt: time }
      const failed = message?.isError === true
      const output = activityTextBlock(message, 'text')
      const error = failed
        ? clipActivityText(
            (typeof event.data?.error?.reason === 'string' && event.data.error.reason)
              || output
              || (typeof event.data?.error?.code === 'string' && event.data.error.code)
              || '',
            ACTIVITY_ERROR_LIMIT,
          )
        : undefined
      const items = state.items.slice()
      items[index] = {
        ...state.items[index],
        status: failed ? 'failed' : 'done',
        endedAt: time,
        durationMs: Math.max(0, time - state.items[index].at),
        result: clipActivityText(output, ACTIVITY_TOOL_RESULT_LIMIT),
        ...(error === undefined ? {} : { error }),
      }
      const stillRunning = items.some(item => item.kind === 'tool' && item.status === 'running')
      return {
        ...state,
        updatedAt: time,
        phase: stillRunning ? 'tool' : 'thinking',
        phaseSince: stillRunning ? state.phaseSince : time,
        items,
      }
    }

    case 'turn/end': {
      const items = state.items.map(item => item.kind === 'tool' && item.status === 'running'
        ? { ...item, status: 'stopped', endedAt: time, durationMs: Math.max(0, time - item.at) }
        : item)
      return {
        ...state,
        updatedAt: time,
        phase: 'idle',
        phaseSince: time,
        step: null,
        items,
        outcome: activityOutcome(event.data?.reason, time),
      }
    }

    default:
      return state
  }
}

function invalidActivity(message) {
  throw new TypeError(`Invalid taskBoardActivity projection: ${message}`)
}

function activityOptionalString(value, field) {
  if (value !== undefined && typeof value !== 'string') invalidActivity(`${field} must be a string`)
}

function activityBoundary(value, field) {
  if (value !== null && !(Number.isInteger(value) && value >= 0)) {
    invalidActivity(`${field} must be null or a non-negative integer`)
  }
}

/** Validate and return a plain activity value (dependency-free, like taskBoard). */
export function parseTaskBoardActivity(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    invalidActivity('expected an object')
  }
  if (typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt) || value.updatedAt < 0) {
    invalidActivity('updatedAt must be a non-negative number')
  }
  if (!ACTIVITY_PHASES.has(value.phase)) invalidActivity('phase is unknown')
  if (typeof value.phaseSince !== 'number' || !Number.isFinite(value.phaseSince) || value.phaseSince < 0) {
    invalidActivity('phaseSince must be a non-negative number')
  }
  activityBoundary(value.turn, 'turn')
  activityBoundary(value.step, 'step')
  if (!Array.isArray(value.items)) invalidActivity('items must be an array')
  if (value.items.length > ACTIVITY_ITEM_LIMIT) {
    invalidActivity(`items must contain at most ${ACTIVITY_ITEM_LIMIT} entries`)
  }
  for (const [index, item] of value.items.entries()) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      invalidActivity(`items[${index}] must be an object`)
    }
    if (!ACTIVITY_ITEM_KINDS.has(item.kind)) invalidActivity(`items[${index}].kind is unknown`)
    if (typeof item.at !== 'number' || !Number.isFinite(item.at) || item.at < 0) {
      invalidActivity(`items[${index}].at must be a non-negative number`)
    }
    if (item.kind === 'thought' || item.kind === 'answer') {
      if (typeof item.text !== 'string' || item.text.length === 0) {
        invalidActivity(`items[${index}].text must be a non-empty string`)
      }
      if (item.text.length > ACTIVITY_TEXT_LIMIT) {
        invalidActivity(`items[${index}].text must be at most ${ACTIVITY_TEXT_LIMIT} characters`)
      }
      continue
    }
    if (typeof item.callId !== 'string' || item.callId.length > ACTIVITY_CALL_ID_LIMIT) {
      invalidActivity(`items[${index}].callId must be a bounded string`)
    }
    if (typeof item.name !== 'string' || item.name.length === 0) {
      invalidActivity(`items[${index}].name must be a non-empty string`)
    }
    if (item.name.length > ACTIVITY_TOOL_NAME_LIMIT) {
      invalidActivity(`items[${index}].name must be at most ${ACTIVITY_TOOL_NAME_LIMIT} characters`)
    }
    if (typeof item.args !== 'string' || item.args.length > ACTIVITY_TOOL_ARGS_LIMIT) {
      invalidActivity(`items[${index}].args must be a bounded string`)
    }
    if (!ACTIVITY_TOOL_STATUSES.has(item.status)) invalidActivity(`items[${index}].status is unknown`)
    for (const field of ['endedAt', 'durationMs']) {
      if (item[field] !== undefined
        && (typeof item[field] !== 'number' || !Number.isFinite(item[field]) || item[field] < 0)) {
        invalidActivity(`items[${index}].${field} must be a non-negative number`)
      }
    }
    activityOptionalString(item.result, `items[${index}].result`)
    if (typeof item.result === 'string' && item.result.length > ACTIVITY_TOOL_RESULT_LIMIT) {
      invalidActivity(`items[${index}].result must be at most ${ACTIVITY_TOOL_RESULT_LIMIT} characters`)
    }
    activityOptionalString(item.error, `items[${index}].error`)
    if (typeof item.error === 'string' && item.error.length > ACTIVITY_ERROR_LIMIT) {
      invalidActivity(`items[${index}].error must be at most ${ACTIVITY_ERROR_LIMIT} characters`)
    }
  }
  if (value.outcome !== null) {
    if (value.outcome === null || typeof value.outcome !== 'object' || Array.isArray(value.outcome)) {
      invalidActivity('outcome must be null or an object')
    }
    if (typeof value.outcome.kind !== 'string' || value.outcome.kind.length === 0) {
      invalidActivity('outcome.kind must be a non-empty string')
    }
    if (typeof value.outcome.at !== 'number' || !Number.isFinite(value.outcome.at)) {
      invalidActivity('outcome.at must be a finite number')
    }
    activityOptionalString(value.outcome.message, 'outcome.message')
    if (typeof value.outcome.message === 'string' && value.outcome.message.length > ACTIVITY_ERROR_LIMIT) {
      invalidActivity(`outcome.message must be at most ${ACTIVITY_ERROR_LIMIT} characters`)
    }
    activityOptionalString(value.outcome.by, 'outcome.by')
  }
  return value
}

export const taskBoardActivitySchema = Object.freeze({ parse: parseTaskBoardActivity })

/** The wire view is the whole bounded value; no transient activity marker exists. */
export function viewTaskBoardActivity(state) {
  return state
}

/**
 * Register the summary-visible projection and the human command behind the
 * board's stop button. The command replaces the plan, cancels the running
 * Agent turn and queued input, and cancels every live descendant in its
 * subagent tree. It does not archive the Session or remove unrelated
 * schedules and background jobs.
 */
export async function apply(ctx) {
  // Stopping a running subagent produces a settlement notice that would
  // otherwise wake the parent again after the user's stop. Suppress the next
  // settlement-only automatic step for that Session; a real user message
  // clears the guard.
  const settlementSuppressed = new Set()
  ctx.effect(() => ctx.on('agent/pre-step', ({ agent, messages }, next) => {
    if (!settlementSuppressed.has(agent.id)) return next()
    const settlementOnly = Array.isArray(messages) && messages.length > 0
      && messages.every(message => message.source?.kind === 'subagent-settled')
    if (settlementOnly) return { kind: 'reject' }
    // Any admitted non-settlement input supersedes the stop guard. That keeps
    // a later automatic wake from losing its legitimate subagent notices.
    settlementSuppressed.delete(agent.id)
    return next()
  }), 'task-board: suppress post-stop settlement wake')

  const taskBoard = await ctx.sessionProjections.register({
    key: 'taskBoard',
    stateSchema: taskBoardSchema,
    init: initialTaskBoard,
    apply: applyTaskBoardEvent,
    wire: {
      viewSchema: taskBoardSchema,
      view: viewTaskBoard,
      summary: true,
    },
    stateVersion: 3,
  })

  // The second summary-visible unit is the live work view: what the Agent is
  // doing right now, independent of whether it wrote a todo plan.
  await ctx.sessionProjections.register({
    key: ACTIVITY_KEY,
    stateSchema: taskBoardActivitySchema,
    init: initialTaskBoardActivity,
    apply: applyTaskBoardActivityEvent,
    wire: {
      viewSchema: taskBoardActivitySchema,
      view: viewTaskBoardActivity,
      summary: true,
    },
    stateVersion: 1,
  })

  ctx.effect(() => ctx.commands.register({
    name: STOP_COMMAND_NAME,
    description: 'Остановить работу сессии и всех её агентов',
    input: { hint: '[текст выполняющейся задачи]' },
    handler: async invocation => {
      const rawInput = typeof invocation.rawInput === 'string' ? invocation.rawInput.trim() : ''
      const board = taskBoard.stateOf(invocation.agent.session)
      // The button on a Session card stops the whole current work. Without a
      // task argument the fold and the handler select the last in-progress
      // task together, so its marker still fails every active task and drops
      // the later plan. A Session without an in-progress todo_write task is
      // stopped without a plan rewrite.
      let target = rawInput
      if (target.length === 0) {
        for (let index = board.tasks.length - 1; index >= 0; index -= 1) {
          if (board.tasks[index].status === 'in_progress') {
            target = board.tasks[index].content
            break
          }
        }
      }
      let plan = null
      if (target.length > 0) {
        plan = planTaskStop(board, target)
        if (plan.kind === 'error') return { kind: 'error', text: plan.text }
      }
      const descendants = subagentDescendants(ctx.agents.list(), invocation.agent.id)
      const hasRunningDescendant = descendants.some(child => child.status === 'running')
      const sessionRunning = invocation.agent.status === 'running' || hasRunningDescendant
      if (!sessionRunning) {
        return {
          kind: 'error',
          text: 'Работа сейчас не выполняется: у сессии нет активного хода.',
        }
      }
      // This handler runs synchronously up to the append, so no later agent
      // todo/write can slip between command/run and the replacement snapshot.
      if (plan) invocation.agent.session.append('todo/write', { todos: plan.todos })
      if (descendants.length > 0) {
        // A descendant can already be idle while its activation's settlement
        // notice is still being prepared. Guard the root and every intermediate
        // parent in the stopped tree, not only the currently running nodes.
        for (const id of [invocation.agent.id, ...descendants.map(child => child.id)]) {
          settlementSuppressed.add(id)
        }
      }
      // Cancel the root and every live descendant in the same task, before
      // yielding back to the event loop. The same option clears each queue.
      const failures = []
      try {
        invocation.agent.cancel({ kind: 'user' }, { keepInbox: false })
      } catch (error) {
        failures.push(error)
      }
      for (const child of descendants) {
        try {
          child.cancel({ kind: 'user' }, { keepInbox: false })
        } catch (error) {
          failures.push(error)
        }
      }
      if (failures.length > 0) {
        throw new AggregateError(failures, 'Не удалось остановить часть действий сессии')
      }
      return { kind: 'success', text: plan ? plan.text : 'Работа сессии остановлена.' }
    },
  }), 'task-board: stop task command')
}
