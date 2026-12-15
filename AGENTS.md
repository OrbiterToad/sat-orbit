# Working on sat-orbit

Guidance for coding agents (and humans) working in this repository. It describes how the maintainer likes work to run. Follow it unless the maintainer asks for something different in the moment.

## One branch and one PR per piece of work

- Every roadmap item, bug or feature gets its own branch and its own pull request. Don't bundle unrelated changes.
- Keep each PR focused. Several pieces of work often run in parallel, so check what else is open and say in the PR description where your change overlaps with other in-flight work.
- Keep edits to shared files (for example `frontend/src/App.tsx`) as small as possible, and put new logic in its own component or module so parallel PRs don't clash.

## Merging

- When the work is complete and the required checks pass, explicitly recommend merging the PR in your final update. If the PR still needs work or verification, say what remains.
- When the maintainer says "merge", merge the PR yourself with a **squash merge into `master`**. No need to ask again.

## Roadmap and issues

- [`docs/roadmap.md`](docs/roadmap.md) is the source of truth for planned work.
- Tick the roadmap item in the same PR that finishes it (and update the "Updated:" date).
- Close any matching GitHub issue when that work lands, so issues and the roadmap always agree.

## Bugs

1. Reproduce the bug on the live site first: <https://orbitertoad.github.io/sat-orbit/>.
2. Explain the root cause in plain words before or alongside the fix.
3. Fix it, and add a regression test for the backend (`backend/tests/`) where one fits.

## Checking changes

- Automated tests for new features are deferred for now at the maintainer's request. Don't spend time adding them unless asked.
- Do check every change by hand in a browser, on desktop and in a mobile viewport, and report what you checked.

## Steps that need the maintainer

Some steps can only be done by the maintainer, such as running a GitHub Actions workflow (for example [`lagrange-registry`](.github/workflows/lagrange-registry.yml) under the repo's Actions tab) or redeploying the backend on Render. When a change needs one, say exactly what to run, why it is needed, and give a direct link.

## Reporting back

Keep reports short: the outcome first, then anything needed from the maintainer. Skip the play-by-play.
