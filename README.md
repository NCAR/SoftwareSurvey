# UCAR/NCAR Software Survey

This static site shows the languages, packages, and tools that UCAR and NCAR
projects use on GitHub. Each collection run adds a dated snapshot to
`data/survey.db`, so the site can show change over time.

Site: https://ncar.github.io/SoftwareSurvey/

## Add a snapshot

The collector uses `GITHUB_TOKEN`, `GH_TOKEN`, or `gh auth token`.

```sh
npm run snapshot                            # collect + export

python3 collect/collect.py                  # full run
python3 collect/collect.py --orgs UXARRAY   # one org, for a quick test
python3 collect/collect.py --limit 20       # detail only 20 repos
python3 collect/collect.py --all-details    # also detail inactive repos
python3 collect/export.py                   # write public/data/ from the database
```

Edit `collect/config.json` to change the orgs to survey.

## Develop and build

```sh
npm install
npm run export    # make public/data/ (not in git)
npm run dev       # local server
npm run build     # static site in dist/
npm run preview   # serve dist/
```

## Automatic updates

`.github/workflows/survey.yml` collects a snapshot on the first day of each
quarter (January, April, July, and October) and commits the database. Then it
deploys the site to GitHub Pages. You can also start it from the Actions tab. A
push to `main` deploys the site only.

In the other months, the workflow only enables itself again. GitHub disables
scheduled workflows after 60 days with no repository activity.

An optional `SURVEY_TOKEN` secret (a personal access token) makes the
quarterly run faster.
