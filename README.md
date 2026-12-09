# UCAR/NCAR Software Survey

This project is a static site. It shows the languages, frameworks, packages, and
tools that UCAR and NCAR projects use on GitHub. Each collection run saves a
dated snapshot in a SQLite database, so the site can show change over time.

## How it works

1. `collect/collect.py` reads the GitHub REST API. It adds one snapshot to
   `data/survey.db`.
2. `collect/export.py` reads the database. It writes static JSON to
   `public/data/`.
3. Vite builds the React site into `dist/`. The site reads only the JSON files.
   It does not call GitHub at run time.

The collectors use only the Python standard library (Python 3.10 or later).

## Add a snapshot

The collector needs a GitHub token. It uses `GITHUB_TOKEN` or `GH_TOKEN`. If
neither is set, it runs `gh auth token`.

```sh
npm run snapshot          # collect + export
```

You can also run the steps one at a time:

```sh
python3 collect/collect.py                  # full run (about 3,000 requests)
python3 collect/collect.py --orgs UXARRAY   # one org, for a quick test
python3 collect/collect.py --limit 20       # detail only 20 repos
python3 collect/collect.py --all-details    # also detail inactive repos
python3 collect/export.py
```

A full run takes a few minutes. The authenticated REST limit is 5,000 requests
each hour. The collector waits when the limit is low. It reads manifest files
from `raw.githubusercontent.com`, which does not use the REST quota.

A run that stops before the end gets the status `failed`. The export uses only
snapshots with the status `complete`.

## Develop and build

```sh
npm install
npm run dev       # local server
npm run build     # static site in dist/
npm run preview   # serve dist/
```

The build uses `base: "./"`. You can put `dist/` on any static host or in a
sub-path, for example GitHub Pages.

## Configuration

Edit `collect/config.json`:

| Key | Meaning |
|---|---|
| `orgs` | The GitHub orgs to survey. `group` sets the group name on the site. |
| `extra_repos` | Single repos that are in an org outside the list. |
| `active_window_days` | A repo is active when it is not a fork, not archived, and pushed in this window. |
| `language_share_threshold` | A repo counts for a language when the language is at least this share of its code. |
| `manifests` | The root files that the collector reads for direct dependencies. |
| `workers` | The number of parallel requests. |

## What the data contains

The database schema is in `collect/schema.sql`.

| Table | Contents |
|---|---|
| `snapshots` | One row for each run, with the config that the run used. |
| `orgs`, `org_snapshots` | Org facts and the public repo count in each run. |
| `repos`, `repo_snapshots` | Repo facts, plus stars, forks, push date, and the active flag in each run. |
| `repo_languages` | GitHub Linguist bytes for each language. |
| `repo_root_files` | The names at the repo root. The export uses them to find tools. |
| `repo_dependencies` | Direct dependencies from root manifests (`direct = 1`) and the GitHub SBOM (`direct = 0`). |

The collector gets languages, root files, and dependencies only for active
repos, unless you use `--all-details`.

## Limits

- The collector reads manifests at the repo root only. It does not see a
  `package.json` or a `CMakeLists.txt` in a subfolder. The SBOM can show some
  of those packages.
- Tool detection uses root file names. For example, a `Dockerfile` in
  `docker/` does not count.
- The SBOM contains transitive packages. The site shows them apart from the
  direct dependencies.
- The survey includes public GitHub repos only.

## Automatic snapshots (GitHub Actions)

`.github/workflows/survey.yml` has two jobs:

1. `collect` runs at 06:00 UTC on the first day of each month. You can also
   start it from the Actions tab. It adds a snapshot and commits
   `data/survey.db` to `main`.
2. `deploy` exports the JSON, builds the site, and publishes it to GitHub
   Pages. It runs after `collect` and after each push to `main`.

Set up the repository one time:

1. In **Settings > Pages**, set **Source** to **GitHub Actions**.
2. Optional: add a secret named `SURVEY_TOKEN`. Use a fine-grained personal
   access token with public repository read access only. Without it, the run
   uses `GITHUB_TOKEN`, which allows 1,000 requests each hour, and a full run
   takes about 2.5 hours. With it, a run takes a few minutes.

The `public/data/` folder is not in git. Run `npm run export` to make it
on your computer.

## Track history

Keep `data/survey.db` in version control, or keep a copy in a safe place. The
database holds the history. You can make the JSON again from it at any time.
