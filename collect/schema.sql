-- One row for each collection run. All *_snapshot tables refer to a run.
CREATE TABLE IF NOT EXISTS snapshots (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at      TEXT NOT NULL,
    finished_at     TEXT,
    status          TEXT NOT NULL DEFAULT 'running',  -- running | complete | failed
    active_since    TEXT NOT NULL,                     -- pushed_at cutoff for "active"
    config          TEXT NOT NULL                      -- JSON copy of config.json
);

CREATE TABLE IF NOT EXISTS orgs (
    login           TEXT PRIMARY KEY,
    name            TEXT,
    description     TEXT,
    html_url        TEXT,
    avatar_url      TEXT,
    blog            TEXT,
    grp             TEXT
);

CREATE TABLE IF NOT EXISTS org_snapshots (
    snapshot_id     INTEGER NOT NULL REFERENCES snapshots(id),
    login           TEXT NOT NULL REFERENCES orgs(login),
    public_repos    INTEGER,
    PRIMARY KEY (snapshot_id, login)
);

-- Repository facts that seldom change. Values are from the latest run.
CREATE TABLE IF NOT EXISTS repos (
    full_name       TEXT PRIMARY KEY,
    org             TEXT NOT NULL,
    name            TEXT NOT NULL,
    grp             TEXT,
    html_url        TEXT,
    homepage        TEXT,
    description     TEXT,
    created_at      TEXT,
    license         TEXT,
    default_branch  TEXT,
    first_seen      INTEGER REFERENCES snapshots(id),
    last_seen       INTEGER REFERENCES snapshots(id)
);

CREATE TABLE IF NOT EXISTS repo_snapshots (
    snapshot_id     INTEGER NOT NULL REFERENCES snapshots(id),
    full_name       TEXT NOT NULL REFERENCES repos(full_name),
    pushed_at       TEXT,
    stars           INTEGER,
    forks           INTEGER,
    open_issues     INTEGER,
    size_kb         INTEGER,
    archived        INTEGER,
    is_fork         INTEGER,
    primary_language TEXT,
    topics          TEXT,        -- JSON array
    active          INTEGER,     -- 1 when not fork, not archived, pushed after active_since
    detailed        INTEGER,     -- 1 when languages, files and dependencies were collected
    PRIMARY KEY (snapshot_id, full_name)
);

CREATE TABLE IF NOT EXISTS repo_languages (
    snapshot_id     INTEGER NOT NULL,
    full_name       TEXT NOT NULL,
    language        TEXT NOT NULL,
    bytes           INTEGER NOT NULL,
    PRIMARY KEY (snapshot_id, full_name, language)
);

-- Names of the files and folders at the repository root.
CREATE TABLE IF NOT EXISTS repo_root_files (
    snapshot_id     INTEGER NOT NULL,
    full_name       TEXT NOT NULL,
    path            TEXT NOT NULL,
    type            TEXT,
    PRIMARY KEY (snapshot_id, full_name, path)
);

-- Files in any folder whose name matches a pattern in config "marker_files"
-- (for example Dockerfile*). The export uses them to find tools.
CREATE TABLE IF NOT EXISTS repo_marker_files (
    snapshot_id     INTEGER NOT NULL,
    full_name       TEXT NOT NULL,
    path            TEXT NOT NULL,
    PRIMARY KEY (snapshot_id, full_name, path)
);

-- direct = 1: declared in a manifest file (source = the path of the manifest in the repo).
-- direct = 0: from the GitHub dependency graph SBOM (can be transitive).
CREATE TABLE IF NOT EXISTS repo_dependencies (
    snapshot_id     INTEGER NOT NULL,
    full_name       TEXT NOT NULL,
    ecosystem       TEXT NOT NULL,
    name            TEXT NOT NULL,
    direct          INTEGER NOT NULL,
    source          TEXT NOT NULL,
    PRIMARY KEY (snapshot_id, full_name, ecosystem, name, direct, source)
);

CREATE INDEX IF NOT EXISTS idx_repo_snapshots_snap ON repo_snapshots(snapshot_id);
CREATE INDEX IF NOT EXISTS idx_repo_languages_snap ON repo_languages(snapshot_id);
CREATE INDEX IF NOT EXISTS idx_repo_deps_snap ON repo_dependencies(snapshot_id, ecosystem);
CREATE INDEX IF NOT EXISTS idx_repo_files_snap ON repo_root_files(snapshot_id);
