# CueBard — Agent Instructions

## Repository

**Fork chain:** `tdoukinitsas/liveplay` (LivePlay) → forked as `enhanced-liveplay`, renamed to `cuebard` → `Stevesibilia/cuebard` (the original CueBard) → **`vehvis/cuebard` (this repo, a direct fork)**.

|                            |                                                                                                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Remote (origin)**        | `git@github.com:vehvis/cuebard.git` → GitHub: `vehvis/cuebard` — the only configured remote. All pushes and PRs go here.                          |
| **Upstream (not configured)** | `git@github.com:Stevesibilia/cuebard.git` — the original CueBard this repo was forked from. Not added as a remote; add it manually if needed.  |
| **Default working branch** | `dev`                                                                                                                                              |

There is no `fork` remote — `origin` **is** the fork. All `git push` and `git fetch` commands use `origin`.

## Branch & PR workflow

**Always check if a PR is already merged before adding commits to its branch.** If merged, create a new branch from `dev` for the additional changes.

**Creating a branch, committing, and pushing require explicit user confirmation.** Do not perform these actions proactively — propose the action and wait for the user to approve before running it.

**Exception for implementer sessions:** an implementer may commit and push to the branch named in an architect's brief, when that branch already holds the architect's plan. Opening pull requests, merging, tagging and releasing stay with the architect, under the rules above.

**"Update the PR"** means: commit the current changes on the PR's branch and push to `origin`. The push updates the existing PR automatically.

**Local and remote branch names must match.** Always push with `git push origin <branch-name>` where `<branch-name>` is identical to the local branch — never rename on push (no `local:remote` refspec). This keeps `git status`, PR URLs, and `gh pr` lookups predictable.

For every change:

1. **Branch from `dev`** on `origin` — never work directly on `dev`
   ```bash
   git fetch origin
   git checkout -b <branch-name> origin/dev
   ```
2. **Commit** changes on the new branch
3. **Push to origin**
   ```bash
   git push origin <branch-name>
   ```
4. **Open a PR** against `dev` on `vehvis/cuebard`
   ```bash
   gh pr create --repo vehvis/cuebard --base dev --head <branch-name>
   ```

Typical branch naming: `feat/<name>`, `fix/<name>`, `release/v<version>`, `chore/<name>`.

**`main` holds what is released.** Only `dev` (a release) and hotfix branches (see Release workflow) are merged into `main`; every other change goes through `dev`. `main` and `dev` are protected: the CI check (`CI / test`) must pass before a pull request merges, force pushes and deletion are blocked. CI runs on pull requests into both branches.

## Release workflow

Releases are **fully automated** via `.github/workflows/build-release.yml`, and are published **only from `main`**.

The workflow triggers on any push to `main` that modifies `package.json`. It:

1. Detects the version bump
2. Builds on Windows, Linux, and macOS in parallel
3. Creates and publishes the GitHub release with all binaries attached

A manual run (`workflow_dispatch`) publishes only when started on `main`; on any other ref it is a dry run (builds everything, publishes nothing). A version bump merged into `dev` publishes nothing.

> **Note:** The `publish` config in `package.json` (`build.publish`) still points to `Stevesibilia/cuebard`. If releases should publish to `vehvis/cuebard` instead, update `owner` and `repo` there before cutting a release.

To cut a release:

1. Create a `release/v<X.Y.Z>` branch from `dev`
2. Bump `"version"` in `package.json`
3. Commit, push to `origin`, open a PR against `dev`, merge it
4. Open a PR from `dev` into `main` titled `Release v<X.Y.Z>`
   ```bash
   gh pr create --repo vehvis/cuebard --base main --head dev --title "Release v<X.Y.Z>"
   ```
5. Merge it with a **merge commit** — CI handles the rest

To ship a hotfix without the unreleased work on `dev`:

1. Branch `fix/<name>` from `main`
2. Fix, and bump the patch version in `package.json` in the same PR
3. Open a PR against `main` and merge it — this publishes the release
4. Open a PR from `main` into `dev` so `dev` keeps the fix

Do **not** create GitHub releases manually.
