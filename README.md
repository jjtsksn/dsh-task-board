# Task board for DeepSeek Harness

[![CI](https://github.com/jjtsksn/dsh-task-board/actions/workflows/ci.yml/badge.svg)](https://github.com/jjtsksn/dsh-task-board/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

A DeepSeek Harness bundle that adds a **Task board** entry to the Web sidebar
and a central panel for the active Workspace. The board groups the Workspace's
Sessions into **Planned**, **Running**, and **Completed** columns. Select the
Session title to open the Session itself in DSH; select **Details** to see the
Session's `todo_write` task board. Open one of its tasks to see what the Agent
and its subagents are doing in depth. A Session without a task plan goes
straight to that detailed work.

![Task board with waiting, running and failed tasks](docs/preview.webp)

*Illustrative `todo_write` board of a Session (the Session view's three
columns). The first screen is the three-column Session board described below.
Local path and Session identifiers are redacted in the image.*

## What it shows

### Session board

The first screen groups the active Workspace's Sessions into three columns:

- **Planned** — the Session is not running now, but it has an unfinished
  `todo_write` plan (one or more `pending` or `in_progress` tasks). The card
  lists those tasks.
- **Running** — an Agent turn is running, a live subagent is working, or the
  Session is waiting for your answer to an approval, question, or plan review.
  The card lists the `todo_write` tasks marked `in_progress`, or says that no
  task is in progress when the Agent works without one.
- **Completed** — work already ran in this Session and has finished. The card
  shows the last turn outcome when one is recorded; a failed outcome also
  shows its reason. A Session whose plan is fully done or failed belongs here
  as well.

Running wins when a Session both has an active Agent and an unfinished plan.
When a Session is not running, an unfinished plan also wins over the last
outcome: it stays **Planned** after a turn that completed, failed, or was
stopped, and that outcome remains visible on its card. Completed work includes
successful, failed, and stopped turns. A Session with no plan and no recorded
activity (for example, a new empty Session) stays out of the board. Side
conversations and subagent child Sessions are not separate cards on this
board; use DSH's own Session navigation to open them. Each card shows the Session
title, its Agent preset, the current state, and the elapsed or last-update
time. Select the Session title to open the Session itself in DSH; select
**Details** to open its Session view. A Running Session card also offers
**Stop work**.

**Planned** means an unfinished plan from DSH's `todo_write` tool, not a
scheduled automation task. Sessions linked to automation tasks are classified
by their current work like every other Session.

### Session view

A Session that has a `todo_write` plan shows the three-column task board for
that Session:

- **Waiting** — `todo_write` items with status `pending`;
- **In progress** — items with status `in_progress`;
- **Done** — items with status `completed` or `failed`.

A failed item is considered finished and stays in the **Done** column, with a
red card, a red error note, and the failure reason. Every task has a
**Details** button. The card action buttons span the full width of the card
and center their labels.

The **Stop work** action is on the top-level Session board, not on
`todo_write` task cards: a Running Session card has it.

If the Session has no `todo_write` tasks, the Session view goes straight to the
detailed Agent work instead.

### Detailed Agent work

The detailed view is the Session's **Agent work**, folded from its log:

- **Thinking…** while a model step is in flight;
- **Running a tool…** while tool calls execute, with the call's name, a short
  argument preview, status, duration, result preview, and error reason;
- **Waiting for your response** while an approval, question, or plan-review
  request is open;
- **Subagents working…** while a subagent keeps working after the parent turn;
- the last turn outcome (completed, failed, stopped) once the Session is idle.

The view also shows the turn and step and a bounded list of recent work items:
a preview of each assistant reasoning and answer step and each tool the Agent
called. A **Subagents** section below lists the subagents of that Session
(from its subagent catalog, including nested ones) with their own state and
work items.

Previews are clipped (reasoning and text to 280 characters, tool arguments to
180, tool results to 160, errors to 300) and a Session keeps its 12 most recent
work items. The full text remains in the Session log. Opening the board asks
the Host for the activity projection once per Workspace, and again when the
Workspace, Session list, or subagent catalog changes, so Sessions whose cached
summary predates this plugin version also get their work shown.

## Stopping a running Session from the board

Every **Running** Session card on the Session board has a **Stop work**
button. The Running column includes a Session whose own Agent is running, a
Session with a live subagent, and a Session waiting for the user's response.
Planned and Completed Sessions are not running and have no Stop action. While
a stop request is in flight its button is disabled. The command is handled by
the Host and never goes to the model.

A click executes the human command `/task-board-stop` in that Session without
a task text. If the Session has a `todo_write` task marked `in_progress`, the
Host selects its last such task and replaces the plan with the tasks up to
and including it. The target is written as `completed` in the Todo payload
only because Todo has no failed status; the stop projection marker turns it
into a `failed` card with the user-stop reason. Every task after the target is
omitted from the plan, so those cards simply disappear instead of becoming
failed cards. DSH can allow parallel in-progress work: any other
`in_progress` task before the target is also cancelled by the same stop and is
shown as failed with the same reason, so no stale `in_progress` card is left
behind. Without an in-progress task the plan is left unchanged and only the
running work is cancelled. An explicit task text
(`/task-board-stop <task text>`) still applies the same plan stop to the named
in-progress task.

After the replacement snapshot, the handler cancels the Session's running turn
with queued input cleared, then recursively cancels every live Agent in its
subagent tree. The cancellation signal is issued synchronously to every one of
them before the command returns: no new model step will start. In-flight tool
or network work is cancelled cooperatively and may finish asynchronously. A
cancelled subagent normally emits a settlement notice that would wake its
parent for another turn; that settlement-only automatic step is rejected at
`agent/pre-step`, before any model step. The guard covers the root and every
intermediate parent in the stopped tree, including an idle descendant whose
settlement is still being prepared. DSH may still open an empty blocked turn
boundary; no model or tool step runs. The guard is cleared for a Session as
soon as that Session admits any non-settlement input (a genuine user message,
goal continuation, and so on), so later legitimate settlements are not
suppressed.

The Session itself stays open and is not archived. Already completed tasks and
earlier failed cards keep their state; a failed card shows its error reason on
the card (including the exact user-stop reason above).

The Session log records the ordinary `command/run`, replacement `todo/write`,
and `command/done` events, plus the existing `turn/end` events produced by
cancellation. The board updates from those events and shows a confirmation
notice. A later `todo_write` from a new Session turn still replaces the plan and
clears previous failures.

## Where the data comes from

The plugin's Host half registers two summary-visible Session projections.
The `taskBoard` projection folds the plan:

- `todo/write` replaces the stored list with the three Todo statuses;
- a `turn/end` with reason `error` moves each `in_progress` task to `failed`
  and records the error message (bounded to 500 characters);
- a `command/run` for `task-board-stop` temporarily remembers the in-progress
  target — its task text, or the last in-progress task when the command has
  no text — so its replacement `todo/write` can restore the user-stop failure
  and its stored reason; the board shows that known reason in the active
  language;
- other events leave the projection unchanged.

Outside that immediate stop replacement, a later `todo/write` replaces the
list and clears earlier failures.

The second projection, `taskBoardActivity`, is the live Agent work view. It
folds the same committed Session log, with no new event type:

- `turn/start` and `step/start` switch the phase to `thinking` and record the
  turn and step;
- `assistant/message` records bounded `thought` previews from reasoning blocks
  and `answer` previews from text blocks;
- `tool/call` adds a running tool item and `tool/result` closes it with its
  status, duration, result preview, and error reason;
- `turn/end` records the last outcome and stops any still-running tool item.

Its state is JSON only, stays bounded to 12 items and clipped previews per
Session, and holds no reference to live objects. The Client reads the existing
Session status table for the `waiting` state and the Session summary's
`running` flag. A Session is **Running** when its Agent, a live subagent, or a
pending interaction is active; a non-running Session with a `todo_write` task
still `pending` or `in_progress` is **Planned**; any other Session with
recorded work is **Completed**. The cards take current tasks from the
`taskBoard` projection's `in_progress` items and the Planned card lists its
unfinished items. The top-level three columns also skip rows whose origin is
`side` or `subagent`, matching DSH's Workspace browser; the detailed subagent
section uses the summary `subagentCatalog` and the same `taskBoardActivity`
projection of the catalog's subagent Sessions.

The browser reads those per-Session summaries for the non-archived Sessions in
the Workspace. Opening the board requests the activity projection once for the
active Workspace — including the subagent Sessions under its Sessions — and
again when the Workspace, Session list, or subagent catalog changes. That
fills in Sessions whose cached summary predates this version. The stop action
calls the composition's existing `commands.execute` Remote method; the plugin
adds no model tool, Session event type, background job, polling loop, or new
HTTP endpoint, and makes no external network requests. It uses DSH's existing
local Remote connection for Session refresh and command execution. The only
timer is a one-second UI clock while active work is on screen.

## Active Workspace

The board follows the Workspace of the Session currently open in the main
view, remembers the last active Workspace when you open the board, and keeps
that choice in local browser storage. When the board itself is open, the
**Active Workspace** selector on the board changes which Workspace is shown.
Opening a Session in another Workspace makes that Workspace active again.
Archived Sessions are excluded from the board.

Adding a Workspace and creating a Session remain the host's normal sidebar
controls. Archived Sessions can be restored with the host's normal unarchive
flow; they appear on the board again while active.

## Requirements and installation

Requirements:

- DeepSeek Harness `^0.3.0-rc.5` (tested with `0.3.0-rc.5`);
- Node.js `^24.22.3 || >=26.13.1` for development and tests (the running DSH
  Desktop app supplies its own compatible runtime).

Install the bundle from GitHub in DSH:

1. Open **Plugins → Add plugin**.
2. Enter `github:jjtsksn/dsh-task-board` for the latest `main`, or pin a
   release tag, for example `github:jjtsksn/dsh-task-board#v2.0.0`.
3. Enable **Task board** in DSH, then select **Task board** in the left
   sidebar.

DSH accepts this Git specification directly. To develop locally, add the
absolute directory of this checkout through the same **Add plugin** flow
instead; do not use a relative path.

## Usage

1. Enable the **Task board** (`dsh-task-board`) bundle in DSH.
2. Select **Task board** in the left sidebar.
3. Start agent work or plan work in a Session of the chosen Workspace. The
   board shows the Session under **Planned** while its `todo_write` plan is
   unfinished and it is not running, under **Running** while the Agent, a
   subagent, or a pending response is active, and under **Completed** once
   recorded work has finished.
4. Select the Session title to open the Session itself in DSH. Or select
   **Details** on the Session card to open its Session view: if it has a
   `todo_write` plan, its session task board opens; select a task's
   **Details** to see what the Agent and its subagents are doing. If it has no
   tasks, the detailed work opens immediately.
5. Use **Back** to move up, the Workspace selector to switch Workspaces,
   **Refresh** to re-read host state, or **Stop work** on a Running Session
   card to stop its Agent turn, subagent tree, and message queue.

A Running Session card shows a warning beside the stop button: stopping
cancels the Agent and its subagents, clears the Session's message queue, and,
when a task is in progress, removes later tasks from the plan.

To produce a red failed card for manual testing, start a task (`in_progress`),
then make that Session's turn end with an error. The task moves to the
**Done** column. A successful or cancelled turn does not mark tasks as
failed.

## Privacy and security

The board is local-first. It reads Session metadata and events through DSH's
existing Host and Client APIs, makes no external network requests, spawns no
processes, and sends no telemetry. The data it displays includes Session
titles, full Session IDs, Agent preset names, task text, error messages, and
bounded activity previews (assistant reasoning and answer excerpts, tool names,
argument previews, and tool result previews); treat board screenshots and
session logs as potentially sensitive.

The only mutation is the explicit **Stop work** action described above: it
appends a replacement `todo/write` to that Session and cancels its Agent tree.
The plugin relies on DSH's existing authentication and command
permissions for access to local sessions. See [SECURITY.md](SECURITY.md) for
the threat model and the private reporting process.

## Limitations

- A Session with neither a `todo_write` plan nor recorded Agent activity is not
  listed. The **Planned** column means an unfinished `todo_write` plan; it does
  not include DSH's scheduled automation tasks.
- Task columns show only tasks created with DSH's `todo_write` tool. Agent
  Teams shared tasks, Timeline trees, and scheduled automation tasks are not
  shown as tasks.
- Opening a task shows the Session's detailed Agent work (and its subagents'
  work), not a per-task timeline. DSH does not record which task a model step
  belongs to, so the detail covers the Session's recent work.
- Subagents are taken from the Session's `subagentCatalog` (including nested
  ones) and use their own `taskBoardActivity` values. Background jobs, Agent
  Teams activity, and subagents missing from the catalog are not shown.
  Approval, question, and plan-review requests appear only as the Waiting
  state; the card does not answer them.
- Activity is a bounded preview, not the full transcript: at most 12 work
  items per Session and 280 characters per reasoning or text preview (180 for
  tool arguments, 160 for a tool result, 300 for an error). The full text
  stays in the Session log and the Session's Chat view.
- A Session whose cached summary predates this plugin version has no activity
  value until the board's automatic refresh for its Workspace (or **Refresh**)
  reads it.
- The status belongs to the Session's latest plan snapshot. A Session that
  never calls `todo_write` contributes no tasks, but its Agent work is still
  shown.
- Per-task progress is indeterminate because Todo items have no numeric
  progress field.
- Tasks from archived Sessions are hidden.
- **Stop work** is offered only on Running Session cards. A stale
  `in_progress` task whose Session is idle has no Stop button; calling the
  command for a Session without an active turn returns an error.
- Stopping cancels the root Agent and its live subagent descendants; it does
  not archive the Session. A later user message can resume work and a later
  `todo_write` can replace the plan.
- The Agent field is the Session's Agent **preset** recorded by DSH, not a
  per-task assignee. A plan still belongs to one Session.
- DSH 0.3 passes Host command descriptors to the Client as plain strings with
  no locale field. The `/task-board-stop` command's own discovery description
  and input hint therefore remain Russian. The board surface, its sidebar
  name, Plugin Manager metadata, and the command outcomes shown on the board
  are localized.

## Localization

The board interface follows the DeepSeek Harness language setting and is
available in all eight locales shipped with DSH 0.3: English (`en`), Simplified
Chinese (`zh`), Japanese (`ja`), Spanish (`es`), French (`fr`), German (`de`),
Russian (`ru`), and Brazilian Portuguese (`pt`). This includes the board copy,
column and status labels, buttons, tooltips, accessibility text, the sidebar
panel name, and the Plugin Manager metadata (`locale/*.json`). Changing the
language in DSH updates the exposed board and its sidebar entry immediately.
A locale added by a language-pack plugin without a `taskBoard` dictionary falls
back to English.

## Development

No dependencies or build step are required. With a compatible Node.js:

```sh
npm test
npm run check
```

`npm test` uses the built-in Node test runner and covers the event fold,
failure transition, replacement semantics, stop planning, Agent-tree
cancellation, the live activity fold (thinking, tools, outcomes, bounds),
the Client registration, projection-schema validation, the three-column
Session board → Session task board → task detail navigation, subagent activity,
the hook-driven automatic projection refresh, and the eight-locale
dictionary/metadata and rendered-copy checks without loading DSH.
To exercise the plugin in DSH, install the absolute checkout path through
**Plugins → Add plugin** as described above.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution workflow and
[CHANGELOG.md](CHANGELOG.md) for release history.

## License

[MIT](LICENSE) © Sergey Tarakanov
