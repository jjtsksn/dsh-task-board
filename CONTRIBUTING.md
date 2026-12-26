# Contributing

Thanks for helping improve `dsh-task-board`.

## Development

The plugin has no runtime or development dependencies and no build step.
Install Node.js `^24.22.3 || >=26.13.1`, clone the repository, and run:

```sh
npm test
npm run check
```

`npm test` runs the built-in Node test runner. `npm run check` also checks the
Host and Client files for JavaScript syntax errors. To try a change in DSH,
add the checkout's absolute path with **Plugins → Add plugin**, then exercise
the board and, for Client changes, reload as needed.

## Pull requests

Keep a pull request focused and include tests for behaviour changes. Prefer
the built-in modules and existing style: ES modules on the Host, a
self-contained `window.__ModuleLoader__` module on the Client, two-space
indentation, and single quotes.

Security-sensitive changes need extra care. Do not introduce network access,
dependency install scripts, dynamic code execution, raw HTML injection,
filesystem or process access, or new Session mutations without explaining why
they are required and updating `SECURITY.md`. Keep the API and event names in
sync with the DSH version declared in `package.json`.

Do not paste secrets or real Session data into issues or test fixtures.

## Releases

1. Update the version in `package.json` and add an entry to `CHANGELOG.md`.
2. Run `npm run check` and `npm pack --dry-run`; inspect the file list.
3. Commit the release and create an annotated tag, for example
   `git tag -a v1.1.0 -m "dsh-task-board v1.1.0"`.
4. Push `main` and the tag. Create a GitHub Release from the tag using the
   changelog entry as its notes. The tag is the version users pin in the DSH
   install specification.

The package is currently distributed from GitHub. Do not publish it to npm as
part of a GitHub-only release.
