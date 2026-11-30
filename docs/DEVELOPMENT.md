# Development process

A small, old-school SDLC: nothing lands on `master` without a branch and a pull request,
and every deploy is a tagged version with changelog notes.

## Branches

| Branch | Purpose |
|---|---|
| `master` | Always releasable. Protected: changes arrive only through PRs. |
| `feature/<short-name>` | New functionality, e.g. `feature/barcode-camera`. |
| `fix/<short-name>` | Bug fixes. |
| `chore/<short-name>` | Tooling, dependencies, docs. |
| `release/X.Y.Z` | Version bump + changelog for a release (made by `scripts/release.sh`). |

## Day-to-day flow

```bash
git checkout master && git pull
git checkout -b feature/my-change
# ... work, commit in small steps ...
scripts/test.sh                         # same checks as CI
git push -u origin feature/my-change    # open a PR into master
```

Every PR:
1. Fills in the PR template (what, why, how it was tested, screenshots for UI).
2. Adds a line under `## [Unreleased]` in `CHANGELOG.md` for anything user-visible.
3. Passes CI (API tests, web build, Docker build).
4. Is merged with **squash merge**, then the branch is deleted.

### Commit messages

[Conventional Commits](https://www.conventionalcommits.org/) keep history readable:
`feat: leftovers from the pot`, `fix: comma decimals in gram input`, `chore: bump vite`.

### Database changes

Schema lives in `server/src/db.js` as an ordered list of migrations. Never edit a migration that has
been released; append a new one. Migrations run automatically on start-up.

## Releases (SemVer)

- **MAJOR**: data or behaviour changes that need manual steps.
- **MINOR**: new features.
- **PATCH**: fixes only.

```bash
scripts/release.sh prepare 0.2.0   # makes release/0.2.0 with version bump + changelog, pushes it
# open PR release/0.2.0 -> master, merge it
scripts/release.sh tag 0.2.0       # tags v0.2.0 on master
scripts/deploy.sh v0.2.0           # on the server: backup, build, restart, health check
```

Rolling back is `scripts/deploy.sh v0.1.0` (the database is backed up before every deploy).

## Recommended GitHub settings

Settings → Branches → add a rule for `master`: require a pull request, require the `ci` check to pass.

## WSL notes

- Keep the repo inside the Linux filesystem (`~/code/talerz`), not under `/mnt/c`: installs and file watching are much faster.
- Node: `curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/master/install.sh | bash`, then `nvm install 22`.
- Testing on a phone over Wi-Fi: WSL2 sits behind NAT. Either enable mirrored networking
  (`%UserProfile%\.wslconfig` → `[wsl2]` `networkingMode=mirrored`, then `wsl --shutdown`), or forward the port from
  an admin PowerShell: `netsh interface portproxy add v4tov4 listenport=5173 connectport=5173 connectaddress=$(wsl hostname -I)`.
