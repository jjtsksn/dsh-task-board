/**
 * Browser half of the task board.
 *
 * One global main panel named "task-board" groups the Sessions of the active
 * Workspace from their summary-visible `taskBoard` and `taskBoardActivity`
 * projections and the existing Session status table. It adds no polling, DOM
 * access outside React, remote endpoint, or third-party module.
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
    const UNFINISHED_TASK_STATUSES = new Set(['pending', 'in_progress'])
    const HIDDEN_SESSION_ORIGINS = new Set(['subagent', 'side'])
    const STOP_COMMAND = 'task-board-stop'
    const LOCALE_NAMESPACE = 'taskBoard'
    const ACTIVITY_ACTIVE_STATES = new Set(['thinking', 'tool', 'working', 'waiting', 'subagents'])
    const ACTIVITY_ITEM_KINDS = new Set(['thought', 'answer', 'tool'])

    /**
     * Client copy for every locale shipped by DeepSeek Harness 0.3.0-rc.5.
     * Plain flat dictionaries: keys and placeholders are identical across all
     * locales. DSH falls back to English when a locale has no entry yet.
     */
    const LOCALE_DICTIONARIES = {
      en: {
        "nav.title": 'Task board',
        "board.aria": 'Workspace task board',
        "board.subtitle": "Sessions in the active Workspace, grouped as Planned, Running, and Completed.",
        "board.refresh": 'Refresh',
        "board.refreshing": 'Refreshing…',
        "board.refreshFailed": 'Could not refresh the data. Showing the last known values — try again.',
        "board.projectionIssues": 'Could not read Session data for {count} sessions. Select Refresh to try again.',
        "board.loading.title": 'Loading Workspaces…',
        "board.loading.text": 'The board will load the list of Workspaces and their sessions.',
        "board.workspaceError.title": 'Could not load the Workspace list',
        "board.workspaceError.message": '{message}. Reload the page to reconnect to the Workspace list.',
        "board.workspaceError.plain": 'Reload the page to reconnect to the Workspace list.',
        "board.noWorkspace.title": 'No active Workspace',
        "board.noWorkspace.text": 'Add a Workspace in the sidebar and start a session. Its plan’s tasks will then appear on the board.',
        "board.workspace.aria": 'Choose a Workspace',
        "board.workspace.active": 'Active Workspace',
        "board.legend.aria": 'Legend',
        "board.legend.pending": 'Waiting',
        "board.legend.progress": 'In progress',
        "board.legend.done": 'Done',
        "board.legend.error": 'Error',
        "board.sessionsLoading.title": 'Loading Workspace sessions…',
        "board.sessionsLoading.text": 'Reading task plans and Agent work in this Workspace’s sessions.',
        "board.empty.title": 'No tasks in this Workspace yet',
        "board.empty.text": 'Tasks appear here when an agent creates a plan with todo_write in any non-archived session of this Workspace.',
        "board.summary.aria": 'Workspace progress',
        "board.summary.title": 'Workspace progress',
        "board.summary.value": '{percent}%: {finished} of {total} tasks finished',
        "board.summary.detail": 'Finished {finished} of {total} tasks · sessions with a plan: {sessions}',
        "board.summary.pending": 'Waiting: {count}',
        "board.summary.progress": 'In progress: {count}',
        "board.summary.done": 'Done: {count}',
        "board.summary.failed": 'Errors: {count}',
        "board.tasks.aria": 'Tasks: {count}',
        "board.columnEmpty": 'Nothing here yet',
        "column.pending.title": 'Waiting',
        "column.pending.hint": 'Planned, not started yet',
        "column.progress.title": 'In progress',
        "column.progress.hint": 'Tasks being worked on right now',
        "column.done.title": 'Done',
        "column.done.hint": 'Completed tasks and errors',
        "status.pending": 'Waiting',
        "status.progress": 'In progress',
        "status.completed": 'Completed',
        "status.failed": 'Error',
        "elapsed.seconds": '{seconds} s',
        "elapsed.minutes": '{minutes} min {seconds} s',
        "elapsed.hours": '{hours} h {minutes} min',
        "agent.standard": 'Standard mode',
        "agent.chat": 'Chat mode',
        "agent.ptc": 'PTC mode',
        "agent.minimal": 'Minimal mode',
        "agent.cordis": 'Creator mode',
        "agent.unspecified": 'not specified',
        "agent.unspecifiedTitle": 'The agent preset is not recorded in this session',
        "agent.preset": 'Agent preset: {name}',
        "task.openSession": 'Open session “{title}”',
        "task.session": 'Session',
        "task.sessionId": 'Session ID: {id}',
        "task.id": 'ID',
        "task.agent": 'Agent',
        "task.progress.aria": 'Progress of task “{task}”',
        "task.progress.running": 'In progress',
        "task.progress.waiting": 'Waiting to continue; the session plan is {percent}% complete',
        "task.progress.runningMeta": 'In progress · {elapsed}',
        "task.progress.waitingMeta": 'Waiting to continue',
        "task.planPercent": 'Session plan: {percent}%',
        "task.failedTitle": 'Completed with an error',
        "task.reason": 'Reason: {reason}',
        "task.reason.unknown": 'the session ended its turn with an error without reporting details',
        "task.reason.stoppedByUser": 'stopped by the user',
        "task.reason.turnFailed": 'the turn ended with an error',
        "task.stop.title": "Stop all running work in this session, its agent and its subagents. The message queue will be cleared. When a task is in progress, later tasks will disappear from the plan.",
        "task.stop.blockedTitle": 'Only a running session can be stopped. This session has no active turn right now.',
        "task.stop.aria": 'Stop the work in session “{title}”',
        "task.stop.ariaBusy": 'Stopping the work in session “{title}”',
        "task.stop.stopping": 'Stopping…',
        "task.stop.action": 'Stop work',
        "task.stop.warning": "Cancels the agent and its subagents and clears the message queue. When a task is in progress, later tasks will disappear from the plan.",
        "task.stop.notice": 'Work in session “{title}” stopped. Reason: stopped by the user.',
        "task.stop.failed": 'Could not stop the work: {message}',
        "task.stop.retry": 'try again.',
        "task.refreshProjectionsFailed": 'Could not refresh the task projections',
        "task.commandUnavailableBuild": 'the stop command is unavailable in this DSH build.',
        "task.commandError": 'command error',
        "task.commandUnavailableSession": 'the stop command is unavailable in this session.',
        "task.commandRejected": 'the command rejected stopping the task.',
        "host.stop.noTask": 'Specify the task to stop.',
        "host.stop.notFound": 'The task was not found in this session’s current plan. The agent may have already updated the list.',
        "host.stop.notRunnable": 'Only a running task can be stopped.',
        "host.stop.idle": "The work is not running right now: the session has no active turn.",
        "host.stop.success": 'Task stopped. Later tasks were removed from the plan.',
        "host.stop.sessionSuccess": "Session work stopped.",
        "host.stop.partialFailure": 'Could not stop some of the session’s actions',
        "workspace.word": 'Workspace',
        "board.noPlan.title": "No todo_write plan",
        "board.noPlan.text": "The agent is working without a todo_write plan. Its work is shown below.",
        "activity.title": "Agent work",
        "activity.aria": "Agent work in the active Workspace",
        "activity.hint": "What the agents are doing now and what they did most recently, from the session logs.",
        "activity.steps": "Work items: {count}",
        "activity.state.thinking": "Thinking…",
        "activity.state.tool": "Running a tool…",
        "activity.state.waiting": "Waiting for your response",
        "activity.state.working": "Working…",
        "activity.state.completed": "Turn completed",
        "activity.state.failed": "Turn failed",
        "activity.state.stopped": "Turn stopped",
        "activity.state.finished": "Turn finished",
        "activity.state.idle": "Idle",
        "activity.turn": "Turn {turn}",
        "activity.step": "Turn {turn} · step {step}",
        "activity.updatedAgo": "{elapsed} ago",
        "activity.item.thought": "Thought",
        "activity.item.answer": "Answer",
        "activity.item.running": "running",
        "activity.item.done": "done",
        "activity.item.failed": "failed",
        "activity.item.stopped": "stopped",
        "sessions.title": "Sessions",
        "sessions.hint": "Sessions in the active Workspace, grouped by where their work stands.",
        "sessions.count": "Sessions: {count}",
        "sessions.currentTask": "Current task",
        "sessions.planTasks": "Unfinished plan",
        "sessions.noTask": "No todo_write task in progress",
        "sessions.details.action": "Details",
        "sessions.details.aria": "Open details for session “{title}”",
        "sessions.planned.title": "Planned",
        "sessions.planned.hint": "Not running now; an unfinished todo_write plan remains.",
        "sessions.running.title": "Running",
        "sessions.running.hint": "The Agent is working, waiting for your response, or has a running subagent.",
        "sessions.done.title": "Completed",
        "sessions.done.hint": "Work has already run and finished in these Sessions.",
        "sessions.empty.title": "No Sessions with work yet",
        "sessions.empty.text": "Sessions appear here when they have an unfinished todo_write plan, an Agent working right now, or work that has finished.",
        "session.back": "Back to the task board",
        "session.tasks.title": "todo_write tasks",
        "session.tasks.hint": "Select a task to see what the agent and its subagents are doing.",
        "task.details.action": "Details",
        "task.details.aria": "Open details for task “{task}”",
        "task.back": "Back to the session’s tasks",
        "activity.subagents": "Subagents",
        "activity.noActivity": "No activity recorded for this session yet.",
        "activity.state.subagents": "Subagents working…",
      },
      ru: {
        "nav.title": 'Доска задач',
        "board.aria": 'Доска задач рабочего пространства',
        "board.subtitle": "Сессии активного рабочего пространства в колонках «Запланированные», «Выполняющиеся» и «Выполненные».",
        "board.refresh": 'Обновить',
        "board.refreshing": 'Обновляем…',
        "board.refreshFailed": 'Не удалось обновить данные. Показаны последние известные значения — попробуйте ещё раз.',
        "board.projectionIssues": 'Не удалось прочитать данные {count} сессий. Нажмите «Обновить», чтобы повторить.',
        "board.loading.title": 'Загружаем рабочие пространства…',
        "board.loading.text": 'Доска получит список рабочих пространств и их сессий.',
        "board.workspaceError.title": 'Не удалось загрузить список рабочих пространств',
        "board.workspaceError.message": '{message}. Перезагрузите страницу, чтобы повторить подключение к списку рабочих пространств.',
        "board.workspaceError.plain": 'Перезагрузите страницу, чтобы повторить подключение к списку рабочих пространств.',
        "board.noWorkspace.title": 'Нет активного рабочего пространства',
        "board.noWorkspace.text": 'Добавьте рабочее пространство в боковой панели и начните сессию. После этого задачи из её плана появятся на доске.',
        "board.workspace.aria": 'Выбор рабочего пространства',
        "board.workspace.active": 'Активное рабочее пространство',
        "board.legend.aria": 'Обозначения',
        "board.legend.pending": 'Ожидает',
        "board.legend.progress": 'Выполняется',
        "board.legend.done": 'Готово',
        "board.legend.error": 'Ошибка',
        "board.sessionsLoading.title": 'Загружаем сессии рабочего пространства…',
        "board.sessionsLoading.text": 'Проверяем планы задач и работу агента в сессиях этого рабочего пространства.',
        "board.empty.title": 'В этом рабочем пространстве пока нет задач',
        "board.empty.text": 'Задачи появляются здесь, когда агент составляет план через todo_write в любой неархивной сессии этого рабочего пространства.',
        "board.summary.aria": 'Прогресс рабочего пространства',
        "board.summary.title": 'Прогресс рабочего пространства',
        "board.summary.value": '{percent}%: {finished} из {total} задач завершено',
        "board.summary.detail": 'Завершено {finished} из {total} задач · сессий с планом: {sessions}',
        "board.summary.pending": 'Ожидают: {count}',
        "board.summary.progress": 'Выполняются: {count}',
        "board.summary.done": 'Готово: {count}',
        "board.summary.failed": 'Ошибки: {count}',
        "board.tasks.aria": 'Задач: {count}',
        "board.columnEmpty": 'Пока пусто',
        "column.pending.title": 'Ожидает выполнения',
        "column.pending.hint": 'Запланировано, ещё не начато',
        "column.progress.title": 'Выполняется',
        "column.progress.hint": 'Задачи в работе прямо сейчас',
        "column.done.title": 'Выполнена',
        "column.done.hint": 'Готовые задачи и ошибки',
        "status.pending": 'Ожидает выполнения',
        "status.progress": 'Выполняется',
        "status.completed": 'Выполнена',
        "status.failed": 'Ошибка',
        "elapsed.seconds": '{seconds} с',
        "elapsed.minutes": '{minutes} мин {seconds} с',
        "elapsed.hours": '{hours} ч {minutes} мин',
        "agent.standard": 'Стандартный режим',
        "agent.chat": 'Режим чата',
        "agent.ptc": 'Режим PTC',
        "agent.minimal": 'Минимальный режим',
        "agent.cordis": 'Режим автора',
        "agent.unspecified": 'не указан',
        "agent.unspecifiedTitle": 'Пресет агента не записан в этой сессии',
        "agent.preset": 'Пресет агента: {name}',
        "task.openSession": 'Открыть сессию «{title}»',
        "task.session": 'Сессия',
        "task.sessionId": 'ID сессии: {id}',
        "task.id": 'ID',
        "task.agent": 'Агент',
        "task.progress.aria": 'Прогресс выполнения задачи «{task}»',
        "task.progress.running": 'Выполняется',
        "task.progress.waiting": 'Ожидает продолжения, план сессии выполнен на {percent}%',
        "task.progress.runningMeta": 'Выполняется · {elapsed}',
        "task.progress.waitingMeta": 'Ожидает продолжения',
        "task.planPercent": 'План сессии: {percent}%',
        "task.failedTitle": 'Выполнено с ошибкой',
        "task.reason": 'Причина: {reason}',
        "task.reason.unknown": 'сессия завершила ход с ошибкой, не сообщив подробности',
        "task.reason.stoppedByUser": 'прекращена пользователем',
        "task.reason.turnFailed": 'Ход выполнения завершился с ошибкой',
        "task.stop.title": "Остановить всю выполняющуюся работу в сессии, её агента и субагентов. Очередь сообщений будет очищена. Если есть выполняющаяся задача, последующие задачи исчезнут из плана.",
        "task.stop.blockedTitle": 'Остановить можно только выполняющуюся сессию. Сейчас у неё нет активного хода.',
        "task.stop.aria": 'Остановить работу в сессии «{title}»',
        "task.stop.ariaBusy": 'Останавливаем работу в сессии «{title}»',
        "task.stop.stopping": 'Останавливаем…',
        "task.stop.action": 'Остановить работу',
        "task.stop.warning": "Отменит агента и его субагентов, очистит очередь сообщений. Если есть выполняющаяся задача, последующие задачи исчезнут из плана.",
        "task.stop.notice": 'Работа в сессии «{title}» остановлена. Причина: прекращена пользователем.',
        "task.stop.failed": 'Не удалось остановить работу: {message}',
        "task.stop.retry": 'попробуйте ещё раз.',
        "task.refreshProjectionsFailed": 'Не удалось обновить проекции задач',
        "task.commandUnavailableBuild": 'команда остановки недоступна в этой сборке DSH.',
        "task.commandError": 'ошибка команды',
        "task.commandUnavailableSession": 'команда остановки недоступна в этой сессии.',
        "task.commandRejected": 'команда отклонила остановку задачи.',
        "host.stop.noTask": 'Укажите задачу, которую нужно остановить.',
        "host.stop.notFound": 'Задача не найдена в текущем плане этой сессии. Возможно, агент уже обновил список.',
        "host.stop.notRunnable": 'Остановить можно только выполняющуюся задачу.',
        "host.stop.idle": "Работа сейчас не выполняется: у сессии нет активного хода.",
        "host.stop.success": 'Задача остановлена. Последующие задачи убраны из плана.',
        "host.stop.sessionSuccess": "Работа сессии остановлена.",
        "host.stop.partialFailure": 'Не удалось остановить часть действий сессии',
        "workspace.word": 'Рабочее пространство',
        "board.noPlan.title": "Плана todo_write нет",
        "board.noPlan.text": "Агент работает без плана todo_write. Его работа показана ниже.",
        "activity.title": "Работа агента",
        "activity.aria": "Работа агентов в активном рабочем пространстве",
        "activity.hint": "Что агенты делают сейчас и что успели сделать — из журналов сессий.",
        "activity.steps": "Элементы работы: {count}",
        "activity.state.thinking": "Думает…",
        "activity.state.tool": "Выполняет инструмент…",
        "activity.state.waiting": "Ждёт вашего ответа",
        "activity.state.working": "Работает…",
        "activity.state.completed": "Ход завершён",
        "activity.state.failed": "Ход завершился с ошибкой",
        "activity.state.stopped": "Ход остановлен",
        "activity.state.finished": "Ход завершён",
        "activity.state.idle": "Нет активности",
        "activity.turn": "Ход {turn}",
        "activity.step": "Ход {turn} · шаг {step}",
        "activity.updatedAgo": "{elapsed} назад",
        "activity.item.thought": "Размышление",
        "activity.item.answer": "Ответ",
        "activity.item.running": "выполняется",
        "activity.item.done": "готово",
        "activity.item.failed": "ошибка",
        "activity.item.stopped": "остановлено",
        "sessions.title": "Сессии",
        "sessions.hint": "Сессии активного рабочего пространства, сгруппированные по этапу работы.",
        "sessions.count": "Сессий: {count}",
        "sessions.currentTask": "Текущая задача",
        "sessions.planTasks": "Незавершённый план",
        "sessions.noTask": "Нет выполняющейся задачи todo_write",
        "sessions.details.action": "Подробнее",
        "sessions.details.aria": "Открыть сведения о сессии «{title}»",
        "sessions.planned.title": "Запланированные",
        "sessions.planned.hint": "Сейчас не выполняются; остался незавершённый план todo_write.",
        "sessions.running.title": "Выполняющиеся",
        "sessions.running.hint": "Агент работает, ждёт вашего ответа или в сессии работает субагент.",
        "sessions.done.title": "Выполненные",
        "sessions.done.hint": "Работа в этих сессиях уже выполнялась и завершилась.",
        "sessions.empty.title": "Пока нет сессий с работой",
        "sessions.empty.text": "Сессии появятся здесь, когда у них будет незавершённый план todo_write, агент, работающий прямо сейчас, или уже завершённая работа.",
        "session.back": "Назад к доске задач",
        "session.tasks.title": "Задачи todo_write",
        "session.tasks.hint": "Выберите задачу, чтобы увидеть, что делают агент и его субагенты.",
        "task.details.action": "Подробнее",
        "task.details.aria": "Открыть сведения о задаче «{task}»",
        "task.back": "Назад к задачам сессии",
        "activity.subagents": "Субагенты",
        "activity.noActivity": "Для этой сессии пока нет записанной активности.",
        "activity.state.subagents": "Работают субагенты…",
      },
      zh: {
        "nav.title": '任务看板',
        "board.aria": '工作区任务看板',
        "board.subtitle": "活动工作区中的会话，分为“已计划”“进行中”和“已完成”。",
        "board.refresh": '刷新',
        "board.refreshing": '正在刷新…',
        "board.refreshFailed": '无法刷新数据。当前显示的是最近一次已知的值，请重试。',
        "board.projectionIssues": '无法读取 {count} 个会话的数据。请选择“刷新”重试。',
        "board.loading.title": '正在加载工作区…',
        "board.loading.text": '看板将加载工作区列表及其会话。',
        "board.workspaceError.title": '无法加载工作区列表',
        "board.workspaceError.message": '{message}。请重新加载页面以重新连接工作区列表。',
        "board.workspaceError.plain": '请重新加载页面以重新连接工作区列表。',
        "board.noWorkspace.title": '没有活动工作区',
        "board.noWorkspace.text": '请在侧边栏添加工作区并开始会话。之后，其计划中的任务会出现在看板上。',
        "board.workspace.aria": '选择工作区',
        "board.workspace.active": '活动工作区',
        "board.legend.aria": '图例',
        "board.legend.pending": '等待中',
        "board.legend.progress": '进行中',
        "board.legend.done": '已完成',
        "board.legend.error": '错误',
        "board.sessionsLoading.title": '正在加载工作区会话…',
        "board.sessionsLoading.text": '正在检查此工作区各会话中的任务计划与智能体工作。',
        "board.empty.title": '此工作区暂无任务',
        "board.empty.text": '当智能体在此工作区的任一未归档会话中使用 todo_write 创建计划时，任务会显示在这里。',
        "board.summary.aria": '工作区进度',
        "board.summary.title": '工作区进度',
        "board.summary.value": '{percent}%：{total} 个任务中已完成 {finished} 个',
        "board.summary.detail": '已完成 {finished}/{total} 个任务 · 有计划会话：{sessions}',
        "board.summary.pending": '等待中：{count}',
        "board.summary.progress": '进行中：{count}',
        "board.summary.done": '已完成：{count}',
        "board.summary.failed": '错误：{count}',
        "board.tasks.aria": '任务数：{count}',
        "board.columnEmpty": '暂无内容',
        "column.pending.title": '等待中',
        "column.pending.hint": '已计划，尚未开始',
        "column.progress.title": '进行中',
        "column.progress.hint": '正在处理的任务',
        "column.done.title": '已完成',
        "column.done.hint": '已完成的任务和错误',
        "status.pending": '等待中',
        "status.progress": '进行中',
        "status.completed": '已完成',
        "status.failed": '错误',
        "elapsed.seconds": '{seconds} 秒',
        "elapsed.minutes": '{minutes} 分 {seconds} 秒',
        "elapsed.hours": '{hours} 小时 {minutes} 分',
        "agent.standard": '标准模式',
        "agent.chat": '聊天模式',
        "agent.ptc": 'PTC 模式',
        "agent.minimal": '极简模式',
        "agent.cordis": '创造模式',
        "agent.unspecified": '未指定',
        "agent.unspecifiedTitle": '此会话未记录智能体预设',
        "agent.preset": '智能体预设：{name}',
        "task.openSession": '打开会话“{title}”',
        "task.session": '会话',
        "task.sessionId": '会话 ID：{id}',
        "task.id": 'ID',
        "task.agent": '智能体',
        "task.progress.aria": '任务“{task}”的进度',
        "task.progress.running": '进行中',
        "task.progress.waiting": '等待继续，会话计划已完成 {percent}%',
        "task.progress.runningMeta": '进行中 · {elapsed}',
        "task.progress.waitingMeta": '等待继续',
        "task.planPercent": '会话计划：{percent}%',
        "task.failedTitle": '已完成但出现错误',
        "task.reason": '原因：{reason}',
        "task.reason.unknown": '会话在结束本轮时出错，但未提供详细信息',
        "task.reason.stoppedByUser": '已被用户停止',
        "task.reason.turnFailed": '本轮执行出错',
        "task.stop.title": "停止此会话中所有正在运行的工作、其智能体及其子智能体。消息队列将被清空。若有正在运行的任务，后续任务将从计划中消失。",
        "task.stop.blockedTitle": '只能停止正在运行的会话。此会话当前没有活动轮次。',
        "task.stop.aria": '停止会话“{title}”中的工作',
        "task.stop.ariaBusy": '正在停止会话“{title}”中的工作',
        "task.stop.stopping": '正在停止…',
        "task.stop.action": '停止工作',
        "task.stop.warning": "将取消智能体及其子智能体，并清空消息队列。若有正在运行的任务，后续任务将从计划中消失。",
        "task.stop.notice": '会话“{title}”中的工作已停止。原因：已被用户停止。',
        "task.stop.failed": '无法停止工作：{message}',
        "task.stop.retry": '请重试。',
        "task.refreshProjectionsFailed": '无法刷新任务投影',
        "task.commandUnavailableBuild": '此 DSH 版本不提供停止命令。',
        "task.commandError": '命令错误',
        "task.commandUnavailableSession": '此会话不提供停止命令。',
        "task.commandRejected": '命令拒绝了停止任务的请求。',
        "host.stop.noTask": '请指定要停止的任务。',
        "host.stop.notFound": '在当前会话的计划中未找到该任务。智能体可能已经更新了列表。',
        "host.stop.notRunnable": '只能停止正在运行的任务。',
        "host.stop.idle": "工作当前未在运行：会话没有活动的轮次。",
        "host.stop.success": '任务已停止。后续任务已从计划中移除。',
        "host.stop.sessionSuccess": "会话工作已停止。",
        "host.stop.partialFailure": '无法停止会话的部分操作',
        "workspace.word": '工作区',
        "board.noPlan.title": "暂无 todo_write 计划",
        "board.noPlan.text": "智能体在没有 todo_write 计划的情况下工作。其工作显示在下方。",
        "activity.title": "智能体工作",
        "activity.aria": "活动工作区中的智能体工作",
        "activity.hint": "智能体现在在做什么、最近做了什么——来自会话日志。",
        "activity.steps": "工作项：{count}",
        "activity.state.thinking": "正在思考…",
        "activity.state.tool": "正在运行工具…",
        "activity.state.waiting": "等待你的回复",
        "activity.state.working": "正在工作…",
        "activity.state.completed": "回合已完成",
        "activity.state.failed": "回合失败",
        "activity.state.stopped": "回合已停止",
        "activity.state.finished": "回合已结束",
        "activity.state.idle": "空闲",
        "activity.turn": "回合 {turn}",
        "activity.step": "回合 {turn} · 步骤 {step}",
        "activity.updatedAgo": "{elapsed}前",
        "activity.item.thought": "思考",
        "activity.item.answer": "回答",
        "activity.item.running": "运行中",
        "activity.item.done": "已完成",
        "activity.item.failed": "失败",
        "activity.item.stopped": "已停止",
        "sessions.title": "会话",
        "sessions.hint": "活动工作区中的会话，按工作阶段分组。",
        "sessions.count": "会话：{count}",
        "sessions.currentTask": "当前任务",
        "sessions.planTasks": "未完成的计划",
        "sessions.noTask": "没有进行中的 todo_write 任务",
        "sessions.details.action": "详情",
        "sessions.details.aria": "打开会话“{title}”的详情",
        "sessions.planned.title": "已计划",
        "sessions.planned.hint": "当前未运行；仍有未完成的 todo_write 计划。",
        "sessions.running.title": "进行中",
        "sessions.running.hint": "智能体正在工作、等待你的回复，或有子代理正在运行。",
        "sessions.done.title": "已完成",
        "sessions.done.hint": "这些会话中的工作已经执行并结束。",
        "sessions.empty.title": "还没有带工作的会话",
        "sessions.empty.text": "当会话有未完成的 todo_write 计划、智能体正在工作或工作已经结束时，会显示在这里。",
        "session.back": "返回任务看板",
        "session.tasks.title": "todo_write 任务",
        "session.tasks.hint": "选择任务以查看智能体及其子代理正在做什么。",
        "task.details.action": "详情",
        "task.details.aria": "打开任务“{task}”的详情",
        "task.back": "返回会话任务",
        "activity.subagents": "子代理",
        "activity.noActivity": "此会话尚未记录活动。",
        "activity.state.subagents": "子代理正在工作…",
      },
      ja: {
        "nav.title": 'タスクボード',
        "board.aria": 'ワークスペースのタスクボード',
        "board.subtitle": "アクティブなワークスペースのセッションを「予定」「実行中」「完了」に分けて表示します。",
        "board.refresh": '更新',
        "board.refreshing": '更新中…',
        "board.refreshFailed": 'データを更新できませんでした。最後に取得した値を表示しています。もう一度お試しください。',
        "board.projectionIssues": '{count} 個のセッションのデータを読み込めませんでした。「更新」を選択して再試行してください。',
        "board.loading.title": 'ワークスペースを読み込み中…',
        "board.loading.text": 'ボードにワークスペースとそのセッションの一覧が読み込まれます。',
        "board.workspaceError.title": 'ワークスペース一覧を読み込めませんでした',
        "board.workspaceError.message": '{message}。ページを再読み込みしてワークスペース一覧に再接続してください。',
        "board.workspaceError.plain": 'ページを再読み込みしてワークスペース一覧に再接続してください。',
        "board.noWorkspace.title": 'アクティブなワークスペースはありません',
        "board.noWorkspace.text": 'サイドバーでワークスペースを追加し、セッションを開始してください。その後、プランのタスクがボードに表示されます。',
        "board.workspace.aria": 'ワークスペースを選択',
        "board.workspace.active": 'アクティブなワークスペース',
        "board.legend.aria": '凡例',
        "board.legend.pending": '待機中',
        "board.legend.progress": '進行中',
        "board.legend.done": '完了',
        "board.legend.error": 'エラー',
        "board.sessionsLoading.title": 'ワークスペースのセッションを読み込み中…',
        "board.sessionsLoading.text": 'このワークスペースのセッションでタスクプランとエージェントの作業を確認しています。',
        "board.empty.title": 'このワークスペースにはまだタスクがありません',
        "board.empty.text": 'エージェントがこのワークスペースのアーカイブされていないセッションで todo_write を使用してプランを作成すると、タスクがここに表示されます。',
        "board.summary.aria": 'ワークスペースの進捗',
        "board.summary.title": 'ワークスペースの進捗',
        "board.summary.value": '{percent}%：{total} 件中 {finished} 件のタスクが完了',
        "board.summary.detail": '完了 {finished}/{total} タスク · プランがあるセッション：{sessions}',
        "board.summary.pending": '待機中：{count}',
        "board.summary.progress": '進行中：{count}',
        "board.summary.done": '完了：{count}',
        "board.summary.failed": 'エラー：{count}',
        "board.tasks.aria": 'タスク数：{count}',
        "board.columnEmpty": 'まだ何もありません',
        "column.pending.title": '待機中',
        "column.pending.hint": '予定済み、未着手',
        "column.progress.title": '進行中',
        "column.progress.hint": '現在作業中のタスク',
        "column.done.title": '完了',
        "column.done.hint": '完了したタスクとエラー',
        "status.pending": '待機中',
        "status.progress": '進行中',
        "status.completed": '完了',
        "status.failed": 'エラー',
        "elapsed.seconds": '{seconds} 秒',
        "elapsed.minutes": '{minutes} 分 {seconds} 秒',
        "elapsed.hours": '{hours} 時間 {minutes} 分',
        "agent.standard": '標準モード',
        "agent.chat": 'チャットモード',
        "agent.ptc": 'PTC モード',
        "agent.minimal": '最小モード',
        "agent.cordis": 'クリエイターモード',
        "agent.unspecified": '未指定',
        "agent.unspecifiedTitle": 'このセッションにはエージェントプリセットが記録されていません',
        "agent.preset": 'エージェントプリセット：{name}',
        "task.openSession": 'セッション「{title}」を開く',
        "task.session": 'セッション',
        "task.sessionId": 'セッション ID：{id}',
        "task.id": 'ID',
        "task.agent": 'エージェント',
        "task.progress.aria": 'タスク「{task}」の進捗',
        "task.progress.running": '進行中',
        "task.progress.waiting": '再開待ち。セッションプランの完了率は {percent}% です',
        "task.progress.runningMeta": '進行中 · {elapsed}',
        "task.progress.waitingMeta": '再開待ち',
        "task.planPercent": 'セッションプラン：{percent}%',
        "task.failedTitle": 'エラーで完了',
        "task.reason": '原因：{reason}',
        "task.reason.unknown": 'セッションは詳細を報告せずにエラーでターンを終了しました',
        "task.reason.stoppedByUser": 'ユーザーによって停止されました',
        "task.reason.turnFailed": 'ターンがエラーで終了しました',
        "task.stop.title": "このセッションで実行中のすべての作業、そのエージェント、サブエージェントを停止します。メッセージキューはクリアされます。実行中のタスクがある場合、後続のタスクはプランから削除されます。",
        "task.stop.blockedTitle": '停止できるのは実行中のセッションのみです。このセッションには現在アクティブなターンがありません。',
        "task.stop.aria": 'セッション「{title}」の作業を停止',
        "task.stop.ariaBusy": 'セッション「{title}」の作業を停止中',
        "task.stop.stopping": '停止中…',
        "task.stop.action": '作業を停止',
        "task.stop.warning": "エージェントとサブエージェントをキャンセルし、メッセージキューをクリアします。実行中のタスクがある場合、後続のタスクはプランから削除されます。",
        "task.stop.notice": 'セッション「{title}」の作業を停止しました。原因：ユーザーによって停止されました。',
        "task.stop.failed": '作業を停止できませんでした：{message}',
        "task.stop.retry": 'もう一度お試しください。',
        "task.refreshProjectionsFailed": 'タスクのプロジェクションを更新できませんでした',
        "task.commandUnavailableBuild": 'この DSH ビルドでは停止コマンドを利用できません。',
        "task.commandError": 'コマンドエラー',
        "task.commandUnavailableSession": 'このセッションでは停止コマンドを利用できません。',
        "task.commandRejected": 'コマンドがタスクの停止を拒否しました。',
        "host.stop.noTask": '停止するタスクを指定してください。',
        "host.stop.notFound": 'このセッションの現在のプランにタスクが見つかりませんでした。エージェントがすでにリストを更新した可能性があります。',
        "host.stop.notRunnable": '停止できるのは実行中のタスクのみです。',
        "host.stop.idle": "作業は現在実行中ではありません。セッションにアクティブなターンがありません。",
        "host.stop.success": 'タスクを停止しました。後続のタスクはプランから削除されました。',
        "host.stop.sessionSuccess": "セッションの作業を停止しました。",
        "host.stop.partialFailure": 'セッションの一部の操作を停止できませんでした',
        "workspace.word": 'ワークスペース',
        "board.noPlan.title": "todo_write の計画はありません",
        "board.noPlan.text": "エージェントは todo_write の計画なしで作業しています。作業は下に表示されます。",
        "activity.title": "エージェントの作業",
        "activity.aria": "アクティブなワークスペースのエージェントの作業",
        "activity.hint": "エージェントが今していることと最近の作業 — セッションログから。",
        "activity.steps": "作業項目: {count}",
        "activity.state.thinking": "思考中…",
        "activity.state.tool": "ツールを実行中…",
        "activity.state.waiting": "あなたの回答を待っています",
        "activity.state.working": "作業中…",
        "activity.state.completed": "ターン完了",
        "activity.state.failed": "ターン失敗",
        "activity.state.stopped": "ターン停止",
        "activity.state.finished": "ターン終了",
        "activity.state.idle": "待機中",
        "activity.turn": "ターン {turn}",
        "activity.step": "ターン {turn} · ステップ {step}",
        "activity.updatedAgo": "{elapsed}前",
        "activity.item.thought": "思考",
        "activity.item.answer": "回答",
        "activity.item.running": "実行中",
        "activity.item.done": "完了",
        "activity.item.failed": "失敗",
        "activity.item.stopped": "停止",
        "sessions.title": "セッション",
        "sessions.hint": "アクティブなワークスペースのセッションを、作業の段階別に表示します。",
        "sessions.count": "セッション: {count}",
        "sessions.currentTask": "現在のタスク",
        "sessions.planTasks": "未完了のプラン",
        "sessions.noTask": "進行中の todo_write タスクはありません",
        "sessions.details.action": "詳細",
        "sessions.details.aria": "セッション「{title}」の詳細を開く",
        "sessions.planned.title": "予定",
        "sessions.planned.hint": "現在は実行されていません。未完了の todo_write プランがあります。",
        "sessions.running.title": "実行中",
        "sessions.running.hint": "エージェントが作業中、回答を待機中、またはサブエージェントが実行中です。",
        "sessions.done.title": "完了",
        "sessions.done.hint": "これらのセッションでは作業が実行され、終了しています。",
        "sessions.empty.title": "作業のあるセッションはまだありません",
        "sessions.empty.text": "未完了の todo_write プラン、現在作業中のエージェント、または終了した作業があるセッションがここに表示されます。",
        "session.back": "タスクボードに戻る",
        "session.tasks.title": "todo_write タスク",
        "session.tasks.hint": "タスクを選択すると、エージェントとサブエージェントがしていることが表示されます。",
        "task.details.action": "詳細",
        "task.details.aria": "タスク「{task}」の詳細を開く",
        "task.back": "セッションのタスクに戻る",
        "activity.subagents": "サブエージェント",
        "activity.noActivity": "このセッションにはまだ記録されたアクティビティがありません。",
        "activity.state.subagents": "サブエージェントが作業中…",
      },
      es: {
        "nav.title": 'Tablero de tareas',
        "board.aria": 'Tablero de tareas del espacio de trabajo',
        "board.subtitle": "Sesiones del espacio de trabajo activo agrupadas en Planificadas, En curso y Completadas.",
        "board.refresh": 'Actualizar',
        "board.refreshing": 'Actualizando…',
        "board.refreshFailed": 'No se pudieron actualizar los datos. Se muestran los últimos valores conocidos; inténtalo de nuevo.',
        "board.projectionIssues": 'No se pudieron leer los datos de {count} sesiones. Selecciona Actualizar para intentarlo de nuevo.',
        "board.loading.title": 'Cargando espacios de trabajo…',
        "board.loading.text": 'El tablero cargará la lista de espacios de trabajo y sus sesiones.',
        "board.workspaceError.title": 'No se pudo cargar la lista de espacios de trabajo',
        "board.workspaceError.message": '{message}. Recarga la página para volver a conectarte a la lista de espacios de trabajo.',
        "board.workspaceError.plain": 'Recarga la página para volver a conectarte a la lista de espacios de trabajo.',
        "board.noWorkspace.title": 'No hay ningún espacio de trabajo activo',
        "board.noWorkspace.text": 'Añade un espacio de trabajo en la barra lateral e inicia una sesión. Las tareas de su plan aparecerán entonces en el tablero.',
        "board.workspace.aria": 'Elegir espacio de trabajo',
        "board.workspace.active": 'Espacio de trabajo activo',
        "board.legend.aria": 'Leyenda',
        "board.legend.pending": 'En espera',
        "board.legend.progress": 'En curso',
        "board.legend.done": 'Completadas',
        "board.legend.error": 'Error',
        "board.sessionsLoading.title": 'Cargando sesiones del espacio de trabajo…',
        "board.sessionsLoading.text": 'Comprobando los planes de tareas y el trabajo de los agentes en las sesiones de este espacio de trabajo.',
        "board.empty.title": 'Aún no hay tareas en este espacio de trabajo',
        "board.empty.text": 'Las tareas aparecen aquí cuando un agente crea un plan con todo_write en cualquier sesión no archivada de este espacio de trabajo.',
        "board.summary.aria": 'Progreso del espacio de trabajo',
        "board.summary.title": 'Progreso del espacio de trabajo',
        "board.summary.value": '{percent}%: {finished} de {total} tareas finalizadas',
        "board.summary.detail": 'Finalizadas {finished} de {total} tareas · sesiones con un plan: {sessions}',
        "board.summary.pending": 'En espera: {count}',
        "board.summary.progress": 'En curso: {count}',
        "board.summary.done": 'Completadas: {count}',
        "board.summary.failed": 'Errores: {count}',
        "board.tasks.aria": 'Tareas: {count}',
        "board.columnEmpty": 'Aún no hay nada',
        "column.pending.title": 'En espera',
        "column.pending.hint": 'Planificada, aún sin empezar',
        "column.progress.title": 'En curso',
        "column.progress.hint": 'Tareas en las que se está trabajando ahora mismo',
        "column.done.title": 'Completadas',
        "column.done.hint": 'Tareas terminadas y errores',
        "status.pending": 'En espera',
        "status.progress": 'En curso',
        "status.completed": 'Completada',
        "status.failed": 'Error',
        "elapsed.seconds": '{seconds} s',
        "elapsed.minutes": '{minutes} min {seconds} s',
        "elapsed.hours": '{hours} h {minutes} min',
        "agent.standard": 'Modo estándar',
        "agent.chat": 'Modo chat',
        "agent.ptc": 'Modo PTC',
        "agent.minimal": 'Modo mínimo',
        "agent.cordis": 'Modo creador',
        "agent.unspecified": 'no especificado',
        "agent.unspecifiedTitle": 'El agente preestablecido no está registrado en esta sesión',
        "agent.preset": 'Agente preestablecido: {name}',
        "task.openSession": 'Abrir sesión «{title}»',
        "task.session": 'Sesión',
        "task.sessionId": 'ID de sesión: {id}',
        "task.id": 'ID',
        "task.agent": 'Agente',
        "task.progress.aria": 'Progreso de la tarea «{task}»',
        "task.progress.running": 'En curso',
        "task.progress.waiting": 'En espera de continuar; el plan de la sesión está completado al {percent} %',
        "task.progress.runningMeta": 'En curso · {elapsed}',
        "task.progress.waitingMeta": 'En espera de continuar',
        "task.planPercent": 'Plan de la sesión: {percent} %',
        "task.failedTitle": 'Completada con error',
        "task.reason": 'Motivo: {reason}',
        "task.reason.unknown": 'la sesión terminó su turno con un error sin indicar detalles',
        "task.reason.stoppedByUser": 'detenida por el usuario',
        "task.reason.turnFailed": 'el turno terminó con un error',
        "task.stop.title": "Detener todo el trabajo en curso de esta sesión, su agente y sus subagentes. Se vaciará la cola de mensajes. Si hay una tarea en curso, las tareas posteriores desaparecerán del plan.",
        "task.stop.blockedTitle": 'Solo se puede detener una sesión en curso. Esta sesión no tiene ningún turno activo ahora mismo.',
        "task.stop.aria": 'Detener el trabajo de la sesión «{title}»',
        "task.stop.ariaBusy": 'Deteniendo el trabajo de la sesión «{title}»',
        "task.stop.stopping": 'Deteniendo…',
        "task.stop.action": 'Detener trabajo',
        "task.stop.warning": "Cancelará el agente y sus subagentes y vaciará la cola de mensajes. Si hay una tarea en curso, las tareas posteriores desaparecerán del plan.",
        "task.stop.notice": 'Trabajo de la sesión «{title}» detenido. Motivo: detenido por el usuario.',
        "task.stop.failed": 'No se pudo detener el trabajo: {message}',
        "task.stop.retry": 'inténtalo de nuevo.',
        "task.refreshProjectionsFailed": 'No se pudieron actualizar las proyecciones de tareas',
        "task.commandUnavailableBuild": 'el comando de detención no está disponible en esta compilación de DSH.',
        "task.commandError": 'error del comando',
        "task.commandUnavailableSession": 'el comando de detención no está disponible en esta sesión.',
        "task.commandRejected": 'el comando rechazó la detención de la tarea.',
        "host.stop.noTask": 'Indica la tarea que quieres detener.',
        "host.stop.notFound": 'La tarea no se encontró en el plan actual de esta sesión. Es posible que el agente ya haya actualizado la lista.',
        "host.stop.notRunnable": 'Solo se puede detener una tarea en curso.',
        "host.stop.idle": "El trabajo no se está ejecutando ahora: la sesión no tiene un turno activo.",
        "host.stop.success": 'Tarea detenida. Las tareas posteriores se eliminaron del plan.',
        "host.stop.sessionSuccess": "Trabajo de la sesión detenido.",
        "host.stop.partialFailure": 'No se pudieron detener algunas acciones de la sesión',
        "workspace.word": 'Espacio de trabajo',
        "board.noPlan.title": "No hay plan de todo_write",
        "board.noPlan.text": "El agente trabaja sin un plan de todo_write. Su trabajo se muestra abajo.",
        "activity.title": "Trabajo del agente",
        "activity.aria": "Trabajo de los agentes en el espacio de trabajo activo",
        "activity.hint": "Qué hacen los agentes ahora y qué hicieron recientemente, según los registros de sesión.",
        "activity.steps": "Elementos de trabajo: {count}",
        "activity.state.thinking": "Pensando…",
        "activity.state.tool": "Ejecutando una herramienta…",
        "activity.state.waiting": "Esperando tu respuesta",
        "activity.state.working": "Trabajando…",
        "activity.state.completed": "Turno completado",
        "activity.state.failed": "El turno falló",
        "activity.state.stopped": "Turno detenido",
        "activity.state.finished": "Turno terminado",
        "activity.state.idle": "Inactivo",
        "activity.turn": "Turno {turn}",
        "activity.step": "Turno {turn} · paso {step}",
        "activity.updatedAgo": "hace {elapsed}",
        "activity.item.thought": "Pensamiento",
        "activity.item.answer": "Respuesta",
        "activity.item.running": "en ejecución",
        "activity.item.done": "hecho",
        "activity.item.failed": "falló",
        "activity.item.stopped": "detenido",
        "sessions.title": "Sesiones",
        "sessions.hint": "Sesiones del espacio de trabajo activo, agrupadas según el estado de su trabajo.",
        "sessions.count": "Sesiones: {count}",
        "sessions.currentTask": "Tarea actual",
        "sessions.planTasks": "Plan sin terminar",
        "sessions.noTask": "No hay ninguna tarea de todo_write en curso",
        "sessions.details.action": "Detalles",
        "sessions.details.aria": "Abrir detalles de la sesión «{title}»",
        "sessions.planned.title": "Planificadas",
        "sessions.planned.hint": "No se están ejecutando ahora; queda un plan de todo_write sin terminar.",
        "sessions.running.title": "En curso",
        "sessions.running.hint": "El agente está trabajando, esperando tu respuesta o tiene un subagente en ejecución.",
        "sessions.done.title": "Completadas",
        "sessions.done.hint": "El trabajo de estas sesiones ya se ejecutó y terminó.",
        "sessions.empty.title": "Aún no hay sesiones con trabajo",
        "sessions.empty.text": "Las sesiones aparecen aquí cuando tienen un plan de todo_write sin terminar, un agente trabajando ahora o un trabajo ya terminado.",
        "session.back": "Volver al tablero de tareas",
        "session.tasks.title": "Tareas de todo_write",
        "session.tasks.hint": "Selecciona una tarea para ver qué están haciendo el agente y sus subagentes.",
        "task.details.action": "Detalles",
        "task.details.aria": "Abrir detalles de la tarea «{task}»",
        "task.back": "Volver a las tareas de la sesión",
        "activity.subagents": "Subagentes",
        "activity.noActivity": "Todavía no hay actividad registrada para esta sesión.",
        "activity.state.subagents": "Subagentes trabajando…",
      },
      fr: {
        "nav.title": 'Tableau des tâches',
        "board.aria": 'Tableau des tâches de l’espace de travail',
        "board.subtitle": "Sessions de l’espace de travail actif, regroupées en Planifiées, En cours et Terminées.",
        "board.refresh": 'Actualiser',
        "board.refreshing": 'Actualisation…',
        "board.refreshFailed": 'Impossible d’actualiser les données. Les dernières valeurs connues sont affichées ; réessayez.',
        "board.projectionIssues": 'Impossible de lire les données de {count} sessions. Sélectionnez Actualiser pour réessayer.',
        "board.loading.title": 'Chargement des espaces de travail…',
        "board.loading.text": 'Le tableau va charger la liste des espaces de travail et leurs sessions.',
        "board.workspaceError.title": 'Impossible de charger la liste des espaces de travail',
        "board.workspaceError.message": '{message}. Rechargez la page pour vous reconnecter à la liste des espaces de travail.',
        "board.workspaceError.plain": 'Rechargez la page pour vous reconnecter à la liste des espaces de travail.',
        "board.noWorkspace.title": 'Aucun espace de travail actif',
        "board.noWorkspace.text": 'Ajoutez un espace de travail dans la barre latérale et démarrez une session. Les tâches de son plan apparaîtront alors sur le tableau.',
        "board.workspace.aria": 'Choisir un espace de travail',
        "board.workspace.active": 'Espace de travail actif',
        "board.legend.aria": 'Légende',
        "board.legend.pending": 'En attente',
        "board.legend.progress": 'En cours',
        "board.legend.done": 'Terminé',
        "board.legend.error": 'Erreur',
        "board.sessionsLoading.title": 'Chargement des sessions de l’espace de travail…',
        "board.sessionsLoading.text": 'Vérification des plans de tâches et du travail des agents dans les sessions de cet espace de travail.',
        "board.empty.title": 'Aucune tâche dans cet espace de travail pour le moment',
        "board.empty.text": 'Les tâches apparaissent ici lorsqu’un agent crée un plan avec todo_write dans une session non archivée de cet espace de travail.',
        "board.summary.aria": 'Progression de l’espace de travail',
        "board.summary.title": 'Progression de l’espace de travail',
        "board.summary.value": '{percent} % : {finished} tâches terminées sur {total}',
        "board.summary.detail": '{finished} tâches terminées sur {total} · sessions avec un plan : {sessions}',
        "board.summary.pending": 'En attente : {count}',
        "board.summary.progress": 'En cours : {count}',
        "board.summary.done": 'Terminées : {count}',
        "board.summary.failed": 'Erreurs : {count}',
        "board.tasks.aria": 'Tâches : {count}',
        "board.columnEmpty": 'Rien pour le moment',
        "column.pending.title": 'En attente',
        "column.pending.hint": 'Planifiée, pas encore commencée',
        "column.progress.title": 'En cours',
        "column.progress.hint": 'Tâches en cours de traitement',
        "column.done.title": 'Terminées',
        "column.done.hint": 'Tâches terminées et erreurs',
        "status.pending": 'En attente',
        "status.progress": 'En cours',
        "status.completed": 'Terminée',
        "status.failed": 'Erreur',
        "elapsed.seconds": '{seconds} s',
        "elapsed.minutes": '{minutes} min {seconds} s',
        "elapsed.hours": '{hours} h {minutes} min',
        "agent.standard": 'Mode standard',
        "agent.chat": 'Mode discussion',
        "agent.ptc": 'Mode PTC',
        "agent.minimal": 'Mode minimal',
        "agent.cordis": 'Mode Créateur',
        "agent.unspecified": 'non spécifié',
        "agent.unspecifiedTitle": 'Le préréglage d’agent n’est pas enregistré dans cette session',
        "agent.preset": 'Préréglage d’agent : {name}',
        "task.openSession": 'Ouvrir la session « {title} »',
        "task.session": 'Session',
        "task.sessionId": 'ID de session : {id}',
        "task.id": 'ID',
        "task.agent": 'Agent',
        "task.progress.aria": 'Progression de la tâche « {task} »',
        "task.progress.running": 'En cours',
        "task.progress.waiting": 'En attente de reprise ; le plan de la session est terminé à {percent} %',
        "task.progress.runningMeta": 'En cours · {elapsed}',
        "task.progress.waitingMeta": 'En attente de reprise',
        "task.planPercent": 'Plan de la session : {percent} %',
        "task.failedTitle": 'Terminée avec une erreur',
        "task.reason": 'Raison : {reason}',
        "task.reason.unknown": 'la session a terminé son tour avec une erreur sans donner de détail',
        "task.reason.stoppedByUser": 'arrêtée par l’utilisateur',
        "task.reason.turnFailed": 'le tour s’est terminé avec une erreur',
        "task.stop.title": "Arrêter tout le travail en cours de cette session, son agent et ses sous-agents. La file de messages sera vidée. Si une tâche est en cours, les tâches suivantes disparaîtront du plan.",
        "task.stop.blockedTitle": 'Seule une session en cours peut être arrêtée. Cette session n’a aucun tour actif pour le moment.',
        "task.stop.aria": 'Arrêter le travail de la session « {title} »',
        "task.stop.ariaBusy": 'Arrêt du travail de la session « {title} »',
        "task.stop.stopping": 'Arrêt…',
        "task.stop.action": 'Arrêter le travail',
        "task.stop.warning": "Annule l’agent et ses sous-agents et vide la file de messages. Si une tâche est en cours, les tâches suivantes disparaîtront du plan.",
        "task.stop.notice": 'Travail de la session « {title} » arrêté. Raison : arrêté par l’utilisateur.',
        "task.stop.failed": 'Impossible d’arrêter le travail : {message}',
        "task.stop.retry": 'réessayez.',
        "task.refreshProjectionsFailed": 'Impossible d’actualiser les projections des tâches',
        "task.commandUnavailableBuild": 'la commande d’arrêt n’est pas disponible dans cette version de DSH.',
        "task.commandError": 'erreur de commande',
        "task.commandUnavailableSession": 'la commande d’arrêt n’est pas disponible dans cette session.',
        "task.commandRejected": 'la commande a refusé d’arrêter la tâche.',
        "host.stop.noTask": 'Indiquez la tâche à arrêter.',
        "host.stop.notFound": 'La tâche est introuvable dans le plan actuel de cette session. L’agent a peut-être déjà mis à jour la liste.',
        "host.stop.notRunnable": 'Seule une tâche en cours peut être arrêtée.',
        "host.stop.idle": "Le travail n’est pas en cours d’exécution : la session n’a aucun tour actif.",
        "host.stop.success": 'Tâche arrêtée. Les tâches suivantes ont été supprimées du plan.',
        "host.stop.sessionSuccess": "Travail de la session arrêté.",
        "host.stop.partialFailure": 'Impossible d’arrêter certaines actions de la session',
        "workspace.word": 'Espace de travail',
        "board.noPlan.title": "Aucun plan todo_write",
        "board.noPlan.text": "L’agent travaille sans plan todo_write. Son travail est affiché ci-dessous.",
        "activity.title": "Travail de l’agent",
        "activity.aria": "Travail des agents de l’espace de travail actif",
        "activity.hint": "Ce que font les agents en ce moment et leurs dernières actions, d’après les journaux de session.",
        "activity.steps": "Éléments de travail : {count}",
        "activity.state.thinking": "Réflexion…",
        "activity.state.tool": "Exécution d’un outil…",
        "activity.state.waiting": "En attente de votre réponse",
        "activity.state.working": "Travail en cours…",
        "activity.state.completed": "Tour terminé",
        "activity.state.failed": "Le tour a échoué",
        "activity.state.stopped": "Tour arrêté",
        "activity.state.finished": "Tour fini",
        "activity.state.idle": "Inactif",
        "activity.turn": "Tour {turn}",
        "activity.step": "Tour {turn} · étape {step}",
        "activity.updatedAgo": "il y a {elapsed}",
        "activity.item.thought": "Réflexion",
        "activity.item.answer": "Réponse",
        "activity.item.running": "en cours",
        "activity.item.done": "terminé",
        "activity.item.failed": "échec",
        "activity.item.stopped": "arrêté",
        "sessions.title": "Sessions",
        "sessions.hint": "Sessions de l’espace de travail actif, regroupées selon l’état de leur travail.",
        "sessions.count": "Sessions : {count}",
        "sessions.currentTask": "Tâche en cours",
        "sessions.planTasks": "Plan inachevé",
        "sessions.noTask": "Aucune tâche todo_write en cours",
        "sessions.details.action": "Détails",
        "sessions.details.aria": "Ouvrir les détails de la session « {title} »",
        "sessions.planned.title": "Planifiées",
        "sessions.planned.hint": "Pas en cours d’exécution ; un plan todo_write inachevé subsiste.",
        "sessions.running.title": "En cours",
        "sessions.running.hint": "L’agent travaille, attend votre réponse ou un sous-agent est en cours d’exécution.",
        "sessions.done.title": "Terminées",
        "sessions.done.hint": "Le travail de ces sessions a déjà été exécuté et s’est terminé.",
        "sessions.empty.title": "Aucune session avec du travail pour le moment",
        "sessions.empty.text": "Les sessions apparaissent ici lorsqu’elles ont un plan todo_write inachevé, un agent en train de travailler ou un travail terminé.",
        "session.back": "Retour au tableau des tâches",
        "session.tasks.title": "Tâches todo_write",
        "session.tasks.hint": "Sélectionnez une tâche pour voir ce que font l’agent et ses sous-agents.",
        "task.details.action": "Détails",
        "task.details.aria": "Ouvrir les détails de la tâche « {task} »",
        "task.back": "Retour aux tâches de la session",
        "activity.subagents": "Sous-agents",
        "activity.noActivity": "Aucune activité enregistrée pour cette session pour l’instant.",
        "activity.state.subagents": "Sous-agents au travail…",
      },
      de: {
        "nav.title": 'Aufgabenboard',
        "board.aria": 'Aufgabenboard des Arbeitsbereichs',
        "board.subtitle": "Sitzungen des aktiven Arbeitsbereichs, gruppiert als Geplant, Laufend und Abgeschlossen.",
        "board.refresh": 'Aktualisieren',
        "board.refreshing": 'Wird aktualisiert…',
        "board.refreshFailed": 'Die Daten konnten nicht aktualisiert werden. Es werden die zuletzt bekannten Werte angezeigt – versuchen Sie es erneut.',
        "board.projectionIssues": 'Die Daten aus {count} Sitzungen konnten nicht gelesen werden. Wählen Sie Aktualisieren, um es erneut zu versuchen.',
        "board.loading.title": 'Arbeitsbereiche werden geladen…',
        "board.loading.text": 'Das Board lädt die Liste der Arbeitsbereiche und ihrer Sitzungen.',
        "board.workspaceError.title": 'Die Liste der Arbeitsbereiche konnte nicht geladen werden',
        "board.workspaceError.message": '{message}. Laden Sie die Seite neu, um die Verbindung zur Liste der Arbeitsbereiche wiederherzustellen.',
        "board.workspaceError.plain": 'Laden Sie die Seite neu, um die Verbindung zur Liste der Arbeitsbereiche wiederherzustellen.',
        "board.noWorkspace.title": 'Kein aktiver Arbeitsbereich',
        "board.noWorkspace.text": 'Fügen Sie in der Seitenleiste einen Arbeitsbereich hinzu und starten Sie eine Sitzung. Die Aufgaben aus ihrem Plan werden dann auf dem Board angezeigt.',
        "board.workspace.aria": 'Arbeitsbereich auswählen',
        "board.workspace.active": 'Aktiver Arbeitsbereich',
        "board.legend.aria": 'Legende',
        "board.legend.pending": 'Wartend',
        "board.legend.progress": 'In Arbeit',
        "board.legend.done": 'Fertig',
        "board.legend.error": 'Fehler',
        "board.sessionsLoading.title": 'Sitzungen des Arbeitsbereichs werden geladen…',
        "board.sessionsLoading.text": 'Aufgabenpläne und Arbeit der Agenten in den Sitzungen dieses Arbeitsbereichs werden geprüft.',
        "board.empty.title": 'Noch keine Aufgaben in diesem Arbeitsbereich',
        "board.empty.text": 'Aufgaben erscheinen hier, wenn ein Agent in einer nicht archivierten Sitzung dieses Arbeitsbereichs mit todo_write einen Plan erstellt.',
        "board.summary.aria": 'Fortschritt des Arbeitsbereichs',
        "board.summary.title": 'Fortschritt des Arbeitsbereichs',
        "board.summary.value": '{percent} %: {finished} von {total} Aufgaben erledigt',
        "board.summary.detail": '{finished} von {total} Aufgaben erledigt · Sitzungen mit Plan: {sessions}',
        "board.summary.pending": 'Wartend: {count}',
        "board.summary.progress": 'In Arbeit: {count}',
        "board.summary.done": 'Fertig: {count}',
        "board.summary.failed": 'Fehler: {count}',
        "board.tasks.aria": 'Aufgaben: {count}',
        "board.columnEmpty": 'Noch nichts vorhanden',
        "column.pending.title": 'Wartend',
        "column.pending.hint": 'Geplant, noch nicht begonnen',
        "column.progress.title": 'In Arbeit',
        "column.progress.hint": 'Aufgaben, an denen gerade gearbeitet wird',
        "column.done.title": 'Erledigt',
        "column.done.hint": 'Erledigte Aufgaben und Fehler',
        "status.pending": 'Wartend',
        "status.progress": 'In Arbeit',
        "status.completed": 'Erledigt',
        "status.failed": 'Fehler',
        "elapsed.seconds": '{seconds} s',
        "elapsed.minutes": '{minutes} Min. {seconds} s',
        "elapsed.hours": '{hours} Std. {minutes} Min.',
        "agent.standard": 'Standardmodus',
        "agent.chat": 'Chatmodus',
        "agent.ptc": 'PTC-Modus',
        "agent.minimal": 'Minimalmodus',
        "agent.cordis": 'Erstellermodus',
        "agent.unspecified": 'nicht angegeben',
        "agent.unspecifiedTitle": 'Die Agentenvoreinstellung ist in dieser Sitzung nicht gespeichert',
        "agent.preset": 'Agentenvoreinstellung: {name}',
        "task.openSession": 'Sitzung „{title}“ öffnen',
        "task.session": 'Sitzung',
        "task.sessionId": 'Sitzungs-ID: {id}',
        "task.id": 'ID',
        "task.agent": 'Agent',
        "task.progress.aria": 'Fortschritt der Aufgabe „{task}“',
        "task.progress.running": 'In Arbeit',
        "task.progress.waiting": 'Wartet auf Fortsetzung; der Sitzungsplan ist zu {percent} % abgeschlossen',
        "task.progress.runningMeta": 'In Arbeit · {elapsed}',
        "task.progress.waitingMeta": 'Wartet auf Fortsetzung',
        "task.planPercent": 'Sitzungsplan: {percent} %',
        "task.failedTitle": 'Mit Fehler abgeschlossen',
        "task.reason": 'Grund: {reason}',
        "task.reason.unknown": 'die Sitzung hat ihre Runde mit einem Fehler beendet, ohne Details zu nennen',
        "task.reason.stoppedByUser": 'vom Benutzer gestoppt',
        "task.reason.turnFailed": 'die Runde wurde mit einem Fehler beendet',
        "task.stop.title": "Die gesamte laufende Arbeit dieser Sitzung, ihren Agenten und seine Subagenten stoppen. Die Nachrichtenwarteschlange wird geleert. Wenn eine Aufgabe in Bearbeitung ist, werden spätere Aufgaben aus dem Plan entfernt.",
        "task.stop.blockedTitle": 'Nur eine laufende Sitzung kann gestoppt werden. Diese Sitzung hat gerade keine aktive Runde.',
        "task.stop.aria": 'Arbeit der Sitzung „{title}“ stoppen',
        "task.stop.ariaBusy": 'Arbeit der Sitzung „{title}“ wird gestoppt',
        "task.stop.stopping": 'Wird gestoppt…',
        "task.stop.action": 'Arbeit stoppen',
        "task.stop.warning": "Bricht den Agenten und seine Subagenten ab und leert die Nachrichtenwarteschlange. Wenn eine Aufgabe in Bearbeitung ist, werden spätere Aufgaben aus dem Plan entfernt.",
        "task.stop.notice": 'Arbeit der Sitzung „{title}“ gestoppt. Grund: vom Benutzer gestoppt.',
        "task.stop.failed": 'Die Arbeit konnte nicht gestoppt werden: {message}',
        "task.stop.retry": 'versuchen Sie es erneut.',
        "task.refreshProjectionsFailed": 'Die Aufgabenprojektionen konnten nicht aktualisiert werden',
        "task.commandUnavailableBuild": 'der Stoppbefehl ist in diesem DSH-Build nicht verfügbar.',
        "task.commandError": 'Befehlsfehler',
        "task.commandUnavailableSession": 'der Stoppbefehl ist in dieser Sitzung nicht verfügbar.',
        "task.commandRejected": 'der Befehl hat das Stoppen der Aufgabe abgelehnt.',
        "host.stop.noTask": 'Geben Sie die Aufgabe an, die gestoppt werden soll.',
        "host.stop.notFound": 'Die Aufgabe wurde im aktuellen Plan dieser Sitzung nicht gefunden. Möglicherweise hat der Agent die Liste bereits aktualisiert.',
        "host.stop.notRunnable": 'Nur eine laufende Aufgabe kann gestoppt werden.',
        "host.stop.idle": "Die Arbeit läuft gerade nicht: Die Sitzung hat keine aktive Runde.",
        "host.stop.success": 'Aufgabe gestoppt. Spätere Aufgaben wurden aus dem Plan entfernt.',
        "host.stop.sessionSuccess": "Arbeit der Sitzung gestoppt.",
        "host.stop.partialFailure": 'Einige Aktionen der Sitzung konnten nicht gestoppt werden',
        "workspace.word": 'Arbeitsbereich',
        "board.noPlan.title": "Kein todo_write-Plan",
        "board.noPlan.text": "Der Agent arbeitet ohne todo_write-Plan. Seine Arbeit wird unten angezeigt.",
        "activity.title": "Agentenarbeit",
        "activity.aria": "Agentenarbeit im aktiven Arbeitsbereich",
        "activity.hint": "Was die Agenten gerade tun und zuletzt getan haben – aus den Sitzungsprotokollen.",
        "activity.steps": "Arbeitselemente: {count}",
        "activity.state.thinking": "Denkt nach…",
        "activity.state.tool": "Führt ein Werkzeug aus…",
        "activity.state.waiting": "Wartet auf Ihre Antwort",
        "activity.state.working": "Arbeitet…",
        "activity.state.completed": "Runde abgeschlossen",
        "activity.state.failed": "Runde fehlgeschlagen",
        "activity.state.stopped": "Runde gestoppt",
        "activity.state.finished": "Runde beendet",
        "activity.state.idle": "Untätig",
        "activity.turn": "Runde {turn}",
        "activity.step": "Runde {turn} · Schritt {step}",
        "activity.updatedAgo": "vor {elapsed}",
        "activity.item.thought": "Gedanke",
        "activity.item.answer": "Antwort",
        "activity.item.running": "läuft",
        "activity.item.done": "fertig",
        "activity.item.failed": "fehlgeschlagen",
        "activity.item.stopped": "gestoppt",
        "sessions.title": "Sitzungen",
        "sessions.hint": "Sitzungen des aktiven Arbeitsbereichs, gruppiert nach dem Stand ihrer Arbeit.",
        "sessions.count": "Sitzungen: {count}",
        "sessions.currentTask": "Aktuelle Aufgabe",
        "sessions.planTasks": "Unvollendeter Plan",
        "sessions.noTask": "Keine laufende todo_write-Aufgabe",
        "sessions.details.action": "Details",
        "sessions.details.aria": "Details der Sitzung „{title}“ öffnen",
        "sessions.planned.title": "Geplant",
        "sessions.planned.hint": "Wird derzeit nicht ausgeführt; ein unvollendeter todo_write-Plan bleibt bestehen.",
        "sessions.running.title": "Laufend",
        "sessions.running.hint": "Der Agent arbeitet, wartet auf Ihre Antwort oder ein Subagent läuft.",
        "sessions.done.title": "Abgeschlossen",
        "sessions.done.hint": "In diesen Sitzungen wurde bereits gearbeitet und die Arbeit ist abgeschlossen.",
        "sessions.empty.title": "Noch keine Sitzungen mit Arbeit",
        "sessions.empty.text": "Sitzungen erscheinen hier, wenn ein unvollendeter todo_write-Plan, ein gerade arbeitender Agent oder abgeschlossene Arbeit vorliegt.",
        "session.back": "Zurück zur Aufgabentafel",
        "session.tasks.title": "todo_write-Aufgaben",
        "session.tasks.hint": "Wählen Sie eine Aufgabe, um zu sehen, was der Agent und seine Subagenten tun.",
        "task.details.action": "Details",
        "task.details.aria": "Details der Aufgabe „{task}“ öffnen",
        "task.back": "Zurück zu den Aufgaben der Sitzung",
        "activity.subagents": "Subagenten",
        "activity.noActivity": "Für diese Sitzung ist noch keine Aktivität aufgezeichnet.",
        "activity.state.subagents": "Subagenten arbeiten…",
      },
      pt: {
        "nav.title": 'Quadro de tarefas',
        "board.aria": 'Quadro de tarefas do espaço de trabalho',
        "board.subtitle": "Sessões do espaço de trabalho ativo agrupadas em Planejadas, Em andamento e Concluídas.",
        "board.refresh": 'Atualizar',
        "board.refreshing": 'Atualizando…',
        "board.refreshFailed": 'Não foi possível atualizar os dados. Exibindo os últimos valores conhecidos; tente novamente.',
        "board.projectionIssues": 'Não foi possível ler os dados de {count} sessões. Selecione Atualizar para tentar novamente.',
        "board.loading.title": 'Carregando espaços de trabalho…',
        "board.loading.text": 'O quadro carregará a lista de espaços de trabalho e suas sessões.',
        "board.workspaceError.title": 'Não foi possível carregar a lista de espaços de trabalho',
        "board.workspaceError.message": '{message}. Recarregue a página para reconectar à lista de espaços de trabalho.',
        "board.workspaceError.plain": 'Recarregue a página para reconectar à lista de espaços de trabalho.',
        "board.noWorkspace.title": 'Nenhum espaço de trabalho ativo',
        "board.noWorkspace.text": 'Adicione um espaço de trabalho na barra lateral e inicie uma sessão. As tarefas do plano dele aparecerão no quadro.',
        "board.workspace.aria": 'Escolher espaço de trabalho',
        "board.workspace.active": 'Espaço de trabalho ativo',
        "board.legend.aria": 'Legenda',
        "board.legend.pending": 'Aguardando',
        "board.legend.progress": 'Em andamento',
        "board.legend.done": 'Concluído',
        "board.legend.error": 'Erro',
        "board.sessionsLoading.title": 'Carregando sessões do espaço de trabalho…',
        "board.sessionsLoading.text": 'Verificando os planos de tarefas e o trabalho dos agentes nas sessões deste espaço de trabalho.',
        "board.empty.title": 'Ainda não há tarefas neste espaço de trabalho',
        "board.empty.text": 'As tarefas aparecem aqui quando um agente cria um plano com todo_write em qualquer sessão não arquivada deste espaço de trabalho.',
        "board.summary.aria": 'Progresso do espaço de trabalho',
        "board.summary.title": 'Progresso do espaço de trabalho',
        "board.summary.value": '{percent}%: {finished} de {total} tarefas concluídas',
        "board.summary.detail": '{finished} de {total} tarefas concluídas · sessões com plano: {sessions}',
        "board.summary.pending": 'Aguardando: {count}',
        "board.summary.progress": 'Em andamento: {count}',
        "board.summary.done": 'Concluídas: {count}',
        "board.summary.failed": 'Erros: {count}',
        "board.tasks.aria": 'Tarefas: {count}',
        "board.columnEmpty": 'Nada por aqui ainda',
        "column.pending.title": 'Aguardando',
        "column.pending.hint": 'Planejada, ainda não iniciada',
        "column.progress.title": 'Em andamento',
        "column.progress.hint": 'Tarefas sendo trabalhadas agora',
        "column.done.title": 'Concluídas',
        "column.done.hint": 'Tarefas concluídas e erros',
        "status.pending": 'Aguardando',
        "status.progress": 'Em andamento',
        "status.completed": 'Concluída',
        "status.failed": 'Erro',
        "elapsed.seconds": '{seconds} s',
        "elapsed.minutes": '{minutes} min {seconds} s',
        "elapsed.hours": '{hours} h {minutes} min',
        "agent.standard": 'Modo padrão',
        "agent.chat": 'Modo de conversa',
        "agent.ptc": 'Modo PTC',
        "agent.minimal": 'Modo mínimo',
        "agent.cordis": 'Modo criador',
        "agent.unspecified": 'não especificado',
        "agent.unspecifiedTitle": 'A predefinição de agente não está registrada nesta sessão',
        "agent.preset": 'Predefinição de agente: {name}',
        "task.openSession": 'Abrir sessão “{title}”',
        "task.session": 'Sessão',
        "task.sessionId": 'ID da sessão: {id}',
        "task.id": 'ID',
        "task.agent": 'Agente',
        "task.progress.aria": 'Progresso da tarefa “{task}”',
        "task.progress.running": 'Em andamento',
        "task.progress.waiting": 'Aguardando continuação; o plano da sessão está {percent}% concluído',
        "task.progress.runningMeta": 'Em andamento · {elapsed}',
        "task.progress.waitingMeta": 'Aguardando continuação',
        "task.planPercent": 'Plano da sessão: {percent}%',
        "task.failedTitle": 'Concluída com erro',
        "task.reason": 'Motivo: {reason}',
        "task.reason.unknown": 'a sessão encerrou o turno com um erro sem informar detalhes',
        "task.reason.stoppedByUser": 'interrompida pelo usuário',
        "task.reason.turnFailed": 'o turno terminou com erro',
        "task.stop.title": "Parar todo o trabalho em andamento desta sessão, o agente e os subagentes. A fila de mensagens será esvaziada. Se houver uma tarefa em andamento, as tarefas posteriores desaparecerão do plano.",
        "task.stop.blockedTitle": 'Só é possível parar uma sessão em andamento. Esta sessão não tem um turno ativo agora.',
        "task.stop.aria": 'Parar o trabalho da sessão “{title}”',
        "task.stop.ariaBusy": 'Parando o trabalho da sessão “{title}”',
        "task.stop.stopping": 'Parando…',
        "task.stop.action": 'Parar trabalho',
        "task.stop.warning": "Cancela o agente e os subagentes e esvazia a fila de mensagens. Se houver uma tarefa em andamento, as tarefas posteriores desaparecerão do plano.",
        "task.stop.notice": 'Trabalho da sessão “{title}” interrompido. Motivo: interrompido pelo usuário.',
        "task.stop.failed": 'Não foi possível parar o trabalho: {message}',
        "task.stop.retry": 'tente novamente.',
        "task.refreshProjectionsFailed": 'Não foi possível atualizar as projeções de tarefas',
        "task.commandUnavailableBuild": 'o comando de parada não está disponível nesta versão do DSH.',
        "task.commandError": 'erro do comando',
        "task.commandUnavailableSession": 'o comando de parada não está disponível nesta sessão.',
        "task.commandRejected": 'o comando rejeitou a parada da tarefa.',
        "host.stop.noTask": 'Informe a tarefa que deseja parar.',
        "host.stop.notFound": 'A tarefa não foi encontrada no plano atual desta sessão. Talvez o agente já tenha atualizado a lista.',
        "host.stop.notRunnable": 'Só é possível parar uma tarefa em andamento.',
        "host.stop.idle": "O trabalho não está em andamento agora: a sessão não tem um turno ativo.",
        "host.stop.success": 'Tarefa interrompida. As tarefas posteriores foram removidas do plano.',
        "host.stop.sessionSuccess": "Trabalho da sessão interrompido.",
        "host.stop.partialFailure": 'Não foi possível parar algumas ações da sessão',
        "workspace.word": 'Espaço de trabalho',
        "board.noPlan.title": "Sem plano todo_write",
        "board.noPlan.text": "O agente está trabalhando sem um plano todo_write. Seu trabalho é mostrado abaixo.",
        "activity.title": "Trabalho do agente",
        "activity.aria": "Trabalho dos agentes no espaço de trabalho ativo",
        "activity.hint": "O que os agentes estão fazendo agora e o que fizeram recentemente — dos registros de sessão.",
        "activity.steps": "Itens de trabalho: {count}",
        "activity.state.thinking": "Pensando…",
        "activity.state.tool": "Executando uma ferramenta…",
        "activity.state.waiting": "Aguardando sua resposta",
        "activity.state.working": "Trabalhando…",
        "activity.state.completed": "Turno concluído",
        "activity.state.failed": "O turno falhou",
        "activity.state.stopped": "Turno interrompido",
        "activity.state.finished": "Turno encerrado",
        "activity.state.idle": "Ocioso",
        "activity.turn": "Turno {turn}",
        "activity.step": "Turno {turn} · etapa {step}",
        "activity.updatedAgo": "há {elapsed}",
        "activity.item.thought": "Pensamento",
        "activity.item.answer": "Resposta",
        "activity.item.running": "em execução",
        "activity.item.done": "concluído",
        "activity.item.failed": "falhou",
        "activity.item.stopped": "interrompido",
        "sessions.title": "Sessões",
        "sessions.hint": "Sessões do espaço de trabalho ativo, agrupadas pela etapa do trabalho.",
        "sessions.count": "Sessões: {count}",
        "sessions.currentTask": "Tarefa atual",
        "sessions.planTasks": "Plano inacabado",
        "sessions.noTask": "Nenhuma tarefa todo_write em andamento",
        "sessions.details.action": "Detalhes",
        "sessions.details.aria": "Abrir detalhes da sessão “{title}”",
        "sessions.planned.title": "Planejadas",
        "sessions.planned.hint": "Não está em execução agora; resta um plano todo_write inacabado.",
        "sessions.running.title": "Em andamento",
        "sessions.running.hint": "O agente está trabalhando, aguardando sua resposta ou há um subagente em execução.",
        "sessions.done.title": "Concluídas",
        "sessions.done.hint": "O trabalho nessas sessões já foi executado e terminou.",
        "sessions.empty.title": "Ainda não há sessões com trabalho",
        "sessions.empty.text": "As sessões aparecem aqui quando têm um plano todo_write inacabado, um agente trabalhando agora ou trabalho concluído.",
        "session.back": "Voltar ao quadro de tarefas",
        "session.tasks.title": "Tarefas todo_write",
        "session.tasks.hint": "Selecione uma tarefa para ver o que o agente e seus subagentes estão fazendo.",
        "task.details.action": "Detalhes",
        "task.details.aria": "Abrir detalhes da tarefa “{task}”",
        "task.back": "Voltar às tarefas da sessão",
        "activity.subagents": "Subagentes",
        "activity.noActivity": "Nenhuma atividade registrada para esta sessão ainda.",
        "activity.state.subagents": "Subagentes trabalhando…",
      },
    }
    const AGENT_LABEL_KEYS = {
      standard: 'agent.standard',
      chat: 'agent.chat',
      ptc: 'agent.ptc',
      minimal: 'agent.minimal',
      cordis: 'agent.cordis',
    }

    const COLUMNS = [
      { key: 'pending', titleKey: 'column.pending.title', hintKey: 'column.pending.hint' },
      { key: 'progress', titleKey: 'column.progress.title', hintKey: 'column.progress.hint' },
      { key: 'done', titleKey: 'column.done.title', hintKey: 'column.done.hint' },
    ]

    const SESSION_COLUMNS = [
      { key: 'planned', titleKey: 'sessions.planned.title', hintKey: 'sessions.planned.hint' },
      { key: 'running', titleKey: 'sessions.running.title', hintKey: 'sessions.running.hint' },
      { key: 'done', titleKey: 'sessions.done.title', hintKey: 'sessions.done.hint' },
    ]

    /**
     * Host-side diagnostics are plain strings: DSH 0.3 exposes no locale API to
     * Host plugins. The board translates the Host reasons that can be shown on
     * a card (including older persisted values) and the known command replies.
     */
    const HOST_REASON_KEYS = new Map([
      ['прекращена пользователем', 'task.reason.stoppedByUser'],
      ['Ход выполнения завершился с ошибкой', 'task.reason.turnFailed'],
    ])

    const HOST_COMMAND_KEYS = new Map([
      ['Укажите задачу, которую нужно остановить.', 'host.stop.noTask'],
      ['Задача не найдена в текущем плане этой сессии. Возможно, агент уже обновил список.', 'host.stop.notFound'],
      ['Остановить можно только выполняющуюся задачу.', 'host.stop.notRunnable'],
      ['Работа сейчас не выполняется: у сессии нет активного хода.', 'host.stop.idle'],
      ['Задача остановлена. Последующие задачи убраны из плана.', 'host.stop.success'],
      ['Работа сессии остановлена.', 'host.stop.sessionSuccess'],
      ['Не удалось остановить часть действий сессии', 'host.stop.partialFailure'],
    ])

    function reasonText(error, t) {
      if (typeof error === 'string' && error.trim().length > 0) {
        const key = HOST_REASON_KEYS.get(error.trim())
        return key ? t(key) : error
      }
      return t('task.reason.unknown')
    }

    function stopErrorMessage(stopError, t) {
      if (!stopError) return null
      const detail = stopError.localeKey
        ? t(stopError.localeKey, stopError.localeParams)
        : stopError.message || t('task.stop.retry')
      return t('task.stop.failed', { message: detail })
    }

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
.dsh-tb-session-column.is-planned { border-top-color: var(--dsh-tb-pending-line); }
.dsh-tb-session-column.is-running { border-top-color: var(--dsh-tb-progress-line); }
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
.dsh-tb-card-actions { display: flex; margin-top: 10px; }
.dsh-tb-card-actions > button { flex: 1 1 auto; width: 100%; }
.dsh-tb-stop {
  appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  width: 100%;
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
.dsh-tb-activity {
  margin-bottom: 18px; padding: 16px 18px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px; background: var(--dsw-alias-bg-layer-1);
}
.dsh-tb-activity-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.dsh-tb-activity-title { margin: 0; font-size: 16px; line-height: 1.3; font-weight: 650; }
.dsh-tb-activity-hint { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-tb-activity-list { display: flex; flex-direction: column; gap: 10px; }
.dsh-tb-activity-card {
  min-width: 0; padding: 13px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px; background: var(--dsw-alias-bg-base);
}
.dsh-tb-activity-card.is-thinking,
.dsh-tb-activity-card.is-tool,
.dsh-tb-activity-card.is-working,
.dsh-tb-activity-card.is-waiting {
  border-color: var(--dsh-tb-progress-line);
  background: var(--dsh-tb-progress-soft);
}
.dsh-tb-activity-card.is-failed { border-color: var(--dsw-alias-state-error-primary); }
.dsh-tb-activity-top { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.dsh-tb-activity-state { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 650; }
.dsh-tb-activity-time { color: var(--dsw-alias-label-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
.dsh-tb-activity-dot { display: inline-block; width: 9px; height: 9px; flex: none; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.dsh-tb-activity-dot.is-thinking,
.dsh-tb-activity-dot.is-tool,
.dsh-tb-activity-dot.is-working,
.dsh-tb-activity-dot.is-waiting {
  background: var(--dsh-tb-progress-accent);
  animation: dsh-tb-pulse 1.1s ease-in-out infinite;
}
.dsh-tb-activity-dot.is-waiting { background: var(--dsh-tb-pending-accent); }
.dsh-tb-activity-dot.is-completed, .dsh-tb-activity-dot.is-finished { background: var(--dsh-tb-done-accent); }
.dsh-tb-activity-dot.is-failed { background: var(--dsw-alias-state-error-primary); }
@keyframes dsh-tb-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
.dsh-tb-activity-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 8px; font-size: 12px; }
.dsh-tb-activity-agent { color: var(--dsw-alias-label-secondary); }
.dsh-tb-activity-turn { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dsh-tb-activity-error {
  margin: 8px 0 0; padding: 7px 9px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, transparent);
  border-radius: 7px; color: var(--dsw-alias-state-error-primary); font-size: 11px; line-height: 1.4;
  background: var(--dsw-alias-bg-layer-1); overflow-wrap: anywhere;
}
.dsh-tb-activity-details { margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-tb-activity-details > summary {
  cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600;
}
.dsh-tb-activity-details[open] > summary { margin-bottom: 7px; }
.dsh-tb-activity-items { list-style: none; display: flex; flex-direction: column; gap: 5px; margin: 0; padding: 0; }
.dsh-tb-activity-item { min-width: 0; padding: 6px 9px; border-radius: 7px; background: var(--dsw-alias-bg-layer-1); }
.dsh-tb-activity-item.is-tool.is-running { border-left: 2px solid var(--dsh-tb-progress-accent); }
.dsh-tb-activity-item.is-tool.is-failed { border-left: 2px solid var(--dsw-alias-state-error-primary); }
.dsh-tb-activity-item.is-tool.is-done { border-left: 2px solid var(--dsh-tb-done-accent); }
.dsh-tb-activity-item-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 9px; min-width: 0; }
.dsh-tb-activity-item-kind { color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 650; }
.dsh-tb-activity-item.is-thought .dsh-tb-activity-item-kind,
.dsh-tb-activity-item.is-answer .dsh-tb-activity-item-kind { text-transform: uppercase; letter-spacing: .045em; }
.dsh-tb-activity-item.is-tool .dsh-tb-activity-item-kind {
  color: var(--dsw-alias-brand-primary); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
}
.dsh-tb-activity-item-status { font-size: 10px; color: var(--dsw-alias-label-secondary); }
.dsh-tb-activity-item-status.is-running { color: var(--dsh-tb-progress-ink); }
.dsh-tb-activity-item-status.is-failed { color: var(--dsw-alias-state-error-primary); }
.dsh-tb-activity-item-text {
  margin: 3px 0 0; color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.45;
  overflow-wrap: anywhere; white-space: pre-wrap;
}
.dsh-tb-activity-item-result {
  margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.4;
  overflow-wrap: anywhere; white-space: pre-wrap;
}
.dsh-tb-activity-item-error { margin: 4px 0 0; color: var(--dsw-alias-state-error-primary); font-size: 11px; line-height: 1.4; overflow-wrap: anywhere; }
.dsh-tb-activity-more { display: flex; justify-content: center; margin-top: 10px; }
.dsh-tb-back {
  appearance: none; display: inline-flex; align-items: center; gap: 4px;
  margin: 0 0 10px; padding: 0; border: 0; background: transparent;
  color: var(--dsw-alias-brand-primary); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
}
.dsh-tb-back:hover { text-decoration: underline; }
.dsh-tb-sessions-head { margin: 0 0 12px; }
.dsh-tb-sessions-title { margin: 0; font-size: 16px; font-weight: 650; }
.dsh-tb-sessions-hint { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-tb-session-card {
  min-width: 0; padding: 14px; border: 1px solid var(--dsh-tb-progress-line);
  background: var(--dsh-tb-progress-soft);
  box-shadow: inset 3px 0 0 var(--dsh-tb-progress-accent);
  border-radius: 10px;
}
.dsh-tb-session-card.is-planned,
.dsh-tb-session-card.is-waiting {
  border-color: var(--dsh-tb-pending-line); background: var(--dsh-tb-pending-soft);
  box-shadow: inset 3px 0 0 var(--dsh-tb-pending-accent);
}
.dsh-tb-session-card.is-done {
  border-color: var(--dsh-tb-done-line); background: var(--dsh-tb-done-soft);
  box-shadow: inset 3px 0 0 var(--dsh-tb-done-accent);
}
.dsh-tb-session-card.is-failed {
  border-color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, var(--dsw-alias-bg-base));
  box-shadow: inset 3px 0 0 var(--dsw-alias-state-error-primary);
}
.dsh-tb-session-open {
  appearance: none; display: block; width: 100%; margin: 8px 0 0; padding: 0;
  border: 0; background: transparent; color: var(--dsw-alias-label-primary);
  font: inherit; text-align: left; cursor: pointer;
}
.dsh-tb-session-open:hover .dsh-tb-session-card-title { color: var(--dsw-alias-brand-primary); text-decoration: underline; }
.dsh-tb-session-card-title { display: block; font-size: 15px; line-height: 1.35; font-weight: 650; overflow-wrap: anywhere; }
.dsh-tb-session-task { margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-tb-session-task-label {
  display: block; margin-bottom: 4px; color: var(--dsw-alias-label-secondary);
  font-size: 10px; font-weight: 650; letter-spacing: .055em; text-transform: uppercase;
}
.dsh-tb-session-task-list { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0 0 0 16px; }
.dsh-tb-session-task-item { font-size: 13px; font-weight: 550; overflow-wrap: anywhere; }
.dsh-tb-session-no-task { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-tb-session-tasks-head { margin: 0 0 12px; }
.dsh-tb-session-tasks-title { margin: 0; font-size: 16px; font-weight: 650; }
.dsh-tb-session-tasks-hint { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-tb-activity-detail {
  padding: 16px 18px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px; background: var(--dsw-alias-bg-layer-1);
}
.dsh-tb-activity-detail-head { margin-bottom: 10px; }
.dsh-tb-subagents { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-tb-subagents-title { margin: 0 0 8px; font-size: 14px; font-weight: 650; }
.dsh-tb-subagents-list { display: flex; flex-direction: column; gap: 10px; }
.dsh-tb-details {
  appearance: none; display: inline-flex; align-items: center; justify-content: center;
  width: 100%;
  min-height: 30px; padding: 0 11px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
}
.dsh-tb-details:hover {
  border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-2);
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
  .dsh-tb-activity-dot { animation: none !important; }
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

    function agentPresentation(preset, t) {
      if (typeof preset !== 'string' || preset.trim().length === 0) {
        return {
          id: null,
          label: t('agent.unspecified'),
          title: t('agent.unspecifiedTitle'),
        }
      }
      const id = preset.trim()
      const labelKey = AGENT_LABEL_KEYS[id]
      if (!labelKey) return { id, label: id, title: t('agent.preset', { name: id }) }
      const friendly = t(labelKey)
      return { id, label: friendly, title: t('agent.preset', { name: `${friendly} · ${id}` }) }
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

    function buildBoard(workspace, sessionList, archivedIds, statuses, t) {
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
        const agent = agentPresentation(typeof rawPreset === 'string' ? rawPreset : undefined, t)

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

    function isActivity(value) {
      return value !== null && typeof value === 'object'
        && Array.isArray(value.items)
        && typeof value.phase === 'string'
        && Number.isFinite(value.updatedAt)
    }

    /** The newest summary/cached activity value of one Session, if any. */
    function activityOf(summary, sessionList) {
      const explicit = sessionList.projectionsBySession
        ? sessionList.projectionsBySession[summary.id]
        : undefined
      const candidates = [
        summary.projectionValues ? summary.projectionValues.taskBoardActivity : undefined,
        explicit && explicit.values ? explicit.values.taskBoardActivity : undefined,
      ].filter(isActivity)
      if (candidates.length === 0) return null
      candidates.sort((left, right) => right.updatedAt - left.updatedAt)
      return candidates[0]
    }

    function activityItemsOf(activity) {
      if (!activity || !Array.isArray(activity.items)) return []
      return activity.items.filter(item => item !== null && typeof item === 'object'
        && ACTIVITY_ITEM_KINDS.has(item.kind))
    }

    /**
     * One activity state word per Session: the pending human interaction wins,
     * then the live phase while the Session runs, then the last turn outcome.
     */
    function activityStateOf(activity, running, pending) {
      if (pending) return 'waiting'
      if (running) {
        if (activity && activity.phase === 'tool') return 'tool'
        if (activity && activity.phase === 'thinking') return 'thinking'
        return 'working'
      }
      if (activity && activity.outcome && typeof activity.outcome === 'object') {
        if (activity.outcome.kind === 'completed') return 'completed'
        if (activity.outcome.kind === 'error') return 'failed'
        if (activity.outcome.kind === 'aborted') return 'stopped'
        return 'finished'
      }
      return 'idle'
    }

    function sessionTasksOf(summary, sessionList) {
      const board = boardOf(summary, sessionList)
      if (!board) return []
      return board.tasks.filter(task => task !== null && typeof task === 'object'
        && typeof task.content === 'string' && task.content.trim().length > 0
        && VALID_STATUSES.has(task.status))
    }

    function subagentCatalogOf(sessionId, sessionList) {
      const summary = sessionList.byId ? sessionList.byId[sessionId] : undefined
      const explicit = sessionList.projectionsBySession
        ? sessionList.projectionsBySession[sessionId]
        : undefined
      const catalogs = [
        explicit && explicit.values ? explicit.values.subagentCatalog : undefined,
        summary && summary.projectionValues ? summary.projectionValues.subagentCatalog : undefined,
      ]
      for (const catalog of catalogs) if (Array.isArray(catalog)) return catalog
      return []
    }

    /**
     * Every direct and nested subagent of one Session in catalog order. The
     * labels prefer the catalog's own creation label, then the row title.
     */
    function subagentTree(sessionId, sessionList, hiddenIds = null, seen = new Set()) {
      const result = []
      for (const child of subagentCatalogOf(sessionId, sessionList)) {
        if (!child || typeof child !== 'object' || typeof child.id !== 'string') continue
        if (child.mode === 'external' || child.id === sessionId || seen.has(child.id)) continue
        if (hiddenIds && hiddenIds.has(child.id)) continue
        seen.add(child.id)
        const summary = sessionList.byId ? sessionList.byId[child.id] : undefined
        result.push({
          id: child.id,
          label: (typeof child.label === 'string' && child.label.trim())
            || (typeof child.name === 'string' && child.name.trim())
            || (summary && (summary.displayTitle || summary.title))
            || child.id,
        })
        result.push(...subagentTree(child.id, sessionList, hiddenIds, seen))
      }
      return result
    }

    /**
     * Build the Session work view for one Workspace from its summaries.
     *
     * A Session can enter the board through a live Agent (its own turn, a
     * subagent, or a pending interaction), an unfinished todo_write plan, or
     * work that has already run. A blank Session with none of these stays out.
     */
    function buildActivity(workspace, sessionList, archivedIds, statuses, t) {
      const entries = []
      if (!workspace) return { entries, activeCount: 0 }
      const byId = sessionList.byId || {}
      const orderedIds = Array.isArray(workspace.sessionIds) ? workspace.sessionIds : []

      for (const sessionId of orderedIds) {
        if (archivedIds.has(sessionId)) continue
        const summary = byId[sessionId]
        if (!summary) continue
        const activity = activityOf(summary, sessionList)
        const status = statuses && typeof statuses.get === 'function' ? statuses.get(sessionId) : undefined
        const pending = status && status.pendingInteraction ? status.pendingInteraction : undefined
        const running = summary.running === true || (status && status.running === true)
        const treeRunning = sessionTreeRunning(sessionId, sessionList, statuses)
        const items = activityItemsOf(activity)
        const hasOutcome = !!(activity && activity.outcome)
        const phaseActive = !!(activity && (activity.phase === 'thinking' || activity.phase === 'tool'))
        const sessionTasks = sessionTasksOf(summary, sessionList)
        const openTasks = sessionTasks
          .filter(task => UNFINISHED_TASK_STATUSES.has(task.status))
          .map(task => task.content)
        const planOpen = openTasks.length > 0
        const hasWork = items.length > 0 || hasOutcome || phaseActive || sessionTasks.length > 0
        if (!running && !treeRunning && !pending && !hasWork) continue

        let state = activityStateOf(activity, running, pending)
        if (!ACTIVITY_ACTIVE_STATES.has(state) && treeRunning) state = 'subagents'
        const sessionTitle = summary.displayTitle || summary.title || sessionId
        const rawPreset = summary.projectionValues && summary.projectionValues.agentPreset
        const sessionAgent = agentPresentation(typeof rawPreset === 'string' ? rawPreset : undefined, t)
        const currentTasks = sessionTasks
          .filter(task => task.status === 'in_progress')
          .map(task => task.content)
        entries.push({
          key: sessionId,
          sessionId,
          sessionTitle,
          sessionAgent,
          state,
          active: ACTIVITY_ACTIVE_STATES.has(state),
          origin: typeof summary.origin === 'string' ? summary.origin : null,
          running,
          treeRunning,
          pendingKind: pending && typeof pending.kind === 'string' ? pending.kind : null,
          currentTasks,
          openTasks,
          planOpen,
          hasWork,
          taskCount: sessionTasks.length,
          phaseSince: activity && Number.isFinite(activity.phaseSince) && activity.phaseSince > 0
            ? activity.phaseSince
            : null,
          updatedAt: activity && Number.isFinite(activity.updatedAt) && activity.updatedAt > 0
            ? activity.updatedAt
            : null,
          turn: activity && Number.isInteger(activity.turn) ? activity.turn : null,
          step: activity && Number.isInteger(activity.step) ? activity.step : null,
          outcome: activity && activity.outcome && typeof activity.outcome === 'object'
            ? activity.outcome
            : null,
          items,
        })
      }

      entries.sort((left, right) => {
        if (left.active !== right.active) return left.active ? -1 : 1
        return right.updatedAt - left.updatedAt
      })
      return { entries, activeCount: entries.filter(entry => entry.active).length }
    }

    /**
     * Split Sessions into the same three-column shape as the todo board.
     *
     * Running wins over an open plan because "the Agent is working right now"
     * is the stronger fact. Otherwise an unfinished plan is Planned, and any
     * Session with recorded work is Completed. Sessions with no work at all
     * are intentionally omitted. Side conversations and subagent children are
     * navigation-level details, not top-level rows of the Workspace board.
     */
    function buildSessionBoard(entries) {
      const columns = { planned: [], running: [], done: [] }
      const byUpdated = (left, right) => (right.updatedAt || 0) - (left.updatedAt || 0)
      for (const entry of entries) {
        if (HIDDEN_SESSION_ORIGINS.has(entry.origin)) continue
        if (entry.active) columns.running.push(entry)
        else if (entry.planOpen) columns.planned.push(entry)
        else if (entry.hasWork) columns.done.push(entry)
      }
      for (const list of Object.values(columns)) list.sort(byUpdated)
      return {
        columns,
        total: columns.planned.length + columns.running.length + columns.done.length,
      }
    }

    /** Activity cards for every subagent below one Session. */
    function buildSubagentActivity(sessionId, sessionList, statuses, t, archivedIds = null) {
      const tree = subagentTree(sessionId, sessionList, archivedIds)
      if (tree.length === 0) return []
      const labels = new Map(tree.map(item => [item.id, item.label]))
      const workspace = { workspaceId: '', sessionIds: tree.map(item => item.id) }
      return buildActivity(workspace, sessionList, new Set(), statuses, t).entries
        .map(entry => ({ ...entry, sessionTitle: labels.get(entry.sessionId) || entry.sessionTitle }))
    }

    function formatElapsed(milliseconds, t) {
      const seconds = Math.max(0, Math.floor(milliseconds / 1000))
      if (seconds < 60) return t('elapsed.seconds', { seconds })
      const minutes = Math.floor(seconds / 60)
      if (minutes < 60) {
        return t('elapsed.minutes', {
          minutes,
          seconds: String(seconds % 60).padStart(2, '0'),
        })
      }
      const hours = Math.floor(minutes / 60)
      return t('elapsed.hours', {
        hours,
        minutes: String(minutes % 60).padStart(2, '0'),
      })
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
      task, now, openSession, onOpen, t,
    }) {
      const failed = task.status === 'failed'
      const stateLabel = t(failed
        ? 'status.failed'
        : task.status === 'completed'
          ? 'status.completed'
          : task.status === 'in_progress'
            ? 'status.progress'
            : 'status.pending')
      const cardClass = `dsh-tb-card${failed ? ' is-failed' : ''}${task.status === 'completed' ? ' is-done' : ''}${task.status === 'pending' ? ' is-pending' : ''}${task.status === 'in_progress' ? ' is-progress' : ''}`
      const agent = task.sessionAgent || {
        id: null,
        label: t('agent.unspecified'),
        title: t('agent.unspecifiedTitle'),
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
            title: t('task.openSession', { title: task.sessionTitle }),
            onClick: () => openSession(task.sessionId),
          },
            h('span', { className: 'dsh-tb-context-key' }, t('task.session')),
            h('span', { className: 'dsh-tb-session-title' }, task.sessionTitle),
          ),
          h('div', { className: 'dsh-tb-context-row' },
            h('span', { className: 'dsh-tb-context-key' }, t('task.id')),
            h('code', {
              className: 'dsh-tb-session-id',
              title: t('task.sessionId', { id: task.sessionId }),
            }, task.sessionId),
          ),
          h('div', { className: 'dsh-tb-context-row' },
            h('span', { className: 'dsh-tb-context-key' }, t('task.agent')),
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
                'aria-label': t('task.progress.aria', { task: task.content }),
                'aria-valuetext': t('task.progress.running'),
              }, h('div', { className: 'dsh-tb-progress-fill' }))
            : h('div', {
                className: 'dsh-tb-progress dsh-tb-progress-sm',
                role: 'progressbar',
                'aria-label': t('task.progress.aria', { task: task.content }),
                'aria-valuemin': 0,
                'aria-valuemax': 100,
                'aria-valuenow': task.planPercent,
                'aria-valuetext': t('task.progress.waiting', { percent: task.planPercent }),
              }, h('div', {
                className: 'dsh-tb-progress-fill',
                style: { width: `${task.planPercent}%` },
              })),
          h('div', { className: 'dsh-tb-progress-meta' },
            h('span', null, task.active
              ? t('task.progress.runningMeta', { elapsed: formatElapsed(now - task.updatedAt, t) })
              : t('task.progress.waitingMeta')),
            h('span', null, t('task.planPercent', { percent: task.planPercent })),
          ),
        ),
        failed && h('div', { className: 'dsh-tb-error-box', role: 'note' },
          h('span', { className: 'dsh-tb-error-title' }, t('task.failedTitle')),
          h('span', { className: 'dsh-tb-error-message' },
            t('task.reason', { reason: reasonText(task.error, t) })),
        ),
        onOpen && h('div', { className: 'dsh-tb-card-actions' },
          h('button', {
            type: 'button',
            className: 'dsh-tb-details',
            'aria-label': t('task.details.aria', { task: task.content }),
            onClick: onOpen,
          }, t('task.details.action')),
        ),
      )
    }

    function ActivityItem({ item, t }) {
      const isTool = item.kind === 'tool'
      const kindLabel = isTool
        ? item.name
        : t(item.kind === 'thought' ? 'activity.item.thought' : 'activity.item.answer')
      const status = isTool && typeof item.status === 'string' ? item.status : null
      const text = isTool ? item.args : item.text
      const duration = isTool && Number.isFinite(item.durationMs)
        ? formatElapsed(item.durationMs, t)
        : null
      const statusText = status
        ? duration === null
          ? t(`activity.item.${status}`)
          : `${t(`activity.item.${status}`)} · ${duration}`
        : null
      return h('li', {
        className: `dsh-tb-activity-item is-${item.kind}${status ? ` is-${status}` : ''}`,
      },
        h('div', { className: 'dsh-tb-activity-item-head' },
          h('span', { className: 'dsh-tb-activity-item-kind' }, kindLabel),
          status && h('span', { className: `dsh-tb-activity-item-status is-${status}` },
            statusText),
        ),
        typeof text === 'string' && text.length > 0
          && h('p', { className: 'dsh-tb-activity-item-text' }, text),
        isTool && status !== 'running' && typeof item.result === 'string' && item.result.length > 0
          && h('p', { className: 'dsh-tb-activity-item-result' }, item.result),
        isTool && status === 'failed' && typeof item.error === 'string' && item.error.length > 0
          && h('p', { className: 'dsh-tb-activity-item-error' }, item.error),
      )
    }

    function taskStatusLabel(status, t) {
      if (status === 'in_progress') return t('status.progress')
      if (status === 'completed') return t('status.completed')
      if (status === 'failed') return t('status.failed')
      return t('status.pending')
    }

    function ActivityCard({ entry, now, openSession, t, expanded }) {
      const stateLabel = t(`activity.state.${entry.state}`)
      const timeText = entry.active && entry.state !== 'waiting' && Number.isFinite(entry.phaseSince)
        ? formatElapsed(Math.max(0, now - entry.phaseSince), t)
        : Number.isFinite(entry.updatedAt)
          ? t('activity.updatedAgo', {
              elapsed: formatElapsed(Math.max(0, now - entry.updatedAt), t),
            })
          : null
      const turnText = entry.turn === null
        ? null
        : entry.step === null
          ? t('activity.turn', { turn: entry.turn })
          : t('activity.step', { turn: entry.turn, step: entry.step })
      const outcomeMessage = entry.state === 'failed'
        && entry.outcome && typeof entry.outcome.message === 'string' && entry.outcome.message.length > 0
        ? entry.outcome.message
        : null
      const agent = entry.sessionAgent || {
        id: null,
        label: t('agent.unspecified'),
        title: t('agent.unspecifiedTitle'),
      }

      return h('article', {
        className: `dsh-tb-activity-card is-${entry.state}`,
        'data-activity-state': entry.state,
      },
        h('div', { className: 'dsh-tb-activity-top' },
          h('span', { className: 'dsh-tb-activity-state' },
            h('span', {
              className: `dsh-tb-activity-dot is-${entry.state}`,
              'aria-hidden': 'true',
            }),
            stateLabel,
          ),
          timeText !== null && h('span', { className: 'dsh-tb-activity-time' }, timeText),
        ),
        h('div', { className: 'dsh-tb-activity-meta' },
          h('button', {
            type: 'button',
            className: 'dsh-tb-session-link',
            title: t('task.openSession', { title: entry.sessionTitle }),
            onClick: () => openSession(entry.sessionId),
          },
            h('span', { className: 'dsh-tb-context-key' }, t('task.session')),
            h('span', { className: 'dsh-tb-session-title' }, entry.sessionTitle),
          ),
          h('span', { className: 'dsh-tb-activity-agent', title: agent.title }, agent.label),
          turnText && h('span', { className: 'dsh-tb-activity-turn' }, turnText),
        ),
        outcomeMessage && h('p', { className: 'dsh-tb-activity-error', role: 'note' },
          t('task.reason', { reason: outcomeMessage })),
        entry.items.length > 0 && h('details', {
          className: 'dsh-tb-activity-details',
          open: expanded === undefined ? entry.active : expanded,
        },
          h('summary', null, t('activity.steps', { count: entry.items.length })),
          h('ol', { className: 'dsh-tb-activity-items' },
            entry.items.map((item, index) => h(ActivityItem, {
              key: `${entry.sessionId}-${index}-${Number.isFinite(item.at) ? item.at : 0}`,
              item,
              t,
            })),
          ),
        ),
      )
    }

    function SessionCard({
      entry, column, now, onOpenSession, onDetails, onStop, stopping, stopBlocked, stopError, t,
    }) {
      // A fully finished plan can be known from the task projection even when
      // no turn outcome was recorded (for example before the first activity
      // refresh). Do not call that Session "Idle" inside the Completed column.
      const displayState = column === 'done' && entry.state === 'idle' ? 'finished' : entry.state
      const stateLabel = t(`activity.state.${displayState}`)
      const timeText = entry.active && entry.state !== 'waiting' && Number.isFinite(entry.phaseSince)
        ? formatElapsed(Math.max(0, now - entry.phaseSince), t)
        : Number.isFinite(entry.updatedAt)
          ? t('activity.updatedAgo', {
              elapsed: formatElapsed(Math.max(0, now - entry.updatedAt), t),
            })
          : null
      const agent = entry.sessionAgent || {
        id: null,
        label: t('agent.unspecified'),
        title: t('agent.unspecifiedTitle'),
      }
      const outcomeMessage = entry.state === 'failed'
        && entry.outcome && typeof entry.outcome.message === 'string' && entry.outcome.message.length > 0
        ? entry.outcome.message
        : null
      const isPlanned = column === 'planned'
      const tasks = isPlanned ? entry.openTasks : entry.currentTasks
      const showTasks = column !== 'done'
      const taskLabel = isPlanned ? t('sessions.planTasks') : t('sessions.currentTask')
      const cardClass = [
        'dsh-tb-session-card',
        `is-${column}`,
        displayState === 'waiting' ? 'is-waiting' : '',
        displayState === 'failed' ? 'is-failed' : '',
      ].filter(Boolean).join(' ')

      return h('article', {
        className: cardClass,
        'data-activity-state': displayState,
      },
        h('div', { className: 'dsh-tb-activity-top' },
          h('span', { className: 'dsh-tb-activity-state' },
            h('span', {
              className: `dsh-tb-activity-dot is-${displayState}`,
              'aria-hidden': 'true',
            }),
            stateLabel,
          ),
          timeText !== null && h('span', { className: 'dsh-tb-activity-time' }, timeText),
        ),
        h('button', {
          type: 'button',
          className: 'dsh-tb-session-open',
          title: t('task.openSession', { title: entry.sessionTitle }),
          onClick: () => onOpenSession(entry.sessionId),
        }, h('span', { className: 'dsh-tb-session-card-title' }, entry.sessionTitle)),
        h('div', { className: 'dsh-tb-activity-meta' },
          h('span', { className: 'dsh-tb-activity-agent', title: agent.title }, agent.label),
        ),
        outcomeMessage && h('p', { className: 'dsh-tb-activity-error', role: 'note' },
          t('task.reason', { reason: outcomeMessage })),
        showTasks && h('div', { className: 'dsh-tb-session-task' },
          h('span', { className: 'dsh-tb-session-task-label' }, taskLabel),
          tasks.length === 0
            ? h('p', { className: 'dsh-tb-session-no-task' }, t('sessions.noTask'))
            : h('ul', { className: 'dsh-tb-session-task-list' }, tasks.map(content =>
                h('li', { key: content, className: 'dsh-tb-session-task-item' }, content))),
        ),
        h('div', { className: 'dsh-tb-card-actions' },
          h('button', {
            type: 'button',
            className: 'dsh-tb-details',
            'aria-label': t('sessions.details.aria', { title: entry.sessionTitle }),
            onClick: () => onDetails(entry),
          }, t('sessions.details.action')),
        ),
        entry.active && h('div', { className: 'dsh-tb-card-actions' },
          h('button', {
            type: 'button',
            className: 'dsh-tb-stop',
            disabled: stopping || stopBlocked || !entry.active,
            title: t('task.stop.title'),
            'aria-label': stopping
              ? t('task.stop.ariaBusy', { title: entry.sessionTitle })
              : t('task.stop.aria', { title: entry.sessionTitle }),
            onClick: () => onStop(entry),
          },
            h('span', { className: 'dsh-tb-stop-mark', 'aria-hidden': 'true' }),
            stopping ? t('task.stop.stopping') : t('task.stop.action'),
          ),
        ),
        entry.active && h('p', { className: 'dsh-tb-stop-warning', role: 'note' },
          t('task.stop.warning')),
        entry.active && stopError && h('p', { className: 'dsh-tb-stop-error', role: 'alert' },
          stopError),
      )
    }

    function TaskBoard({
      useSessions, useWorkspaces, useSessionStatus = () => new Map(),
      openSession, refresh, tracker, stopTask, t,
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
      const [screen, setScreen] = useState({ kind: 'board' })
      const [activityRefreshKey, setActivityRefreshKey] = useState(null)

      const archivedIds = useMemo(
        () => new Set(workspaceState.archivedSessionIds || []),
        [workspaceState.archivedSessionIds],
      )
      const activeWorkspace = workspaceState.items.find(workspace => workspace.workspaceId === activeWorkspaceId) || null
      const view = useMemo(
        () => {
          const activity = buildActivity(activeWorkspace, sessionState, archivedIds, sessionStatuses, t)
          return {
            ...buildBoard(activeWorkspace, sessionState, archivedIds, sessionStatuses, t),
            activity,
            sessionBoard: buildSessionBoard(activity.entries),
          }
        },
        [activeWorkspace, sessionState, archivedIds, sessionStatuses, t],
      )
      // Archived Sessions are excluded from the board. The activity projection
      // is also pulled for the subagent Sessions below the active Workspace's
      // Sessions so their cards can show the subagents' work.
      const refreshableSessionIds = useMemo(() => {
        if (!activeWorkspace) return []
        const ids = new Set(activeWorkspace.sessionIds.filter(sessionId => !archivedIds.has(sessionId)))
        for (const sessionId of [...ids]) {
          for (const child of subagentTree(sessionId, sessionState, archivedIds)) ids.add(child.id)
        }
        return [...ids]
      }, [activeWorkspace, archivedIds, sessionState])
      const currentRefreshKey = activeWorkspace
        ? `${activeWorkspace.workspaceId}:${refreshableSessionIds.join(',')}`
        : null
      const hasActiveRunning = view.sessionBoard.columns.running.length > 0
        || view.columns.progress.some(task => task.active)
      const sessionsLoading = sessionState.phase !== 'ready' && view.sessionBoard.total === 0
      const projectionIssues = activeWorkspace
        ? activeWorkspace.sessionIds.filter(sessionId => {
            if (archivedIds.has(sessionId)) return false
            const summary = sessionState.byId ? sessionState.byId[sessionId] : undefined
            if (summary && HIDDEN_SESSION_ORIGINS.has(summary.origin)) return false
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
        setScreen({ kind: 'board' })
        setActivityRefreshKey(null)
        setRefreshFailed(false)
      }, [activeWorkspaceId])

      // A cached Session summary written before this plugin version has no
      // taskBoardActivity value. Pull it once per Workspace (when the list is
      // ready) so older Sessions' work appears without a manual Refresh. The
      // key also changes when a new subagent joins the Session tree.
      useEffect(() => {
        if (!activeWorkspace || sessionState.phase !== 'ready') return
        if (activityRefreshKey === currentRefreshKey) return
        setActivityRefreshKey(currentRefreshKey)
        const requestedWorkspaceId = activeWorkspace.workspaceId
        void refresh(refreshableSessionIds).then(
          () => {
            if (tracker.getSnapshot() === requestedWorkspaceId) setRefreshFailed(false)
          },
          () => {
            if (tracker.getSnapshot() === requestedWorkspaceId) setRefreshFailed(true)
          },
        )
      }, [activeWorkspace, sessionState.phase, activityRefreshKey, currentRefreshKey, refresh, refreshableSessionIds])

      const onRefresh = useCallback(async () => {
        if (busy) return
        setBusy(true)
        setRefreshFailed(false)
        try {
          await refresh(refreshableSessionIds)
        } catch (_error) {
          setRefreshFailed(true)
        } finally {
          setBusy(false)
        }
      }, [busy, refresh, refreshableSessionIds])

      const onStopSession = useCallback(async entry => {
        if (stoppingKey !== null) return
        setStoppingKey(entry.sessionId)
        setStopError(null)
        setStopNotice(null)
        try {
          // The Host selects the last in-progress task (if any) for the stop
          // replacement; without one it just cancels the Session's work.
          await stopTask(entry.sessionId)
          setStopNotice(entry.sessionTitle)
        } catch (error) {
          const message = error && typeof error.message === 'string' && error.message.trim().length > 0
            ? error.message.trim()
            : null
          setStopError({
            key: entry.sessionId,
            message,
            localeKey: error && typeof error.localeKey === 'string' ? error.localeKey : null,
            localeParams: error ? error.localeParams : undefined,
          })
        } finally {
          setStoppingKey(null)
        }
      }, [stopTask, stoppingKey])

      const loading = workspaceState.phase !== 'ready' && workspaceState.items.length === 0 && workspaceState.state !== 'error'
      const workspaceError = workspaceState.state === 'error'

      const screenSession = screen.sessionId && sessionState.byId
        ? sessionState.byId[screen.sessionId]
        : undefined
      const boardScreen = screen.kind === 'board' || screenSession === undefined
      const screenEntry = screenSession
        ? view.activity.entries.find(entry => entry.sessionId === screen.sessionId) || null
        : null
      const allScreenTasks = screenSession
        ? [
            ...view.columns.pending,
            ...view.columns.progress,
            ...view.columns.done,
          ].filter(task => task.sessionId === screen.sessionId)
        : []
      const screenTask = screen.taskContent
        ? allScreenTasks.find(task => task.content === screen.taskContent) || null
        : null
      const screenColumns = {
        pending: allScreenTasks.filter(task => task.status === 'pending'),
        progress: allScreenTasks.filter(task => task.status === 'in_progress'),
        done: allScreenTasks.filter(task => task.status === 'completed' || task.status === 'failed'),
      }
      const taskScreen = !boardScreen && screen.kind === 'activity'
      const taskScreenWithContent = taskScreen && typeof screen.taskContent === 'string'
      const showTaskBoard = !boardScreen && screen.kind === 'session' && allScreenTasks.length > 0
      const screenTitle = boardScreen
        ? t('nav.title')
        : taskScreenWithContent
          ? (screenTask ? screenTask.content : screen.taskContent)
          : (screenSession.displayTitle || screenSession.title || screen.sessionId)
      const screenSubtitle = boardScreen
        ? t('board.subtitle')
        : taskScreenWithContent
          ? [
              screenTask ? taskStatusLabel(screenTask.status, t) : null,
              screenSession.displayTitle || screenSession.title || screen.sessionId,
            ].filter(Boolean).join(' · ')
          : [
              screenEntry ? screenEntry.sessionAgent.label : null,
              screenEntry ? t(`activity.state.${screenEntry.state}`) : null,
              screenEntry && screenEntry.turn !== null
                ? screenEntry.step !== null
                  ? t('activity.step', { turn: screenEntry.turn, step: screenEntry.step })
                  : t('activity.turn', { turn: screenEntry.turn })
                : null,
            ].filter(Boolean).join(' · ')
      const backLabel = taskScreenWithContent ? t('task.back') : t('session.back')
      const subagentEntries = !boardScreen && screen.sessionId
        ? buildSubagentActivity(screen.sessionId, sessionState, sessionStatuses, t, archivedIds)
        : []

      const goBack = () => {
        if (taskScreenWithContent && screen.sessionId) {
          setScreen({ kind: 'session', sessionId: screen.sessionId })
        } else {
          setScreen({ kind: 'board' })
        }
      }
      const openSessionScreen = entry => {
        setScreen(entry.taskCount > 0
          ? { kind: 'session', sessionId: entry.sessionId }
          : { kind: 'activity', sessionId: entry.sessionId })
      }
      const openTaskScreen = task => {
        setScreen({ kind: 'activity', sessionId: task.sessionId, taskContent: task.content })
      }

      const renderSessionColumns = () => h('div', {
        className: 'dsh-tb-board dsh-tb-session-board',
      }, SESSION_COLUMNS.map(column => {
        const entries = view.sessionBoard.columns[column.key]
        const headingId = `dsh-tb-session-column-${column.key}`
        return h('section', {
          key: column.key,
          className: `dsh-tb-column dsh-tb-session-column is-${column.key}`,
          'aria-labelledby': headingId,
        },
          h('header', { className: 'dsh-tb-column-head' },
            h('div', { className: 'dsh-tb-column-heading' },
              h('h2', { id: headingId, className: 'dsh-tb-column-title' }, t(column.titleKey)),
              h('p', { className: 'dsh-tb-column-hint' }, t(column.hintKey)),
            ),
            h('span', {
              className: 'dsh-tb-count',
              'aria-label': t('sessions.count', { count: entries.length }),
            }, entries.length),
          ),
          h('div', { className: 'dsh-tb-cards' },
            entries.length === 0
              ? h('p', { className: 'dsh-tb-empty-col' }, t('board.columnEmpty'))
              : entries.map(entry => h(SessionCard, {
                  key: entry.sessionId,
                  entry,
                  column: column.key,
                  now,
                  onOpenSession: openSession,
                  onDetails: openSessionScreen,
                  onStop: onStopSession,
                  stopping: stoppingKey === entry.sessionId,
                  stopBlocked: stoppingKey !== null && stoppingKey !== entry.sessionId,
                  stopError: stopError && stopError.key === entry.sessionId
                    ? stopErrorMessage(stopError, t)
                    : null,
                  t,
                })),
          ),
        )
      }))

      const renderTaskColumns = columns => h('div', { className: 'dsh-tb-board' }, COLUMNS.map(column => {
        const tasks = columns[column.key]
        const headingId = `dsh-tb-column-${column.key}`
        return h('section', {
          key: column.key,
          className: `dsh-tb-column${column.key === 'done' ? ' is-done' : ''}${column.key === 'progress' ? ' is-progress' : ''}${column.key === 'pending' ? ' is-pending' : ''}`,
          'aria-labelledby': headingId,
        },
          h('header', { className: 'dsh-tb-column-head' },
            h('div', { className: 'dsh-tb-column-heading' },
              h('h2', { id: headingId, className: 'dsh-tb-column-title' }, t(column.titleKey)),
              h('p', { className: 'dsh-tb-column-hint' }, t(column.hintKey)),
            ),
            h('span', { className: 'dsh-tb-count', 'aria-label': t('board.tasks.aria', { count: tasks.length }) }, tasks.length),
          ),
          h('div', { className: 'dsh-tb-cards' },
            tasks.length === 0
              ? h('p', { className: 'dsh-tb-empty-col' }, t('board.columnEmpty'))
              : tasks.map(task => h(TaskCard, {
                  key: task.key,
                  task,
                  now,
                  openSession,
                  onOpen: () => openTaskScreen(task),
                  t,
                })),
          ),
        )
      }))

      const activityDetail = !boardScreen && h('section', {
        className: 'dsh-tb-activity-detail',
        'aria-label': t('activity.aria'),
      },
        h('div', { className: 'dsh-tb-activity-detail-head' },
          h('h2', { className: 'dsh-tb-activity-title' }, t('activity.title')),
          h('p', { className: 'dsh-tb-activity-hint' },
            taskScreenWithContent ? t('activity.hint') : t('board.noPlan.text')),
        ),
        screenEntry
          ? h(ActivityCard, { entry: screenEntry, now, openSession, t, expanded: true })
          : h('p', { className: 'dsh-tb-state-text' }, t('activity.noActivity')),
        subagentEntries.length > 0 && h('section', {
          className: 'dsh-tb-subagents',
          'aria-label': t('activity.subagents'),
        },
          h('h3', { className: 'dsh-tb-subagents-title' }, t('activity.subagents')),
          h('div', { className: 'dsh-tb-subagents-list' }, subagentEntries.map(entry =>
            h(ActivityCard, { key: entry.sessionId, entry, now, openSession, t, expanded: true }))),
        ),
      )

      return h('main', { className: 'dsh-tb-root', 'aria-label': t('board.aria') },
        h('style', null, CSS),
        h('div', { className: 'dsh-tb-inner' },
          h('header', { className: 'dsh-tb-head' },
            h('div', null,
              boardScreen
                ? [
                    h('p', { key: 'eyebrow', className: 'dsh-tb-eyebrow' }, t('workspace.word')),
                    h('h1', { key: 'title', className: 'dsh-tb-title' }, t('nav.title')),
                    h('p', { key: 'subtitle', className: 'dsh-tb-subtitle' }, t('board.subtitle')),
                  ]
                : [
                    h('button', {
                      key: 'back',
                      type: 'button',
                      className: 'dsh-tb-back',
                      onClick: goBack,
                    }, `← ${backLabel}`),
                    h('h1', { key: 'title', className: 'dsh-tb-title' }, screenTitle),
                    h('p', { key: 'subtitle', className: 'dsh-tb-subtitle' }, screenSubtitle),
                  ],
            ),
            h('button', {
              type: 'button',
              className: 'dsh-tb-button',
              disabled: busy,
              onClick: onRefresh,
            }, busy ? t('board.refreshing') : t('board.refresh')),
          ),
          refreshFailed && h('div', { className: 'dsh-tb-notice', role: 'alert' },
            t('board.refreshFailed')),
          stopNotice && h('div', { className: 'dsh-tb-notice is-success', role: 'status' },
            t('task.stop.notice', { title: stopNotice })),
          projectionIssues > 0 && h('div', { className: 'dsh-tb-notice', role: 'status' },
            t('board.projectionIssues', { count: projectionIssues })),
          loading
            ? h('div', { className: 'dsh-tb-state', role: 'status' },
                h('p', { className: 'dsh-tb-state-title' }, t('board.loading.title')),
                h('p', { className: 'dsh-tb-state-text' }, t('board.loading.text')),
              )
            : workspaceError
              ? h('div', { className: 'dsh-tb-state is-error', role: 'alert' },
                  h('p', { className: 'dsh-tb-state-title' }, t('board.workspaceError.title')),
                  h('p', { className: 'dsh-tb-state-text' },
                    (workspaceState.error && workspaceState.error.message)
                      ? t('board.workspaceError.message', { message: workspaceState.error.message })
                      : t('board.workspaceError.plain')),
                )
              : workspaceState.items.length === 0
                ? h('div', { className: 'dsh-tb-state' },
                    h('p', { className: 'dsh-tb-state-title' }, t('board.noWorkspace.title')),
                    h('p', { className: 'dsh-tb-state-text' },
                      t('board.noWorkspace.text')),
                  )
                : boardScreen
                  ? h(React.Fragment, null,
                      h('section', { className: 'dsh-tb-workspace', 'aria-label': t('board.workspace.aria') },
                        h('div', { className: 'dsh-tb-workspace-main' },
                          h('label', { className: 'dsh-tb-label', htmlFor: 'dsh-tb-workspace-select' }, t('board.workspace.active')),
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
                      ),
                      h('section', { className: 'dsh-tb-sessions', 'aria-label': t('sessions.title') },
                        h('div', { className: 'dsh-tb-sessions-head' },
                          h('h2', { className: 'dsh-tb-sessions-title' }, t('sessions.title')),
                          h('p', { className: 'dsh-tb-sessions-hint' }, t('sessions.hint')),
                        ),
                        sessionsLoading
                          ? h('div', { className: 'dsh-tb-state', role: 'status' },
                              h('p', { className: 'dsh-tb-state-title' }, t('board.sessionsLoading.title')),
                              h('p', { className: 'dsh-tb-state-text' },
                                t('board.sessionsLoading.text')),
                            )
                          : view.sessionBoard.total === 0
                            ? h('div', { className: 'dsh-tb-state', role: 'status' },
                                h('p', { className: 'dsh-tb-state-title' }, t('sessions.empty.title')),
                                h('p', { className: 'dsh-tb-state-text' },
                                  t('sessions.empty.text')),
                              )
                            : renderSessionColumns(),
                      ),
                    )
                  : showTaskBoard
                    ? h('section', { className: 'dsh-tb-session-tasks', 'aria-label': t('session.tasks.title') },
                        h('div', { className: 'dsh-tb-session-tasks-head' },
                          h('h2', { className: 'dsh-tb-session-tasks-title' }, t('session.tasks.title')),
                          h('p', { className: 'dsh-tb-session-tasks-hint' }, t('session.tasks.hint')),
                        ),
                        renderTaskColumns(screenColumns),
                      )
                    : activityDetail,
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
      ctx.effect(
        () => ctx.locale.register(LOCALE_NAMESPACE, LOCALE_DICTIONARIES),
        'task-board: locale dictionaries',
      )
      const translate = ctx.locale.bind(LOCALE_NAMESPACE)

      const tracker = createWorkspaceTracker(ctx)
      ctx.effect(() => tracker.watch(), 'task-board: active workspace tracker')

      const openSession = (sessionId) => {
        ctx.uiWorkspace.openSession(sessionId)
      }
      const refresh = async (sessionIds) => {
        const ids = Array.isArray(sessionIds) ? sessionIds : []
        await ctx.sessions.refresh()
        const results = await Promise.allSettled(
          ids.map(sessionId => ctx.sessions.refreshProjections(sessionId)),
        )
        const listState = ctx.sessions.list.getSnapshot()
        const failedProjection = ids.some(sessionId =>
          listState.projectionsBySession?.[sessionId]?.state === 'error')
        if (results.some(result => result.status === 'rejected')
          || failedProjection
          || listState.state === 'error'
          || listState.phase !== 'ready') {
          throw new Error(translate('task.refreshProjectionsFailed'))
        }
      }
      const localizedError = (key, params) => {
        const error = new Error(translate(key, params))
        error.localeKey = key
        error.localeParams = params
        return error
      }
      const stopTask = async (sessionId, content) => {
        const commands = ctx.remote && ctx.remote.commands
        if (!commands || typeof commands.execute !== 'function') {
          throw localizedError('task.commandUnavailableBuild')
        }
        const task = typeof content === 'string' ? content.trim() : ''
        const commandLine = task.length > 0 ? `/${STOP_COMMAND} ${task}` : `/${STOP_COMMAND}`
        const result = await commands.execute(
          sessionId,
          commandLine,
          [],
        )
        if (!result.ok) {
          const message = result.error.message || result.error.code
          if (!message) throw localizedError('task.commandError')
          const messageKey = HOST_COMMAND_KEYS.get(message)
          if (messageKey) throw localizedError(messageKey)
          throw new Error(message)
        }
        if (result.value === undefined) {
          throw localizedError('task.commandUnavailableSession')
        }
        if (result.value.result.kind === 'error') {
          const text = result.value.result.text
          const messageKey = typeof text === 'string' ? HOST_COMMAND_KEYS.get(text) : undefined
          if (messageKey) throw localizedError(messageKey)
          if (typeof text === 'string' && text.length > 0) throw new Error(text)
          throw localizedError('task.commandRejected')
        }
        return result.value.result
      }

      ctx.effect(
        () => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 18,
          label: () => translate('nav.title'),
        }, BoardIcon)),
        'task-board: sidebar entry',
      )

      ctx.effect(
        () => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: LOCALE_NAMESPACE,
          inject: () => ({ openSession, refresh, tracker, stopTask }),
        }, TaskBoard)),
        'task-board: main panel',
      )
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace', 'sessions', 'workspaces', 'remote', 'remote.commands', 'uiSession.sessionStatus'],
      apply,
    }
  },
})
