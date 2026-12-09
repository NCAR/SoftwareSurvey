#!/usr/bin/env python3
"""Collect one snapshot of the UCAR/NCAR software landscape into data/survey.db.

Each run adds a new snapshot. Earlier snapshots stay in the database, so the
site can show trends.

Examples:
    python3 collect/collect.py                 # full run
    python3 collect/collect.py --orgs UXARRAY  # only one org (for a test)
    python3 collect/collect.py --limit 20      # only 20 detailed repos (for a test)
"""

import argparse
import fnmatch
import json
import os
import re
import sqlite3
import sys
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from github import GitHub  # noqa: E402
import manifests  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEFAULT_DB = os.path.join(ROOT, "data", "survey.db")


def now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def open_db(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    db = sqlite3.connect(path)
    db.execute("PRAGMA foreign_keys = ON")
    with open(os.path.join(HERE, "schema.sql")) as f:
        db.executescript(f.read())
    return db


def parse_purl(purl):
    """pkg:npm/%40babel/core@7.0 -> ("npm", "@babel/core")."""
    m = re.match(r"pkg:([^/]+)/([^@?#]+)", purl or "")
    if not m:
        return None
    eco, name = m.group(1), urllib.parse.unquote(m.group(2))
    if eco == "pypi":
        name = manifests._py(name)
    elif eco in ("npm", "nuget", "githubactions", "github"):
        name = name.lower()
    return eco, name


TREE_TYPES = {"blob": "file", "tree": "dir", "commit": "submodule"}

# Manifest downloads use raw.githubusercontent.com (no REST quota). A separate
# pool keeps them from blocking the per-repo workers.
FILE_POOL = ThreadPoolExecutor(32)


def list_tree(gh, fn, sha, prefix=""):
    """Return [(path, type)] for every entry in the tree, at any depth.

    GitHub truncates a recursive tree above about 100,000 entries. Then this
    function lists the top level and reads each subtree on its own.
    """
    t = gh.get(f"repos/{fn}/git/trees/{urllib.parse.quote(sha, safe='')}?recursive=1")
    if not t:
        return []
    if not t.get("truncated"):
        return [(prefix + e["path"], e["type"]) for e in t["tree"]]
    top = gh.get(f"repos/{fn}/git/trees/{t['sha']}") or {"tree": []}
    out = []
    for e in top["tree"]:
        path = prefix + e["path"]
        out.append((path, e["type"]))
        if e["type"] == "tree":
            out += list_tree(gh, fn, e["sha"], path + "/")
    return out


def collect_details(gh, repo, manifest_names, marker_patterns):
    """Fetch languages, the file tree, the SBOM and every manifest for one repo."""
    fn, ref = repo["full_name"], repo.get("default_branch") or "HEAD"
    out = {"full_name": fn, "languages": gh.get(f"repos/{fn}/languages") or {}}

    tree = list_tree(gh, fn, ref)
    out["root"] = [(p, TREE_TYPES.get(t, t)) for p, t in tree if "/" not in p]
    out["markers"] = [p for p, t in tree if t == "blob" and any(
        fnmatch.fnmatchcase(p.rsplit("/", 1)[-1].lower(), pat) for pat in marker_patterns)]

    deps = set()
    sbom = gh.get(f"repos/{fn}/dependency-graph/sbom")
    for pkg in (sbom or {}).get("sbom", {}).get("packages", []):
        for ref_ in pkg.get("externalRefs", []):
            parsed = parse_purl(ref_.get("referenceLocator"))
            if parsed and not (parsed[0] == "github" and parsed[1] == fn.lower()):
                deps.add((parsed[0], parsed[1], 0, "sbom"))

    def base(path):
        return path.rsplit("/", 1)[-1]

    wanted = [p for p, t in tree
              if t == "blob" and (base(p) in manifest_names or p.endswith(".csproj"))]
    texts = FILE_POOL.map(lambda p: gh.raw(fn, ref, p), wanted)
    for path, text in zip(wanted, texts):
        parser = manifests.parser_for(base(path))
        if text and parser:
            for eco, dep in parser(text):
                deps.add((eco, dep, 1, path))
    out["deps"] = deps
    out["manifests"] = len(wanted)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--db", default=DEFAULT_DB)
    ap.add_argument("--config", default=os.path.join(HERE, "config.json"))
    ap.add_argument("--orgs", nargs="*", help="only collect these org logins")
    ap.add_argument("--limit", type=int, help="only detail this many active repos")
    ap.add_argument("--all-details", action="store_true",
                    help="collect languages and dependencies for inactive repos too")
    args = ap.parse_args()

    with open(args.config) as f:
        config = json.load(f)
    orgs = [o for o in config["orgs"] if not args.orgs or o["login"] in args.orgs]
    extras = [] if args.orgs else config.get("extra_repos", [])

    gh = GitHub()
    db = open_db(args.db)
    active_since = (datetime.now(timezone.utc) - timedelta(days=config["active_window_days"])).date().isoformat()
    cur = db.execute(
        "INSERT INTO snapshots (started_at, active_since, config) VALUES (?, ?, ?)",
        (now(), active_since, json.dumps(config)))
    snap = cur.lastrowid
    db.commit()
    print(f"snapshot {snap}: active means pushed on or after {active_since}", file=sys.stderr)

    try:
        repos = []  # (repo json, group)
        for org in orgs:
            info = gh.get(f"orgs/{org['login']}") or gh.get(f"users/{org['login']}")
            if not info:
                print(f"  {org['login']}: not found, skipped", file=sys.stderr)
                continue
            db.execute(
                """INSERT INTO orgs (login, name, description, html_url, avatar_url, blog, grp)
                   VALUES (?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(login) DO UPDATE SET name=excluded.name, description=excluded.description,
                     html_url=excluded.html_url, avatar_url=excluded.avatar_url, blog=excluded.blog,
                     grp=excluded.grp""",
                (info["login"], info.get("name"), info.get("description") or info.get("bio"),
                 info.get("html_url"), info.get("avatar_url"), info.get("blog"), org["group"]))
            db.execute("INSERT INTO org_snapshots VALUES (?, ?, ?)", (snap, info["login"], info.get("public_repos")))
            kind = "orgs" if info.get("type") == "Organization" else "users"
            listed = gh.paged(f"{kind}/{info['login']}/repos?type=public")
            print(f"  {info['login']}: {len(listed)} repos", file=sys.stderr)
            repos += [(r, org["group"]) for r in listed]

        for extra in extras:
            r = gh.get(f"repos/{extra['full_name']}")
            if r:
                owner = r["owner"]
                db.execute(
                    """INSERT INTO orgs (login, name, html_url, avatar_url, grp) VALUES (?, ?, ?, ?, ?)
                       ON CONFLICT(login) DO NOTHING""",
                    (owner["login"], owner["login"], owner.get("html_url"), owner.get("avatar_url"), extra["group"]))
                repos.append((r, extra["group"]))

        detail_queue = []
        for r, grp in repos:
            fn = r["full_name"]
            active = (not r["fork"] and not r["archived"] and (r.get("size") or 0) > 0
                      and (r.get("pushed_at") or "") >= active_since)
            db.execute(
                """INSERT INTO repos (full_name, org, name, grp, html_url, homepage, description,
                                      created_at, license, default_branch, first_seen, last_seen)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(full_name) DO UPDATE SET grp=excluded.grp, html_url=excluded.html_url,
                     homepage=excluded.homepage, description=excluded.description,
                     license=excluded.license, default_branch=excluded.default_branch,
                     last_seen=excluded.last_seen""",
                (fn, r["owner"]["login"], r["name"], grp, r["html_url"], r.get("homepage") or None,
                 r.get("description"), r.get("created_at"), (r.get("license") or {}).get("spdx_id"),
                 r.get("default_branch"), snap, snap))
            db.execute(
                "INSERT INTO repo_snapshots VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)",
                (snap, fn, r.get("pushed_at"), r.get("stargazers_count"), r.get("forks_count"),
                 r.get("open_issues_count"), r.get("size"), int(r["archived"]), int(r["fork"]),
                 r.get("language"), json.dumps(r.get("topics") or []), int(active)))
            if active or (args.all_details and (r.get("size") or 0) > 0):
                detail_queue.append(r)
        db.commit()

        if args.limit:
            detail_queue = detail_queue[: args.limit]
        print(f"collecting details for {len(detail_queue)} repos", file=sys.stderr)

        manifest_names = set(config["manifests"])
        marker_patterns = [p.lower() for p in config.get("marker_files", [])]
        done = 0
        with ThreadPoolExecutor(config.get("workers", 12)) as pool:
            futures = [pool.submit(collect_details, gh, r, manifest_names, marker_patterns) for r in detail_queue]
            for fut in as_completed(futures):
                d = fut.result()
                fn = d["full_name"]
                db.executemany("INSERT INTO repo_languages VALUES (?, ?, ?, ?)",
                               [(snap, fn, k, v) for k, v in d["languages"].items()])
                db.executemany("INSERT INTO repo_root_files VALUES (?, ?, ?, ?)",
                               [(snap, fn, n, t) for n, t in d["root"]])
                db.executemany("INSERT OR IGNORE INTO repo_marker_files VALUES (?, ?, ?)",
                               [(snap, fn, p) for p in d["markers"]])
                db.executemany("INSERT OR IGNORE INTO repo_dependencies VALUES (?, ?, ?, ?, ?, ?)",
                               [(snap, fn, *dep) for dep in d["deps"]])
                db.execute("UPDATE repo_snapshots SET detailed = 1 WHERE snapshot_id = ? AND full_name = ?",
                           (snap, fn))
                done += 1
                if done % 50 == 0:
                    db.commit()
                    print(f"  {done}/{len(detail_queue)} ({gh.calls} API calls)", file=sys.stderr)

        db.execute("UPDATE snapshots SET status = 'complete', finished_at = ? WHERE id = ?", (now(), snap))
        db.commit()
        print(f"snapshot {snap} complete: {len(repos)} repos, {done} detailed, {gh.calls} requests",
              file=sys.stderr)
    except BaseException:
        db.rollback()
        db.execute("UPDATE snapshots SET status = 'failed', finished_at = ? WHERE id = ?", (now(), snap))
        db.commit()
        raise


if __name__ == "__main__":
    main()
