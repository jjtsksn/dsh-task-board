# Changelog

All notable changes to this project are documented in this file. The project
follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-26

### Added

- A three-column **Session board** as the first screen: **Planned** Sessions
  have an unfinished `todo_write` plan and are not running, **Running** Sessions
  have a live Agent, subagent, or pending response, and **Completed** Sessions
  already ran and finished their work. Running wins over Planned, and Planned
  wins over the last outcome for a non-running Session. Planned cards list the
  unfinished tasks, Running cards list `in_progress` tasks or say that no task
  is in progress, and Completed cards show the last outcome and any error
  reason. Blank Sessions, side conversations, and subagent child Sessions are
  not top-level cards.
- Summary-visible `taskBoardActivity` Session projection folding
  `turn/start`, `step/start`, `assistant/message`, `tool/call`, `tool/result`,
  and `turn/end` into the current phase, turn and step, bounded reasoning and
  answer previews, tool items with argument preview, status, duration, result
  and error, and the last outcome.
- A detailed Agent work view with live state and elapsed time: **Thinking…**,
  **Running a tool…**, **Waiting for your response**, **Subagents working…**,
  and the last turn outcome. Its work items show thoughts, answers, tool
  arguments/results, duration, and errors in bounded previews.
- A **Subagents** section listing the Session's `subagentCatalog` entries
  (including nested ones) with their own state and work items.
- One automatic activity projection pull per active Workspace (including its
  subagent Sessions) when the board opens or reloads, so Sessions whose cached
  summary predates this version also show their work without a manual Refresh.
  A failed automatic pull shows the existing refresh notice; **Refresh**
  retries it.

### Changed

- Selecting a Session title now opens that Session itself in DSH. A new
  **Details** button on every Session card opens the Session view: its
  three-column `todo_write` task board when it has tasks, otherwise the detailed
  Agent work. A task's **Details** action opens the detailed Agent work for the
  Session, and **Back** returns to the previous level.
- The **Stop work** action moved from the `todo_write` task cards to the
  top-level Session board. Every Running Session card has it, including a
  Session without a `todo_write` plan; task cards no longer show a Stop button.
  The command without a task text stops the Session's current Agent tree and
  queue; when an `in_progress` task exists the Host also marks the last such
  task (and any earlier in-progress tasks) as stopped and drops later tasks. An
  explicit task text still applies the same plan stop to the named in-progress
  task.
- Session card action buttons (**Details**, **Stop work**) span the full width
  of the card and center their labels; task Details buttons match.
- Updated the subtitle, hints, counts, empty state, Plugin Manager
  descriptions, and new interface copy in all eight shipped locales to describe
  the Session columns and Agent work.

### Tests

- Host activity fold: phases, thoughts and answers, tool start/result/error,
  parallel tools, outcomes, bounds, validate/reject, and registration.
- Host coverage: a stop command without a task text selects the last
  in-progress task, stops a running Session without a `todo_write` task, and
  still refuses an idle Session without side effects.
- Client activity selectors and classification tests for the three Session
  columns, including a pending plan with a completed last turn, pending plans
  after failed or stopped turns, failures, archived Sessions, side/subagent
  origin filtering, and empty Sessions.
- Rendered tests for the Session board, the Session → task board → task detail
  → Back flow, the Session title opening DSH's Session, **Details** on Sessions
  with and without a plan, the Stop action on Running Session cards and its
  absence from task cards, full-width centered actions, and localized copy
  including every new label in all eight locales.
- Hook-runtime tests for the automatic projection pull (once per Workspace, no
  loop, retry state, ready-list gating, archived exclusion, subagent ids).

## [1.1.0] - 2026-12-26

### Added

- Translations of the complete board interface and its sidebar name for all
  eight locales shipped by DeepSeek Harness: English, 中文, 日本語, Español,
  Français, Deutsch, Русский, and Português (Brazil).
- Immediate board and sidebar copy updates when the DSH language setting
  changes, with no page reload.
- Plugin Manager metadata for all eight locales.
- Localized display of the stored user-stop reason and the other Host-generated
  stop replies that can appear on the board; stored Session values are
  unchanged.

### Tests

- Locale dictionary and metadata coverage: identical keys and placeholders,
  non-empty copy, invisible-character checks, and all eight metadata files.
- Locale-driven rendered-copy checks, live sidebar-label switching, and special
  Host-reason localization.

## [1.0.0] - 2026-12-24

### Added

- Three-column task board for `todo_write` plans in the active Workspace.
- Session title links, full Session IDs, Agent preset names, error reasons,
  Workspace progress, per-Session plan percentages, live running-task
  indicators, and elapsed time.
- Active Workspace switching, manual refresh, and handling of archived
  Sessions.
- Stopping an in-progress task from its card. This replaces the plan, marks the
  target and other active tasks as user-stopped failures, removes later tasks,
  and cancels the Agent and its live subagent tree.
- Russian and English Plugin Manager metadata and a self-contained icon.
- Public repository documentation, MIT license, CI workflow, issue forms, and
  release guidance.
