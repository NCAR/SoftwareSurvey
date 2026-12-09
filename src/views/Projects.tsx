import { useMemo, useState } from "react";
import { LanguageBar, ProjectCard } from "../components/ProjectCard";
import type { Project, Survey } from "../types";
import { ago, fmtDate, fmtFull, href, useParams } from "../util";

const PAGE = 48;

type Sort = "pushed" | "stars" | "name" | "created";

export function Projects({ s }: { s: Survey }) {
  const [params, set] = useParams("projects");
  const [count, setCount] = useState(PAGE);
  const q = params.get("q") ?? "";
  const org = params.get("org") ?? "";
  const group = params.get("group") ?? "";
  const lang = params.get("lang") ?? "";
  const tool = params.get("tool") ?? "";
  const dep = params.get("dep") ?? "";
  const all = params.get("all") === "1";
  const sort = (params.get("sort") as Sort) || "pushed";
  const current = { q, org, group, lang, tool, dep, all: all ? "1" : undefined, sort: sort === "pushed" ? undefined : sort };
  const update = (p: Record<string, string | undefined>) => {
    setCount(PAGE);
    set({ ...current, ...p });
  };

  const threshold = s.meta.languageShareThreshold;
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = s.projects.filter((p) => {
      if (!all && !p.active) return false;
      if (org && p.org !== org) return false;
      if (group && p.group !== group) return false;
      if (lang && !p.languages.some(([l, v]) => l === lang && v >= threshold)) return false;
      if (tool && !p.tools.includes(tool)) return false;
      if (dep && !Object.values(p.deps).some((d) => d.includes(dep))) return false;
      if (needle) {
        const hay = `${p.id} ${p.description ?? ""} ${p.topics.join(" ")}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    const by: Record<Sort, (a: Project, b: Project) => number> = {
      pushed: (a, b) => (b.pushed ?? "").localeCompare(a.pushed ?? ""),
      created: (a, b) => (b.created ?? "").localeCompare(a.created ?? ""),
      stars: (a, b) => b.stars - a.stars,
      name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    };
    return out.sort(by[sort]);
  }, [s.projects, q, org, group, lang, tool, dep, all, sort, threshold]);

  const orgs = s.meta.orgs.filter((o) => !group || o.group === group);
  const active = [org, group, lang, tool, dep].some(Boolean);

  return (
    <>
      <div className="filters" role="search">
        <input
          type="search"
          placeholder="Search name, description, topic"
          value={q}
          onChange={(e) => update({ q: e.target.value || undefined })}
          aria-label="Search projects"
        />
        <select value={group} onChange={(e) => update({ group: e.target.value || undefined, org: undefined })} aria-label="Group">
          <option value="">All groups</option>
          {s.meta.groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select value={org} onChange={(e) => update({ org: e.target.value || undefined })} aria-label="Organization">
          <option value="">All organizations</option>
          {orgs.map((o) => (
            <option key={o.login}>{o.login}</option>
          ))}
        </select>
        <select value={lang} onChange={(e) => update({ lang: e.target.value || undefined })} aria-label="Language">
          <option value="">All languages</option>
          {s.languages.map((l) => (
            <option key={l.name}>{l.name}</option>
          ))}
        </select>
        <select value={tool} onChange={(e) => update({ tool: e.target.value || undefined })} aria-label="Tool">
          <option value="">All tools</option>
          {s.tools.map((t) => (
            <option key={t.name}>{t.name}</option>
          ))}
        </select>
        <select value={sort} onChange={(e) => update({ sort: e.target.value === "pushed" ? undefined : e.target.value })} aria-label="Sort">
          <option value="pushed">Recently pushed</option>
          <option value="stars">Most stars</option>
          <option value="created">Newest</option>
          <option value="name">Name</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={all} onChange={(e) => update({ all: e.target.checked ? "1" : undefined })} />
          Include inactive, archived and forks
        </label>
      </div>
      <p className="result-line">
        {fmtFull(list.length)} projects
        {dep && (
          <>
            {" "}that depend on <code>{dep}</code>
          </>
        )}
        {active && (
          <button className="link" onClick={() => update({ org: undefined, group: undefined, lang: undefined, tool: undefined, dep: undefined })}>
            Clear filters
          </button>
        )}
      </p>
      <div className="cards">
        {list.slice(0, count).map((p) => (
          <ProjectCard key={p.id} p={p} org={s.orgsByLogin.get(p.org)} />
        ))}
      </div>
      {count < list.length && (
        <button className="more-button" onClick={() => setCount((c) => c + PAGE)}>
          Show {Math.min(PAGE, list.length - count)} more of {fmtFull(list.length - count)}
        </button>
      )}
    </>
  );
}

export function ProjectDetail({ s, id }: { s: Survey; id: string }) {
  const p = s.byId.get(id);
  if (!p) return <p className="notice">No project named {id} is in the latest snapshot.</p>;
  const org = s.orgsByLogin.get(p.org);
  const ecosystems = Object.entries(p.deps);
  const label = (eco: string) => s.dependencies.find((e) => e.id === eco)?.label ?? eco;
  return (
    <div className="detail">
      <div className="detail-head">
        <ProjectCard p={p} org={org} />
        <dl className="facts">
          <dt>Organization</dt>
          <dd>
            <a href={href("projects", { org: p.org })}>{p.org}</a> · {p.group}
          </dd>
          <dt>Status</dt>
          <dd>{p.active ? "Active" : p.archived ? "Archived" : p.fork ? "Fork" : "Inactive"}</dd>
          <dt>Created</dt>
          <dd>{fmtDate(p.created)}</dd>
          <dt>Last push</dt>
          <dd>
            {fmtDate(p.pushed)} ({ago(p.pushed)})
          </dd>
          <dt>Open issues and PRs</dt>
          <dd>{fmtFull(p.issues)}</dd>
          <dt>Tools</dt>
          <dd>
            {p.tools.length
              ? p.tools.map((t, i) => (
                  <span key={t}>
                    {i > 0 && ", "}
                    <a href={href("projects", { tool: t })}>{t}</a>
                  </span>
                ))
              : "—"}
          </dd>
        </dl>
      </div>
      {p.languages.length > 0 && (
        <section className="panel">
          <h3>Languages</h3>
          <LanguageBar languages={p.languages} />
          <table className="data">
            <tbody>
              {p.languages.map(([l, v]) => (
                <tr key={l}>
                  <td>
                    <a href={href(`languages/${encodeURIComponent(l)}`)}>{l}</a>
                  </td>
                  <td className="num">{(v * 100).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section className="panel">
        <h3>Direct dependencies</h3>
        {!p.detailed && <p className="muted">The collector does not read dependencies for inactive repos.</p>}
        {p.detailed && ecosystems.length === 0 && <p className="muted">No root manifest lists dependencies.</p>}
        {ecosystems.map(([eco, names]) => (
          <div key={eco} className="dep-group">
            <h4>{label(eco)}</h4>
            <ul className="chips">
              {names.map((n) => (
                <li key={n}>
                  <a href={href("projects", { dep: n })}>{n}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
