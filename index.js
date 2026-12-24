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
    const canStop = event.data?.name === STOP_COMMAND_NAME
      && args.length > 0
      && state.tasks.some(task => task.content === args && task.status === 'in_progress')
    if (!canStop) return withoutPendingStop(state)
    return { ...withoutPendingStop(state), pendingUserStop: args }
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

  ctx.effect(() => ctx.commands.register({
    name: STOP_COMMAND_NAME,
    description: 'Остановить выполняющуюся задачу и последующие задачи плана',
    input: { hint: '<текст выполняющейся задачи>' },
    handler: async invocation => {
      const plan = planTaskStop(taskBoard.stateOf(invocation.agent.session), invocation.rawInput)
      if (plan.kind === 'error') return { kind: 'error', text: plan.text }
      const descendants = subagentDescendants(ctx.agents.list(), invocation.agent.id)
      const hasRunningDescendant = descendants.some(child => child.status === 'running')
      const sessionRunning = invocation.agent.status === 'running' || hasRunningDescendant
      if (!sessionRunning) {
        return {
          kind: 'error',
          text: 'Задача сейчас не выполняется: у сессии нет активного хода.',
        }
      }
      // This handler runs synchronously up to the append, so no later agent
      // todo/write can slip between command/run and the replacement snapshot.
      invocation.agent.session.append('todo/write', { todos: plan.todos })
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
      return { kind: 'success', text: plan.text }
    },
  }), 'task-board: stop task command')
}
