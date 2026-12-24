# Changelog

All notable changes to this project are documented in this file. The project
follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
