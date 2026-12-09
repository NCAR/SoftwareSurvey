import { useState } from "react";
import { LineChart } from "../components/Charts";
import { ProjectCard } from "../components/ProjectCard";
import type { Survey } from "../types";
import { fmtBytes, fmtFull, href, languageColor } from "../util";

type Key = "repoCount" | "primary" | "bytes" | "name";

export function Languages({ s }: { s: Survey }) {
  const [sort, setSort] = useState<Key>("repoCount");
  const pct = Math.round(s.meta.languageShareThreshold * 100);
  const totalBytes = s.languages.reduce((a, l) => a + l.bytes, 0) || 1;
  const maxRepos = Math.max(1, ...s.languages.map((l) => l.repoCount));
  const rows = [...s.languages].sort((a, b) =>
    sort === "name" ? a.name.localeCompare(b.name) : (b[sort] as number) - (a[sort] as number),
  );
  const th = (k: Key, label: string, num = true) => (
    <th className={num ? "num" : ""}>
      <button className={`sort${sort === k ? " on" : ""}`} onClick={() => setSort(k)}>
        {label}
      </button>
    </th>
  );
  return (
    <section className="panel">
      <p className="muted">
        Counts use active repositories. A repository counts for a language when that language is at least {pct}% of its
        code. Byte counts come from GitHub Linguist.
      </p>
      <div className="table-scroll">
        <table className="data languages">
          <thead>
            <tr>
              {th("name", "Language", false)}
              {th("repoCount", "Repos")}
              <th aria-hidden />
              {th("primary", "Primary in")}
              {th("bytes", "Code size")}
              <th className="num">Share of bytes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.name}>
                <td>
                  <span className="swatch" style={{ background: languageColor(l.name) }} />
                  <a href={href(`languages/${encodeURIComponent(l.name)}`)}>{l.name}</a>
                </td>
                <td className="num">{fmtFull(l.repoCount)}</td>
                <td className="inline-bar">
                  <span style={{ width: `${(l.repoCount / maxRepos) * 100}%` }} />
                </td>
                <td className="num">{fmtFull(l.primary)}</td>
                <td className="num">{fmtBytes(l.bytes)}</td>
                <td className="num">{((l.bytes / totalBytes) * 100).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function LanguageDetail({ s, name }: { s: Survey; name: string }) {
  const lang = s.languages.find((l) => l.name === name);
  if (!lang) return <p className="notice">No active repository uses {name}.</p>;
  const projects = lang.repos
    .map((id) => s.byId.get(id)!)
    .filter(Boolean)
    .sort((a, b) => {
      const share = (p: typeof a) => p.languages.find(([l]) => l === name)?.[1] ?? 0;
      return share(b) - share(a) || b.stars - a.stars;
    });
  const trend = s.trends.languages[name];
  const byOrg = new Map<string, number>();
  for (const p of projects) byOrg.set(p.org, (byOrg.get(p.org) ?? 0) + 1);
  return (
    <>
      <section className="stats">
        <div className="stat">
          <span className="stat-label">Repositories</span>
          <span className="stat-value">{fmtFull(lang.repoCount)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Primary language in</span>
          <span className="stat-value">{fmtFull(lang.primary)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Code size</span>
          <span className="stat-value">{fmtBytes(lang.bytes)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Organizations</span>
          <span className="stat-value">{byOrg.size}</span>
          <span className="stat-note">
            {[...byOrg.entries()]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4)
              .map(([o, c]) => `${o} ${c}`)
              .join(" · ")}
          </span>
        </div>
      </section>
      {trend && s.trends.snapshots.length > 1 && (
        <LineChart
          title={`${name} repositories over time`}
          dates={s.trends.snapshots.map((x) => x.date)}
          series={[{ name, color: languageColor(name), values: trend }]}
          height={200}
        />
      )}
      <p className="result-line">
        Sorted by the share of {name} in each repository.{" "}
        <a href={href("projects", { lang: name })}>Open in the project list</a>
      </p>
      <div className="cards">
        {projects.map((p) => (
          <ProjectCard key={p.id} p={p} org={s.orgsByLogin.get(p.org)} />
        ))}
      </div>
    </>
  );
}
