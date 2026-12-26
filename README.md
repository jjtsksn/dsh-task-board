# Task board for DeepSeek Harness

[![CI](https://github.com/jjtsksn/dsh-task-board/actions/workflows/ci.yml/badge.svg)](https://github.com/jjtsksn/dsh-task-board/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

A DeepSeek Harness bundle that adds a **Task board** entry to the Web sidebar
and a central panel showing the `todo_write` plans of the active Workspace.
See waiting, running, completed, and failed tasks in one place, open the owning
Session, and stop a running task and its subagent tree without leaving the
board.

![Task board with waiting, running and failed tasks](docs/preview.webp)

*Illustrative run with demo tasks. Local path and Session identifiers are
redacted in the image.*

## What it shows

The board has exactly three columns:

- **Waiting** — `todo_write` items with status `pending`;
- **In progress** — items with status `in_progress`;
- **Done** — items with status `completed` or `failed`.

A failed item is considered finished and stays in the **Done** column,
with a red card, a red error note, and the failure reason. It is included in
the finished count and overall Workspace percentage, not in the running count.
Status colours follow the cards and their controls in both themes: pending is
light orange, in-progress is sky blue, and completed is green; failed remains
red and keeps the red treatment above all other status colours.

The header shows overall progress (finished / all tasks), counts for each
column, and the number of Sessions whose plans contribute to the board. Every
running card shows a live, animated, indeterminate progress bar and elapsed
time since its last plan update, alongside the completed percentage of that
Session's plan. DSH Todo items do not report a numeric per-task percentage, so
the task's own bar is intentionally indeterminate instead of inventing
precision.

Each card also identifies the plan it came from: the Session title is a link
that opens that Session, the full Session ID is shown beneath it, and the
Agent field shows the Session's Agent preset (for example,
“Creator mode (cordis)” in English). The title is the Session's display title;
the ID is the durable Session identity. If a Session has no recorded preset,
the field says “not specified”.

## Stopping a running task from the board

Only a card whose task is `in_progress` has a **Stop task** button.
The Session counts as running while its own Agent is running **or** any
descendant in its live subagent tree is still working, which keeps a task
stoppable when the parent turn has already ended and a background subagent is
still running. Otherwise the button is disabled; calling the command for a
pending, completed, failed, missing, or genuinely idle task returns a readable
error and changes nothing. A running click executes the human command
`/task-board-stop <task text>` in the Session that owns the task. The command
is handled by the Host and never goes to the model.

The handler replaces the Session's plan with the tasks up to and including the
target, then cancels the Agent turn. The target is written as `completed` in
the Todo payload only because Todo has no failed status; the stop projection
marker turns it into a `failed` card with the user-stop reason. Every task
after the target is omitted from the plan, so those cards simply disappear
instead of becoming failed cards. DSH can allow parallel in-progress work: any
other `in_progress` task before the
target is also cancelled by the same stop and is shown as failed with the same
reason, so no stale `in_progress` card is left behind.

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

The plugin's Host half registers the summary-visible `taskBoard` Session
projection. It folds existing Session events only:

- `todo/write` replaces the stored list with the three Todo statuses;
- a `turn/end` with reason `error` moves each `in_progress` task to `failed`
  and records the error message (bounded to 500 characters);
- a `command/run` for `task-board-stop` temporarily remembers the in-progress
  target, so its replacement `todo/write` can restore the user-stop failure
  and its stored reason; the board shows that known reason in the active
  language;
- other events leave the projection unchanged.

Outside that immediate stop replacement, a later `todo/write` replaces the
list and clears earlier failures.

The browser reads those per-Session summaries for all non-archived Sessions in
the Workspace. The stop action calls the composition's existing
`commands.execute` Remote method; the plugin adds no model tool, Session event
type, background job, polling loop, or new HTTP endpoint, and makes no external
network requests. It uses DSH's existing local Remote connection for Session
refresh and command execution. The only timer is a one-second UI clock while a
running task is on screen.

## Active Workspace

The board follows the Workspace of the Session currently open in the main
view, remembers the last active Workspace when you open the board, and keeps
that choice in local browser storage. When the board itself is open, the
**Active Workspace** selector on the board changes which Workspace is shown.
Opening a Session in another Workspace makes that Workspace active again.
Archived Sessions are excluded from the board.

Adding a Workspace and creating a Session remain the host's normal sidebar
controls. Archived Sessions can be restored with the host's normal unarchive
flow, after which their tasks appear on the board again.

## Requirements and installation

Requirements:

- DeepSeek Harness `^0.3.0-rc.5` (tested with `0.3.0-rc.5`);
- Node.js `^24.22.3 || >=26.13.1` for development and tests (the running DSH
  Desktop app supplies its own compatible runtime).

Install the bundle from GitHub in DSH:

1. Open **Plugins → Add plugin**.
2. Enter `github:jjtsksn/dsh-task-board` for the latest `main`, or pin a
   release tag, for example `github:jjtsksn/dsh-task-board#v1.1.0`.
3. Enable **Task board** in DSH, then select **Task board** in the left
   sidebar.

DSH accepts this Git specification directly. To develop locally, add the
absolute directory of this checkout through the same **Add plugin** flow
instead; do not use a relative path.

## Usage

1. Enable the **Task board** (`dsh-task-board`) bundle in DSH.
2. Select **Task board** in the left sidebar.
3. Ask an agent in a Session of the chosen Workspace to plan its work; the
   agent's `todo_write` calls populate the board automatically.
4. Use the Workspace selector on the board to switch Workspaces, **Refresh**
   to re-read host state, a card's **Session** title link to open its Session,
   or **Stop task** on the running task to stop that task, the Session's
   Agent turn, and its subagent tree.

An active card shows a warning beside the stop button: stopping cancels the
Agent and its subagents, clears the Session's message queue, and removes all
later tasks from the plan.

To produce a red failed card for manual testing, start a task (`in_progress`),
then make that Session's turn end with an error. The task moves to the
**Done** column. A successful or cancelled turn does not mark tasks as
failed.

## Privacy and security

The board is local-first. It reads Session metadata and events through DSH's
existing Host and Client APIs, makes no external network requests, spawns no
processes, and sends no telemetry. The data it displays includes Session
titles, full Session IDs, Agent preset names, task text, and error messages;
treat board screenshots and session logs as potentially sensitive.

The only mutation is the explicit **Stop task** action described above: it
appends a replacement `todo/write` to that Session and cancels its Agent tree.
The plugin relies on DSH's existing authentication and command
permissions for access to local sessions. See [SECURITY.md](SECURITY.md) for
the threat model and the private reporting process.

## Limitations

- Only tasks created with DSH's `todo_write` tool appear. Agent Teams shared
  tasks, Timeline trees, scheduled automation tasks, and arbitrary Session
  activity are not shown.
- The status belongs to the Session's latest plan snapshot. A Session that
  never calls `todo_write` contributes no tasks.
- Per-task progress is indeterminate because Todo items have no numeric
  progress field; Workspace and Session-plan percentages are measured from
  task counts.
- Tasks from archived Sessions are hidden.
- Only a task in the `in_progress` column while its Session is running can be
  stopped. A stale `in_progress` task whose Session is idle has a disabled
  button and the command returns an error.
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
cancellation, the Client registration, projection-schema validation, and the
eight-locale dictionary/metadata and rendered-copy checks without loading DSH.
To exercise the plugin in DSH, install the absolute checkout path through
**Plugins → Add plugin** as described above.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution workflow and
[CHANGELOG.md](CHANGELOG.md) for release history.

## License

[MIT](LICENSE) © Sergey Tarakanov
