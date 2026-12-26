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
    const LOCALE_NAMESPACE = 'taskBoard'

    /**
     * Client copy for every locale shipped by DeepSeek Harness 0.3.0-rc.5.
     * Plain flat dictionaries: keys and placeholders are identical across all
     * locales. DSH falls back to English when a locale has no entry yet.
     */
    const LOCALE_DICTIONARIES = {
      en: {
        "nav.title": 'Task board',
        "board.aria": 'Workspace task board',
        "board.subtitle": 'Agent plans from todo_write in the active Workspace. Progress, completed tasks, and errors on one board.',
        "board.refresh": 'Refresh',
        "board.refreshing": 'Refreshing…',
        "board.refreshFailed": 'Could not refresh the data. Showing the last known values — try again.',
        "board.projectionIssues": 'Could not read tasks for {count} sessions. Select Refresh to try again.',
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
        "board.sessionsLoading.text": 'Checking task plans in this Workspace’s sessions.',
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
        "task.stop.title": 'Stop the running task, its agent, and its subagents. The message queue will be cleared. Later tasks will disappear from the plan.',
        "task.stop.blockedTitle": 'Only a running task can be stopped. The session has no active turn right now.',
        "task.stop.aria": 'Stop task “{task}”',
        "task.stop.ariaBusy": 'Stopping task “{task}”',
        "task.stop.stopping": 'Stopping…',
        "task.stop.action": 'Stop task',
        "task.stop.warning": 'Cancels the agent and its subagents and clears the message queue. Later tasks will disappear from the plan.',
        "task.stop.notice": 'Task “{task}” stopped. Reason: stopped by the user.',
        "task.stop.failed": 'Could not stop the task: {message}',
        "task.stop.retry": 'try again.',
        "task.refreshProjectionsFailed": 'Could not refresh the task projections',
        "task.commandUnavailableBuild": 'the stop command is unavailable in this DSH build.',
        "task.commandError": 'command error',
        "task.commandUnavailableSession": 'the stop command is unavailable in this session.',
        "task.commandRejected": 'the command rejected stopping the task.',
        "host.stop.noTask": 'Specify the task to stop.',
        "host.stop.notFound": 'The task was not found in this session’s current plan. The agent may have already updated the list.',
        "host.stop.notRunnable": 'Only a running task can be stopped.',
        "host.stop.idle": 'The task is not running right now: the session has no active turn.',
        "host.stop.success": 'Task stopped. Later tasks were removed from the plan.',
        "host.stop.partialFailure": 'Could not stop some of the session’s actions',
        "workspace.word": 'Workspace',
      },
      ru: {
        "nav.title": 'Доска задач',
        "board.aria": 'Доска задач рабочего пространства',
        "board.subtitle": 'Планы агентов из todo_write в активном рабочем пространстве. Ход выполнения, готовые задачи и ошибки — на одной доске.',
        "board.refresh": 'Обновить',
        "board.refreshing": 'Обновляем…',
        "board.refreshFailed": 'Не удалось обновить данные. Показаны последние известные значения — попробуйте ещё раз.',
        "board.projectionIssues": 'Не удалось прочитать задачи {count} сессий. Нажмите «Обновить», чтобы повторить.',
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
        "board.sessionsLoading.text": 'Проверяем планы задач в сессиях этого рабочего пространства.',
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
        "task.stop.title": 'Остановить выполняющуюся задачу, агента и его субагентов. Очередь сообщений будет очищена. Последующие задачи исчезнут из плана.',
        "task.stop.blockedTitle": 'Остановить можно только выполняющуюся задачу. Сейчас у сессии нет активного хода.',
        "task.stop.aria": 'Остановить задачу «{task}»',
        "task.stop.ariaBusy": 'Останавливаем задачу «{task}»',
        "task.stop.stopping": 'Останавливаем…',
        "task.stop.action": 'Остановить задачу',
        "task.stop.warning": 'Отменит агента и его субагентов, очистит очередь сообщений. Последующие задачи исчезнут из плана.',
        "task.stop.notice": 'Задача «{task}» остановлена. Причина: прекращена пользователем.',
        "task.stop.failed": 'Не удалось остановить задачу: {message}',
        "task.stop.retry": 'попробуйте ещё раз.',
        "task.refreshProjectionsFailed": 'Не удалось обновить проекции задач',
        "task.commandUnavailableBuild": 'команда остановки недоступна в этой сборке DSH.',
        "task.commandError": 'ошибка команды',
        "task.commandUnavailableSession": 'команда остановки недоступна в этой сессии.',
        "task.commandRejected": 'команда отклонила остановку задачи.',
        "host.stop.noTask": 'Укажите задачу, которую нужно остановить.',
        "host.stop.notFound": 'Задача не найдена в текущем плане этой сессии. Возможно, агент уже обновил список.',
        "host.stop.notRunnable": 'Остановить можно только выполняющуюся задачу.',
        "host.stop.idle": 'Задача сейчас не выполняется: у сессии нет активного хода.',
        "host.stop.success": 'Задача остановлена. Последующие задачи убраны из плана.',
        "host.stop.partialFailure": 'Не удалось остановить часть действий сессии',
        "workspace.word": 'Рабочее пространство',
      },
      zh: {
        "nav.title": '任务看板',
        "board.aria": '工作区任务看板',
        "board.subtitle": '活动工作区中 todo_write 的智能体计划。进度、已完成任务和错误，一板尽览。',
        "board.refresh": '刷新',
        "board.refreshing": '正在刷新…',
        "board.refreshFailed": '无法刷新数据。当前显示的是最近一次已知的值，请重试。',
        "board.projectionIssues": '无法读取 {count} 个会话中的任务。请选择“刷新”重试。',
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
        "board.sessionsLoading.text": '正在检查此工作区各会话中的任务计划。',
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
        "task.stop.title": '停止正在运行的任务、其智能体及其子智能体。消息队列将被清空。后续任务将从计划中消失。',
        "task.stop.blockedTitle": '只能停止正在运行的任务。会话当前没有活动轮次。',
        "task.stop.aria": '停止任务“{task}”',
        "task.stop.ariaBusy": '正在停止任务“{task}”',
        "task.stop.stopping": '正在停止…',
        "task.stop.action": '停止任务',
        "task.stop.warning": '将取消智能体及其子智能体，并清空消息队列。后续任务将从计划中消失。',
        "task.stop.notice": '任务“{task}”已停止。原因：已被用户停止。',
        "task.stop.failed": '无法停止任务：{message}',
        "task.stop.retry": '请重试。',
        "task.refreshProjectionsFailed": '无法刷新任务投影',
        "task.commandUnavailableBuild": '此 DSH 版本不提供停止命令。',
        "task.commandError": '命令错误',
        "task.commandUnavailableSession": '此会话不提供停止命令。',
        "task.commandRejected": '命令拒绝了停止任务的请求。',
        "host.stop.noTask": '请指定要停止的任务。',
        "host.stop.notFound": '在当前会话的计划中未找到该任务。智能体可能已经更新了列表。',
        "host.stop.notRunnable": '只能停止正在运行的任务。',
        "host.stop.idle": '该任务当前未在运行：会话没有活动的轮次。',
        "host.stop.success": '任务已停止。后续任务已从计划中移除。',
        "host.stop.partialFailure": '无法停止会话的部分操作',
        "workspace.word": '工作区',
      },
      ja: {
        "nav.title": 'タスクボード',
        "board.aria": 'ワークスペースのタスクボード',
        "board.subtitle": 'アクティブなワークスペースにある todo_write のエージェントプラン。進捗、完了したタスク、エラーを 1 つのボードで確認できます。',
        "board.refresh": '更新',
        "board.refreshing": '更新中…',
        "board.refreshFailed": 'データを更新できませんでした。最後に取得した値を表示しています。もう一度お試しください。',
        "board.projectionIssues": '{count} 個のセッションのタスクを読み込めませんでした。「更新」を選択して再試行してください。',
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
        "board.sessionsLoading.text": 'このワークスペースのセッションでタスクプランを確認しています。',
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
        "task.stop.title": '実行中のタスク、エージェント、サブエージェントを停止します。メッセージキューはクリアされます。後続のタスクはプランから削除されます。',
        "task.stop.blockedTitle": '実行中のタスクのみ停止できます。現在このセッションにアクティブなターンはありません。',
        "task.stop.aria": 'タスク「{task}」を停止',
        "task.stop.ariaBusy": 'タスク「{task}」を停止中',
        "task.stop.stopping": '停止中…',
        "task.stop.action": 'タスクを停止',
        "task.stop.warning": 'エージェントとサブエージェントをキャンセルし、メッセージキューをクリアします。後続のタスクはプランから削除されます。',
        "task.stop.notice": 'タスク「{task}」を停止しました。原因：ユーザーによって停止されました。',
        "task.stop.failed": 'タスクを停止できませんでした：{message}',
        "task.stop.retry": 'もう一度お試しください。',
        "task.refreshProjectionsFailed": 'タスクのプロジェクションを更新できませんでした',
        "task.commandUnavailableBuild": 'この DSH ビルドでは停止コマンドを利用できません。',
        "task.commandError": 'コマンドエラー',
        "task.commandUnavailableSession": 'このセッションでは停止コマンドを利用できません。',
        "task.commandRejected": 'コマンドがタスクの停止を拒否しました。',
        "host.stop.noTask": '停止するタスクを指定してください。',
        "host.stop.notFound": 'このセッションの現在のプランにタスクが見つかりませんでした。エージェントがすでにリストを更新した可能性があります。',
        "host.stop.notRunnable": '停止できるのは実行中のタスクのみです。',
        "host.stop.idle": 'このタスクは現在実行中ではありません。セッションにアクティブなターンがありません。',
        "host.stop.success": 'タスクを停止しました。後続のタスクはプランから削除されました。',
        "host.stop.partialFailure": 'セッションの一部の操作を停止できませんでした',
        "workspace.word": 'ワークスペース',
      },
      es: {
        "nav.title": 'Tablero de tareas',
        "board.aria": 'Tablero de tareas del espacio de trabajo',
        "board.subtitle": 'Los planes del agente desde todo_write en el espacio de trabajo activo. Avance, tareas completadas y errores en un solo tablero.',
        "board.refresh": 'Actualizar',
        "board.refreshing": 'Actualizando…',
        "board.refreshFailed": 'No se pudieron actualizar los datos. Se muestran los últimos valores conocidos; inténtalo de nuevo.',
        "board.projectionIssues": 'No se pudieron leer las tareas de {count} sesiones. Selecciona Actualizar para intentarlo de nuevo.',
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
        "board.sessionsLoading.text": 'Comprobando los planes de tareas en las sesiones de este espacio de trabajo.',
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
        "task.stop.title": 'Detener la tarea en curso, su agente y sus subagentes. Se vaciará la cola de mensajes. Las tareas posteriores desaparecerán del plan.',
        "task.stop.blockedTitle": 'Solo se puede detener una tarea en curso. La sesión no tiene ningún turno activo ahora mismo.',
        "task.stop.aria": 'Detener la tarea «{task}»',
        "task.stop.ariaBusy": 'Deteniendo la tarea «{task}»',
        "task.stop.stopping": 'Deteniendo…',
        "task.stop.action": 'Detener tarea',
        "task.stop.warning": 'Cancelará el agente y sus subagentes y vaciará la cola de mensajes. Las tareas posteriores desaparecerán del plan.',
        "task.stop.notice": 'Tarea «{task}» detenida. Motivo: detenida por el usuario.',
        "task.stop.failed": 'No se pudo detener la tarea: {message}',
        "task.stop.retry": 'inténtalo de nuevo.',
        "task.refreshProjectionsFailed": 'No se pudieron actualizar las proyecciones de tareas',
        "task.commandUnavailableBuild": 'el comando de detención no está disponible en esta compilación de DSH.',
        "task.commandError": 'error del comando',
        "task.commandUnavailableSession": 'el comando de detención no está disponible en esta sesión.',
        "task.commandRejected": 'el comando rechazó la detención de la tarea.',
        "host.stop.noTask": 'Indica la tarea que quieres detener.',
        "host.stop.notFound": 'La tarea no se encontró en el plan actual de esta sesión. Es posible que el agente ya haya actualizado la lista.',
        "host.stop.notRunnable": 'Solo se puede detener una tarea en curso.',
        "host.stop.idle": 'La tarea no se está ejecutando ahora: la sesión no tiene un turno activo.',
        "host.stop.success": 'Tarea detenida. Las tareas posteriores se eliminaron del plan.',
        "host.stop.partialFailure": 'No se pudieron detener algunas acciones de la sesión',
        "workspace.word": 'Espacio de trabajo',
      },
      fr: {
        "nav.title": 'Tableau des tâches',
        "board.aria": 'Tableau des tâches de l’espace de travail',
        "board.subtitle": 'Les plans de l’agent issus de todo_write dans l’espace de travail actif. Progression, tâches terminées et erreurs sur un seul tableau.',
        "board.refresh": 'Actualiser',
        "board.refreshing": 'Actualisation…',
        "board.refreshFailed": 'Impossible d’actualiser les données. Les dernières valeurs connues sont affichées ; réessayez.',
        "board.projectionIssues": 'Impossible de lire les tâches de {count} sessions. Sélectionnez Actualiser pour réessayer.',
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
        "board.sessionsLoading.text": 'Vérification des plans de tâches dans les sessions de cet espace de travail.',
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
        "task.stop.title": 'Arrêter la tâche en cours, son agent et ses sous-agents. La file de messages sera vidée. Les tâches suivantes disparaîtront du plan.',
        "task.stop.blockedTitle": 'Seule une tâche en cours peut être arrêtée. La session n’a aucun tour actif pour le moment.',
        "task.stop.aria": 'Arrêter la tâche « {task} »',
        "task.stop.ariaBusy": 'Arrêt de la tâche « {task} »',
        "task.stop.stopping": 'Arrêt…',
        "task.stop.action": 'Arrêter la tâche',
        "task.stop.warning": 'Annule l’agent et ses sous-agents et vide la file de messages. Les tâches suivantes disparaîtront du plan.',
        "task.stop.notice": 'Tâche « {task} » arrêtée. Raison : arrêtée par l’utilisateur.',
        "task.stop.failed": 'Impossible d’arrêter la tâche : {message}',
        "task.stop.retry": 'réessayez.',
        "task.refreshProjectionsFailed": 'Impossible d’actualiser les projections des tâches',
        "task.commandUnavailableBuild": 'la commande d’arrêt n’est pas disponible dans cette version de DSH.',
        "task.commandError": 'erreur de commande',
        "task.commandUnavailableSession": 'la commande d’arrêt n’est pas disponible dans cette session.',
        "task.commandRejected": 'la commande a refusé d’arrêter la tâche.',
        "host.stop.noTask": 'Indiquez la tâche à arrêter.',
        "host.stop.notFound": 'La tâche est introuvable dans le plan actuel de cette session. L’agent a peut-être déjà mis à jour la liste.',
        "host.stop.notRunnable": 'Seule une tâche en cours peut être arrêtée.',
        "host.stop.idle": 'La tâche n’est pas en cours d’exécution : la session n’a aucun tour actif.',
        "host.stop.success": 'Tâche arrêtée. Les tâches suivantes ont été supprimées du plan.',
        "host.stop.partialFailure": 'Impossible d’arrêter certaines actions de la session',
        "workspace.word": 'Espace de travail',
      },
      de: {
        "nav.title": 'Aufgabenboard',
        "board.aria": 'Aufgabenboard des Arbeitsbereichs',
        "board.subtitle": 'Agentenpläne aus todo_write im aktiven Arbeitsbereich. Fortschritt, erledigte Aufgaben und Fehler auf einem Board.',
        "board.refresh": 'Aktualisieren',
        "board.refreshing": 'Wird aktualisiert…',
        "board.refreshFailed": 'Die Daten konnten nicht aktualisiert werden. Es werden die zuletzt bekannten Werte angezeigt – versuchen Sie es erneut.',
        "board.projectionIssues": 'Die Aufgaben aus {count} Sitzungen konnten nicht gelesen werden. Wählen Sie Aktualisieren, um es erneut zu versuchen.',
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
        "board.sessionsLoading.text": 'Aufgabenpläne in den Sitzungen dieses Arbeitsbereichs werden geprüft.',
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
        "task.stop.title": 'Die laufende Aufgabe, ihren Agenten und seine Subagenten stoppen. Die Nachrichtenwarteschlange wird geleert. Spätere Aufgaben werden aus dem Plan entfernt.',
        "task.stop.blockedTitle": 'Nur eine laufende Aufgabe kann gestoppt werden. Die Sitzung hat gerade keine aktive Runde.',
        "task.stop.aria": 'Aufgabe „{task}“ stoppen',
        "task.stop.ariaBusy": 'Aufgabe „{task}“ wird gestoppt',
        "task.stop.stopping": 'Wird gestoppt…',
        "task.stop.action": 'Aufgabe stoppen',
        "task.stop.warning": 'Bricht den Agenten und seine Subagenten ab und leert die Nachrichtenwarteschlange. Spätere Aufgaben werden aus dem Plan entfernt.',
        "task.stop.notice": 'Aufgabe „{task}“ gestoppt. Grund: vom Benutzer gestoppt.',
        "task.stop.failed": 'Die Aufgabe konnte nicht gestoppt werden: {message}',
        "task.stop.retry": 'versuchen Sie es erneut.',
        "task.refreshProjectionsFailed": 'Die Aufgabenprojektionen konnten nicht aktualisiert werden',
        "task.commandUnavailableBuild": 'der Stoppbefehl ist in diesem DSH-Build nicht verfügbar.',
        "task.commandError": 'Befehlsfehler',
        "task.commandUnavailableSession": 'der Stoppbefehl ist in dieser Sitzung nicht verfügbar.',
        "task.commandRejected": 'der Befehl hat das Stoppen der Aufgabe abgelehnt.',
        "host.stop.noTask": 'Geben Sie die Aufgabe an, die gestoppt werden soll.',
        "host.stop.notFound": 'Die Aufgabe wurde im aktuellen Plan dieser Sitzung nicht gefunden. Möglicherweise hat der Agent die Liste bereits aktualisiert.',
        "host.stop.notRunnable": 'Nur eine laufende Aufgabe kann gestoppt werden.',
        "host.stop.idle": 'Die Aufgabe läuft gerade nicht: Die Sitzung hat keine aktive Runde.',
        "host.stop.success": 'Aufgabe gestoppt. Spätere Aufgaben wurden aus dem Plan entfernt.',
        "host.stop.partialFailure": 'Einige Aktionen der Sitzung konnten nicht gestoppt werden',
        "workspace.word": 'Arbeitsbereich',
      },
      pt: {
        "nav.title": 'Quadro de tarefas',
        "board.aria": 'Quadro de tarefas do espaço de trabalho',
        "board.subtitle": 'Planos do agente a partir de todo_write no espaço de trabalho ativo. Progresso, tarefas concluídas e erros em um só quadro.',
        "board.refresh": 'Atualizar',
        "board.refreshing": 'Atualizando…',
        "board.refreshFailed": 'Não foi possível atualizar os dados. Exibindo os últimos valores conhecidos; tente novamente.',
        "board.projectionIssues": 'Não foi possível ler as tarefas de {count} sessões. Selecione Atualizar para tentar novamente.',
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
        "board.sessionsLoading.text": 'Verificando os planos de tarefas nas sessões deste espaço de trabalho.',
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
        "task.stop.title": 'Parar a tarefa em andamento, o agente e os subagentes. A fila de mensagens será esvaziada. As tarefas posteriores desaparecerão do plano.',
        "task.stop.blockedTitle": 'Só é possível parar uma tarefa em andamento. A sessão não tem um turno ativo agora.',
        "task.stop.aria": 'Parar tarefa “{task}”',
        "task.stop.ariaBusy": 'Parando a tarefa “{task}”',
        "task.stop.stopping": 'Parando…',
        "task.stop.action": 'Parar tarefa',
        "task.stop.warning": 'Cancela o agente e os subagentes e esvazia a fila de mensagens. As tarefas posteriores desaparecerão do plano.',
        "task.stop.notice": 'Tarefa “{task}” interrompida. Motivo: interrompida pelo usuário.',
        "task.stop.failed": 'Não foi possível parar a tarefa: {message}',
        "task.stop.retry": 'tente novamente.',
        "task.refreshProjectionsFailed": 'Não foi possível atualizar as projeções de tarefas',
        "task.commandUnavailableBuild": 'o comando de parada não está disponível nesta versão do DSH.',
        "task.commandError": 'erro do comando',
        "task.commandUnavailableSession": 'o comando de parada não está disponível nesta sessão.',
        "task.commandRejected": 'o comando rejeitou a parada da tarefa.',
        "host.stop.noTask": 'Informe a tarefa que deseja parar.',
        "host.stop.notFound": 'A tarefa não foi encontrada no plano atual desta sessão. Talvez o agente já tenha atualizado a lista.',
        "host.stop.notRunnable": 'Só é possível parar uma tarefa em andamento.',
        "host.stop.idle": 'A tarefa não está em execução agora: a sessão não tem um turno ativo.',
        "host.stop.success": 'Tarefa interrompida. As tarefas posteriores foram removidas do plano.',
        "host.stop.partialFailure": 'Não foi possível parar algumas ações da sessão',
        "workspace.word": 'Espaço de trabalho',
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
      ['Задача сейчас не выполняется: у сессии нет активного хода.', 'host.stop.idle'],
      ['Задача остановлена. Последующие задачи убраны из плана.', 'host.stop.success'],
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
      task, now, openSession, onStop, stopping, stopBlocked, stopError, t,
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
      const canStop = task.status === 'in_progress'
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
        canStop && h('div', { className: 'dsh-tb-card-actions' },
          h('button', {
            type: 'button',
            className: 'dsh-tb-stop',
            disabled: stopping || stopBlocked || !task.active,
            title: task.active
              ? t('task.stop.title')
              : t('task.stop.blockedTitle'),
            'aria-label': stopping
              ? t('task.stop.ariaBusy', { task: task.content })
              : t('task.stop.aria', { task: task.content }),
            onClick: () => onStop(task),
          },
            h('span', { className: 'dsh-tb-stop-mark', 'aria-hidden': 'true' }),
            stopping ? t('task.stop.stopping') : t('task.stop.action'),
          ),
        ),
        canStop && task.active && h('p', { className: 'dsh-tb-stop-warning', role: 'note' },
          t('task.stop.warning')),
        canStop && stopError && h('p', { className: 'dsh-tb-stop-error', role: 'alert' },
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

      const archivedIds = useMemo(
        () => new Set(workspaceState.archivedSessionIds || []),
        [workspaceState.archivedSessionIds],
      )
      const activeWorkspace = workspaceState.items.find(workspace => workspace.workspaceId === activeWorkspaceId) || null
      const view = useMemo(
        () => buildBoard(activeWorkspace, sessionState, archivedIds, sessionStatuses, t),
        [activeWorkspace, sessionState, archivedIds, sessionStatuses, t],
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
          setStopNotice(task.content)
        } catch (error) {
          const message = error && typeof error.message === 'string' && error.message.trim().length > 0
            ? error.message.trim()
            : null
          setStopError({
            key: task.key,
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

      return h('main', { className: 'dsh-tb-root', 'aria-label': t('board.aria') },
        h('style', null, CSS),
        h('div', { className: 'dsh-tb-inner' },
          h('header', { className: 'dsh-tb-head' },
            h('div', null,
              h('p', { className: 'dsh-tb-eyebrow' }, t('workspace.word')),
              h('h1', { className: 'dsh-tb-title' }, t('nav.title')),
              h('p', { className: 'dsh-tb-subtitle' }, t('board.subtitle')),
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
            t('task.stop.notice', { task: stopNotice })),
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
                : [
                    h('section', { className: 'dsh-tb-workspace', 'aria-label': t('board.workspace.aria'), key: 'workspace' },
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
                      h('div', { className: 'dsh-tb-legend', 'aria-label': t('board.legend.aria') },
                        h('span', { className: 'dsh-tb-legend-item' }, h('span', { className: 'dsh-tb-dot is-pending' }), t('board.legend.pending')),
                        h('span', { className: 'dsh-tb-legend-item' }, h('span', { className: 'dsh-tb-dot is-running' }), t('board.legend.progress')),
                        h('span', { className: 'dsh-tb-legend-item' }, h('span', { className: 'dsh-tb-dot is-success' }), t('board.legend.done')),
                        h('span', { className: 'dsh-tb-legend-item' }, h('span', { className: 'dsh-tb-dot is-error' }), t('board.legend.error')),
                      ),
                    ),
                    activeWorkspace && view.total === 0
                      ? sessionsLoading
                        ? h('div', { className: 'dsh-tb-state', key: 'sessions-loading', role: 'status' },
                            h('p', { className: 'dsh-tb-state-title' }, t('board.sessionsLoading.title')),
                            h('p', { className: 'dsh-tb-state-text' },
                              t('board.sessionsLoading.text')),
                          )
                        : h('div', { className: 'dsh-tb-state', key: 'empty', role: 'status' },
                            h('p', { className: 'dsh-tb-state-title' }, t('board.empty.title')),
                            h('p', { className: 'dsh-tb-state-text' },
                              t('board.empty.text')),
                          )
                      : activeWorkspace && h(React.Fragment, { key: 'board' },
                          h('section', { className: 'dsh-tb-summary', 'aria-label': t('board.summary.aria') },
                            h('div', { className: 'dsh-tb-summary-top' },
                              h('span', { className: 'dsh-tb-summary-title' }, t('board.summary.title')),
                              h('span', { className: 'dsh-tb-summary-percent' }, `${view.percent}%`),
                            ),
                            h('div', {
                              className: 'dsh-tb-progress dsh-tb-progress-lg',
                              role: 'progressbar',
                              'aria-label': t('board.summary.aria'),
                              'aria-valuemin': 0,
                              'aria-valuemax': 100,
                              'aria-valuenow': view.percent,
                              'aria-valuetext': t('board.summary.value', {
                                percent: view.percent,
                                finished: view.finished,
                                total: view.total,
                              }),
                            }, h('div', {
                              className: 'dsh-tb-progress-fill',
                              style: { width: `${view.percent}%` },
                            })),
                            h('div', { className: 'dsh-tb-summary-detail' },
                              t('board.summary.detail', {
                                finished: view.finished,
                                total: view.total,
                                sessions: view.sessionCount,
                              })),
                            h('div', { className: 'dsh-tb-chips' },
                              h('span', { className: 'dsh-tb-chip' }, h('span', { className: 'dsh-tb-dot is-pending' }), t('board.summary.pending', { count: view.counts.pending })),
                              h('span', { className: 'dsh-tb-chip' }, h('span', { className: 'dsh-tb-dot is-running' }), t('board.summary.progress', { count: view.counts.progress })),
                              h('span', { className: 'dsh-tb-chip' }, h('span', { className: 'dsh-tb-dot is-success' }), t('board.summary.done', { count: view.counts.completed })),
                              h('span', { className: 'dsh-tb-chip is-error' }, h('span', { className: 'dsh-tb-dot is-error' }), t('board.summary.failed', { count: view.counts.failed })),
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
                                      onStop: onStopTask,
                                      stopping: stoppingKey === task.key,
                                      stopBlocked: stoppingKey !== null && stoppingKey !== task.key,
                                      stopError: stopError && stopError.key === task.key
                                        ? stopErrorMessage(stopError, t)
                                        : null,
                                      t,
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
        await ctx.sessions.refresh()
        const results = await Promise.allSettled(
          (sessionIds || []).map(sessionId => ctx.sessions.refreshProjections(sessionId)),
        )
        if (results.some(result => result.status === 'rejected')) {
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
        const result = await commands.execute(
          sessionId,
          `/${STOP_COMMAND} ${content}`,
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
