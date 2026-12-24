# Security policy

## Supported versions

Security fixes are provided for the latest published `1.x` release.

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

- **Host** (`index.js`) registers the `taskBoard` Session projection and the
  human `/task-board-stop` command through DSH's extension points.
- **Client** (`client.js`) registers a sidebar entry and a main panel through
  DSH's Client extension points.

The Host folds existing Session events for the projection: `todo/write`,
`command/run`, and failed `turn/end` events. The projection contains task text,
status, task timestamps, and a bounded error string of at most 500 characters.
It is **summary-visible**: every Session summary that DSH provides to a client
for a listed Session includes this `taskBoard` value, not just the board panel.
DSH supplies the Session title, full Session ID, and Agent preset through its
normal APIs. The browser requests those summaries for non-archived Sessions in
the active Workspace and stores only the selected Workspace ID under the
`dsh-task-board.active-workspace` localStorage key.

The plugin has no dependencies, install scripts, telemetry, or external network
requests. It does not use `fetch`, WebSocket, dynamic code evaluation, raw HTML
injection, filesystem APIs, or child processes. It relies on DSH for
authentication, authorization, Session persistence, and transport.

The only Session mutation is an explicit user action: **Остановить задачу** for
an `in_progress` task in a running Session, or the same `/task-board-stop`
command typed by the user. Through DSH's `commands.execute` Remote method it
appends a replacement `todo/write`, clears the message queue, then cancels the
owning Agent and its live subagent descendants. It does not archive the
Session. Anyone who can execute commands in a Session already controls that
Session's plan; this action additionally cancels its Agent tree. Operators
should treat the DSH profile and its installed plugins as trusted code.

## Scope

In scope are defects in this repository that let an unprivileged party bypass
DSH's access controls, cause unintended code execution or data disclosure, or
mutate a Session without the authorization DSH requires. Report issues in DSH
itself to the DeepSeek Harness project rather than here. Attacks that begin
with full control of the same operating-system account or an already-modified
DSH profile are outside this policy.
