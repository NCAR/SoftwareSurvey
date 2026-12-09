#!/usr/bin/env python3
"""Export data/survey.db to static JSON in public/data/ for the Vite site.

The latest complete snapshot feeds the lists. All complete snapshots feed the
trend charts.
"""

import argparse
import fnmatch
import json
import os
import sqlite3
from collections import Counter, defaultdict
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# (tool, category, test on the set of lower-case root names)
TOOL_RULES = [
    ("CMake", "Build", lambda n: "cmakelists.txt" in n),
    ("Make", "Build", lambda n: {"makefile", "gnumakefile"} & n),
    ("Autotools", "Build", lambda n: {"configure.ac", "configure.in"} & n),
    ("SCons", "Build", lambda n: "sconstruct" in n),
    ("CIME", "Build", lambda n: "cime_config" in n),
    ("Meson", "Build", lambda n: "meson.build" in n),
    ("Gradle", "Build", lambda n: {"build.gradle", "build.gradle.kts", "settings.gradle"} & n),
    ("Maven", "Build", lambda n: "pom.xml" in n),
    ("Ant", "Build", lambda n: "build.xml" in n),
    ("Python packaging", "Packages", lambda n: {"pyproject.toml", "setup.py", "setup.cfg"} & n),
    ("conda environment", "Packages", lambda n: {"environment.yml", "environment.yaml"} & n),
    ("pip requirements", "Packages", lambda n: "requirements.txt" in n),
    ("pixi", "Packages", lambda n: "pixi.toml" in n),
    ("npm", "Packages", lambda n: "package.json" in n),
    ("Cargo", "Packages", lambda n: "cargo.toml" in n),
    ("Go modules", "Packages", lambda n: "go.mod" in n),
    (".NET", "Packages", lambda n: any(x.endswith((".csproj", ".sln")) for x in n)),
    ("Spack", "Packages", lambda n: {"spack.yaml", "package.py"} & n),
    ("Git submodules", "Packages", lambda n: ".gitmodules" in n),
    ("CESM externals", "Packages", lambda n: "externals.cfg" in n),
    ("GitHub Actions", "CI and quality", lambda n: ".github" in n),
    ("Jenkins", "CI and quality", lambda n: "jenkinsfile" in n),
    ("GitLab CI", "CI and quality", lambda n: ".gitlab-ci.yml" in n),
    ("pre-commit", "CI and quality", lambda n: ".pre-commit-config.yaml" in n),
    ("tox / nox", "CI and quality", lambda n: {"tox.ini", "noxfile.py"} & n),
    ("Codecov", "CI and quality", lambda n: {"codecov.yml", ".codecov.yml"} & n),
    ("Docker", "Containers and cloud", lambda n: any(
        fnmatch.fnmatchcase(x, p) for x in n
        for p in ("dockerfile*", "containerfile*", "*.dockerfile", "*.containerfile"))),
    ("Docker Compose", "Containers and cloud", lambda n: any(
        fnmatch.fnmatchcase(x, p) for x in n
        for p in ("docker-compose*.yml", "docker-compose*.yaml", "compose.yml", "compose.yaml"))),
    ("Helm", "Containers and cloud", lambda n: {"helm", "chart.yaml", "charts"} & n),
    ("Binder", "Containers and cloud", lambda n: "binder" in n),
    ("Sphinx / Read the Docs", "Documentation", lambda n: {".readthedocs.yaml", ".readthedocs.yml"} & n),
    ("MyST", "Documentation", lambda n: "myst.yml" in n),
    ("Jupyter Book", "Documentation", lambda n: "_toc.yml" in n),
    ("MkDocs", "Documentation", lambda n: "mkdocs.yml" in n),
    ("Jekyll", "Documentation", lambda n: "_config.yml" in n and "gemfile" in n),
    ("Doxygen", "Documentation", lambda n: {"doxyfile", "doxyfile.in"} & n),
    ("Notebooks at root", "Documentation", lambda n: any(x.endswith(".ipynb") for x in n)),
    ("CITATION.cff", "Metadata", lambda n: "citation.cff" in n),
    ("codemeta.json", "Metadata", lambda n: "codemeta.json" in n),
]

# Entries that name the toolchain, not a dependency. The database keeps them.
IGNORED_DEPS = {("conda", "python"), ("conda", "pip"), ("pypi", "python"), ("pypi", "pip")}

# Tab order on the site. Other ecosystems follow, largest first.
ECOSYSTEM_ORDER = ["pypi", "conda", "npm", "cmake", "githubactions"]

ECOSYSTEM_LABELS = {
    "pypi": "Python (PyPI)",
    "conda": "conda",
    "npm": "JavaScript (npm)",
    "cmake": "CMake packages",
    "githubactions": "GitHub Actions",
    "github": "GitHub (other)",
    "maven": "Java (Maven)",
    "nuget": ".NET (NuGet)",
    "gem": "Ruby (gems)",
    "cargo": "Rust (crates)",
    "golang": "Go modules",
    "composer": "PHP (Composer)",
    "cran": "R (CRAN)",
    "julia": "Julia",
}


def write(outdir, name, data):
    path = os.path.join(outdir, name)
    with open(path, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    print(f"wrote {os.path.relpath(path, ROOT)} ({os.path.getsize(path) // 1024} KB)")


def language_shares(rows):
    """rows: [(full_name, language, bytes)] -> {full_name: [(language, share)] sorted}"""
    per = defaultdict(dict)
    for fn, lang, b in rows:
        per[fn][lang] = b
    out = {}
    for fn, langs in per.items():
        total = sum(langs.values()) or 1
        out[fn] = sorted(((k, v / total) for k, v in langs.items()), key=lambda x: -x[1])
    return out, per


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--db", default=os.path.join(ROOT, "data", "survey.db"))
    ap.add_argument("--out", default=os.path.join(ROOT, "public", "data"))
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    db = sqlite3.connect(args.db)
    db.row_factory = sqlite3.Row
    snaps = db.execute("SELECT * FROM snapshots WHERE status = 'complete' ORDER BY id").fetchall()
    if not snaps:
        raise SystemExit("No complete snapshot. Run collect/collect.py first.")
    latest = snaps[-1]
    sid = latest["id"]
    config = json.loads(latest["config"])

    # ---- projects -------------------------------------------------------
    shares, raw_bytes = language_shares(db.execute(
        "SELECT full_name, language, bytes FROM repo_languages WHERE snapshot_id = ?", (sid,)).fetchall())
    root_files = defaultdict(set)
    for fn, path in db.execute("SELECT full_name, path FROM repo_root_files WHERE snapshot_id = ?", (sid,)):
        root_files[fn].add(path.lower())
    # Marker files (for example Dockerfile*) count in any folder: add their base names.
    for fn, path in db.execute("SELECT full_name, path FROM repo_marker_files WHERE snapshot_id = ?", (sid,)):
        root_files[fn].add(path.rsplit("/", 1)[-1].lower())
    tools_by_repo = {fn: [t for t, _, rule in TOOL_RULES if rule(names)] for fn, names in root_files.items()}

    direct = defaultdict(lambda: defaultdict(set))
    for fn, eco, name in db.execute(
            "SELECT full_name, ecosystem, name FROM repo_dependencies WHERE snapshot_id = ? AND direct = 1", (sid,)):
        if (eco, name) not in IGNORED_DEPS:
            direct[fn][eco].add(name)

    projects = []
    for r in db.execute(
            """SELECT r.*, s.pushed_at, s.stars, s.forks, s.open_issues, s.size_kb, s.archived, s.is_fork,
                      s.primary_language, s.topics, s.active, s.detailed
               FROM repo_snapshots s JOIN repos r USING (full_name)
               WHERE s.snapshot_id = ? ORDER BY r.full_name""", (sid,)):
        fn = r["full_name"]
        projects.append({
            "id": fn,
            "org": r["org"],
            "name": r["name"],
            "group": r["grp"],
            "url": r["html_url"],
            "homepage": r["homepage"],
            "description": r["description"],
            "license": r["license"] if r["license"] not in (None, "NOASSERTION") else None,
            "created": r["created_at"],
            "pushed": r["pushed_at"],
            "stars": r["stars"],
            "forks": r["forks"],
            "issues": r["open_issues"],
            "archived": bool(r["archived"]),
            "fork": bool(r["is_fork"]),
            "active": bool(r["active"]),
            "detailed": bool(r["detailed"]),
            "language": r["primary_language"],
            "languages": [[k, round(v, 4)] for k, v in shares.get(fn, [])],
            "topics": json.loads(r["topics"] or "[]"),
            "tools": tools_by_repo.get(fn, []),
            "deps": {eco: sorted(names) for eco, names in direct.get(fn, {}).items()},
            "firstSeen": r["first_seen"],
        })
    write(args.out, "projects.json", projects)
    detailed = {p["id"] for p in projects if p["detailed"]}
    active = {p["id"] for p in projects if p["active"]}

    # ---- languages ------------------------------------------------------
    lang = defaultdict(lambda: {"repos": [], "primary": 0, "bytes": 0})
    for fn, langs in raw_bytes.items():
        if fn not in active:
            continue
        for k, v in langs.items():
            lang[k]["bytes"] += v
        for k, b in langs.items():
            if b > 0:
                lang[k]["repos"].append(fn)
        if shares[fn]:
            lang[shares[fn][0][0]]["primary"] += 1
    languages = sorted(
        ({"name": k, "repoCount": len(v["repos"]), "primary": v["primary"], "bytes": v["bytes"],
          "repos": sorted(v["repos"])} for k, v in lang.items()),
        key=lambda x: (-x["repoCount"], -x["bytes"]))
    write(args.out, "languages.json", languages)

    # ---- dependencies ---------------------------------------------------
    eco_direct = defaultdict(lambda: defaultdict(set))
    eco_graph = defaultdict(Counter)
    for fn, eco, name, is_direct in db.execute(
            "SELECT DISTINCT full_name, ecosystem, name, direct FROM repo_dependencies WHERE snapshot_id = ?", (sid,)):
        if fn not in active or (eco, name) in IGNORED_DEPS:
            continue
        if is_direct:
            eco_direct[eco][name].add(fn)
        else:
            eco_graph[eco][name] += 1
    ecosystems = []
    for eco in sorted(set(eco_direct) | set(eco_graph),
                      key=lambda e: (ECOSYSTEM_ORDER.index(e) if e in ECOSYSTEM_ORDER else len(ECOSYSTEM_ORDER),
                                     -(len(eco_direct[e]) * 10 + len(eco_graph[e])))):
        d = sorted(eco_direct[eco].items(), key=lambda x: (-len(x[1]), x[0]))
        ecosystems.append({
            "id": eco,
            "label": ECOSYSTEM_LABELS.get(eco, eco),
            "directDistinct": len(d),
            "graphDistinct": len(eco_graph[eco]),
            "direct": [{"name": n, "count": len(rs), "repos": sorted(rs)} for n, rs in d],
            "graph": [{"name": n, "count": c} for n, c in eco_graph[eco].most_common()],
        })
    write(args.out, "dependencies.json", ecosystems)

    # ---- tools ----------------------------------------------------------
    tool_repos = defaultdict(list)
    for fn in sorted(active & detailed):
        for t in tools_by_repo.get(fn, []):
            tool_repos[t].append(fn)
    tools = [{"name": t, "category": c, "count": len(tool_repos[t]), "repos": tool_repos[t]}
             for t, c, _ in TOOL_RULES if tool_repos[t]]
    write(args.out, "tools.json", tools)

    # ---- trends (all complete snapshots) --------------------------------
    trend_snaps, lang_series, org_series = [], defaultdict(dict), defaultdict(dict)
    for s in snaps:
        k = s["id"]
        row = db.execute(
            """SELECT COUNT(*) total, SUM(active) active, SUM(CASE WHEN active THEN stars ELSE 0 END) stars
               FROM repo_snapshots WHERE snapshot_id = ?""", (k,)).fetchone()
        trend_snaps.append({"id": k, "date": s["started_at"], "total": row["total"],
                            "active": row["active"] or 0, "stars": row["stars"] or 0})
        act = {fn for (fn,) in db.execute(
            "SELECT full_name FROM repo_snapshots WHERE snapshot_id = ? AND active = 1", (k,))}
        sh, _ = language_shares(db.execute(
            "SELECT full_name, language, bytes FROM repo_languages WHERE snapshot_id = ?", (k,)).fetchall())
        counts = Counter(l for fn, ls in sh.items() if fn in act for l, v in ls if v > 0)
        for l, c in counts.items():
            lang_series[l][k] = c
        for org, c in db.execute(
                """SELECT r.org, COUNT(*) FROM repo_snapshots s JOIN repos r USING (full_name)
                   WHERE s.snapshot_id = ? AND s.active = 1 GROUP BY r.org""", (k,)):
            org_series[org][k] = c
    ids = [s["id"] for s in snaps]
    write(args.out, "trends.json", {
        "snapshots": trend_snaps,
        "languages": {l: [v.get(i, 0) for i in ids] for l, v in lang_series.items()},
        "orgs": {o: [v.get(i, 0) for i in ids] for o, v in org_series.items()},
    })

    # ---- meta -----------------------------------------------------------
    orgs = []
    for o in db.execute(
            """SELECT o.*, os.public_repos FROM orgs o
               LEFT JOIN org_snapshots os ON os.login = o.login AND os.snapshot_id = ?""", (sid,)):
        mine = [p for p in projects if p["org"] == o["login"]]
        if not mine and o["public_repos"] is None:
            continue
        orgs.append({
            "login": o["login"], "name": o["name"], "description": o["description"],
            "url": o["html_url"], "avatar": o["avatar_url"], "blog": o["blog"], "group": o["grp"],
            "publicRepos": o["public_repos"] if o["public_repos"] is not None else len(mine),
            "active": sum(p["active"] for p in mine),
            "stars": sum(p["stars"] or 0 for p in mine if p["active"]),
        })
    groups = []
    for o in config["orgs"] + config.get("extra_repos", []):
        if o["group"] not in groups:
            groups.append(o["group"])
    write(args.out, "meta.json", {
        "exportedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "snapshot": {"id": sid, "date": latest["started_at"], "activeSince": latest["active_since"]},
        "snapshotCount": len(snaps),
        "groups": groups,
        "orgs": sorted(orgs, key=lambda o: (groups.index(o["group"]) if o["group"] in groups else 99, -o["active"])),
        "counts": {
            "repos": len(projects),
            "active": len(active),
            "detailed": len(detailed),
            "languages": len(languages),
            "packages": sum(e["directDistinct"] for e in ecosystems),
        },
    })


if __name__ == "__main__":
    main()
