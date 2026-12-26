# Security policy

## Supported versions

Security fixes are provided for the latest published release (`2.x`).

## Reporting a vulnerability

Please do not report a vulnerability in a public issue. Use GitHub's private
vulnerability reporting at
https://github.com/jjtsksn/dsh-task-board/security/advisories/new.

Include the affected version or commit, the preconditions, the impact, and a
minimal reproduction. Redact tokens, local paths, real Session titles, task
text, Session IDs, and other private data. A synthetic test Session is ideal.
If private reporting is not available, open a minimal issue asking for a
private reporting channel without including exploit details.

The maintainer will acknowledge the report and discuss disclosure timing with
the reporter before a public write-up.

## Security model and data flow

`dsh-task-board` is a DeepSeek Harness bundle with two halves:

- **Host** (`index.js`) registers the `taskBoard` and `taskBoardActivity`
  Session projections and the human `/task-board-stop` command through DSH's
  extension points.
- **Client** (`client.js`) registers a sidebar entry and a main panel through
  DSH's Client extension points.

The Host folds existing Session events. The `taskBoard` projection reads
`todo/write`, `command/run`, and failed `turn/end`; it contains task text,
status, task timestamps, and a bounded error string of at most 500 characters.
The `taskBoardActivity` projection reads `turn/start`, `step/start`,
`assistant/message`, `tool/call`, `tool/result`, and `turn/end`. It contains
the current phase and turn/step, a bounded preview of assistant reasoning and
text blocks (280 characters each), tool names and argument previews (180),
tool result previews (160), tool error reasons (300), and the last turn
outcome. At most 12 work items are kept per Session.

Both projections are **summary-visible**: every Session summary that DSH
provides to a client for a listed Session includes these values, not just the
board panel. DSH supplies the Session title, full Session ID, and Agent preset
through its normal APIs. The browser requests those summaries for non-archived
Sessions in the active Workspace and stores only the selected Workspace ID
under the `dsh-task-board.active-workspace` localStorage key. Opening the
board also requests the activity projection once for the active Workspace
(and its subagent catalog Sessions) through DSH's existing local `sessions`
API, and again when that set changes. The top-level board shows the
Workspace's Sessions in Planned, Running, and Completed columns. Its cards
include the Session title, Agent preset, state, current or unfinished
`todo_write` task text, and the last outcome and bounded error reason. The
detailed activity and subagent views read the same bounds listed above.

The plugin has no dependencies, install scripts, telemetry, or external network
requests. It does not use `fetch`, WebSocket, dynamic code evaluation, raw HTML
injection, filesystem APIs, or child processes. It relies on DSH for
authentication, authorization, Session persistence, and transport.

The only Session mutation is an explicit user action: **Stop work** on a
Running Session card, or the same `/task-board-stop` command typed by the user.
Through DSH's `commands.execute` Remote method it clears the message queue,
then cancels the owning Agent and its live subagent descendants. When the
Session has an `in_progress` `todo_write` task, it also appends a replacement
`todo/write` that marks the task (and earlier in-progress tasks) stopped and
drops later tasks. It does not archive the Session. Anyone who can execute
commands in a Session already controls that Session's plan; this action
additionally cancels its Agent tree. Operators should treat the DSH profile
and its installed plugins as trusted code.

## Scope

In scope are defects in this repository that let an unprivileged party bypass
DSH's access controls, cause unintended code execution or data disclosure, or
mutate a Session without the authorization DSH requires. Report issues in DSH
itself to the DeepSeek Harness project rather than here. Attacks that begin
with full control of the same operating-system account or an already-modified
DSH profile are outside this policy.
